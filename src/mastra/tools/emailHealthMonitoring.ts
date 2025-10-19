import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db, schema } from "../storage/db";
import { eq, and, sql } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { decryptPassword } from "../utils/encryption";

/**
 * Check email account health - test IMAP connection and update status
 */
export const checkEmailHealthTool = createTool({
  id: "check-email-health",
  description: "Admin tool to check health of email accounts by testing IMAP connection. Auto-detects blocked/suspended emails.",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    emailId: z.number().optional().describe("Specific email ID to check (optional - checks all if not provided)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    checkedCount: z.number().optional(),
    healthyCount: z.number().optional(),
    blockedCount: z.number().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [CheckEmailHealth] Starting execution', { context });

    try {
      // Verify admin
      const admin = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.adminTelegramId),
      });

      if (!admin || !admin.isAdmin) {
        return {
          success: false,
          message: '❌ Unauthorized. Admin access required.',
        };
      }

      // Get email accounts to check
      const emailsToCheck = context.emailId
        ? await db.query.emailAccounts.findMany({
            where: eq(schema.emailAccounts.id, context.emailId),
          })
        : await db.query.emailAccounts.findMany();

      if (emailsToCheck.length === 0) {
        return {
          success: false,
          message: 'No email accounts found to check.',
        };
      }

      let healthyCount = 0;
      let blockedCount = 0;
      const results: string[] = [];

      for (const emailAccount of emailsToCheck) {
        if (!emailAccount.encryptedPassword) {
          results.push(`⚠️ ${emailAccount.email}: No password configured`);
          continue;
        }

        try {
          const password = decryptPassword(emailAccount.encryptedPassword);
          const provider = (emailAccount.provider || 'outlook') as 'gmail' | 'outlook';
          
          const imapConfig = provider === 'gmail' 
            ? { host: 'imap.gmail.com', port: 993 }
            : { host: 'outlook.office365.com', port: 993 };

          const client = new ImapFlow({
            ...imapConfig,
            secure: true,
            auth: {
              user: emailAccount.email,
              pass: password,
            },
            logger: false,
          });

          await client.connect();
          await client.logout();

          // Connection successful - mark as healthy
          await db.update(schema.emailAccounts)
            .set({
              isBlocked: false,
              blockedReason: null,
              failedConnectionAttempts: 0,
              lastHealthCheck: new Date(),
            })
            .where(eq(schema.emailAccounts.id, emailAccount.id));

          healthyCount++;
          results.push(`✅ ${emailAccount.email}: Healthy`);
          logger?.info('✅ [CheckEmailHealth] Healthy', { email: emailAccount.email });

        } catch (error: any) {
          // Connection failed - increment failure count
          const newFailCount = (emailAccount.failedConnectionAttempts || 0) + 1;
          const shouldBlock = newFailCount >= 3; // Block after 3 failed attempts

          await db.update(schema.emailAccounts)
            .set({
              isBlocked: shouldBlock,
              blockedReason: shouldBlock ? 'Failed IMAP connection (3+ attempts)' : emailAccount.blockedReason,
              failedConnectionAttempts: newFailCount,
              lastHealthCheck: new Date(),
            })
            .where(eq(schema.emailAccounts.id, emailAccount.id));

          if (shouldBlock) {
            blockedCount++;
            results.push(`🚫 ${emailAccount.email}: BLOCKED (${newFailCount} failed attempts)`);
          } else {
            results.push(`⚠️ ${emailAccount.email}: Connection failed (${newFailCount}/3 attempts)`);
          }
          
          logger?.error('❌ [CheckEmailHealth] Connection failed', { 
            email: emailAccount.email,
            error: error.message,
            failCount: newFailCount
          });
        }
      }

      const message = `📊 Email Health Check Results:\n\n${results.join('\n')}\n\n✅ Healthy: ${healthyCount}\n🚫 Blocked: ${blockedCount}\n📧 Total checked: ${emailsToCheck.length}`;

      return {
        success: true,
        message,
        checkedCount: emailsToCheck.length,
        healthyCount,
        blockedCount,
      };
    } catch (error) {
      logger?.error('❌ [CheckEmailHealth] Error', { error });
      return {
        success: false,
        message: 'Failed to check email health.',
      };
    }
  },
});

/**
 * Manually mark email as blocked or unblock it
 */
export const toggleEmailBlockTool = createTool({
  id: "toggle-email-block",
  description: "Admin tool to manually block or unblock an email account",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    emailId: z.number().describe("Email account ID"),
    shouldBlock: z.boolean().describe("true to block, false to unblock"),
    reason: z.string().optional().describe("Reason for blocking (optional)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [ToggleEmailBlock] Starting execution', { context });

    try {
      // Verify admin
      const admin = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.adminTelegramId),
      });

      if (!admin || !admin.isAdmin) {
        return {
          success: false,
          message: '❌ Unauthorized. Admin access required.',
        };
      }

      const emailAccount = await db.query.emailAccounts.findFirst({
        where: eq(schema.emailAccounts.id, context.emailId),
      });

      if (!emailAccount) {
        return {
          success: false,
          message: 'Email account not found.',
        };
      }

      await db.update(schema.emailAccounts)
        .set({
          isBlocked: context.shouldBlock,
          blockedReason: context.shouldBlock ? (context.reason || 'Manually blocked by admin') : null,
          failedConnectionAttempts: context.shouldBlock ? emailAccount.failedConnectionAttempts : 0,
        })
        .where(eq(schema.emailAccounts.id, context.emailId));

      const action = context.shouldBlock ? 'blocked' : 'unblocked';
      logger?.info(`✅ [ToggleEmailBlock] Email ${action}`, { 
        email: emailAccount.email,
        reason: context.reason
      });

      return {
        success: true,
        message: `✅ Email ${emailAccount.email} has been ${action}.${context.shouldBlock && context.reason ? `\nReason: ${context.reason}` : ''}`,
      };
    } catch (error) {
      logger?.error('❌ [ToggleEmailBlock] Error', { error });
      return {
        success: false,
        message: 'Failed to update email status.',
      };
    }
  },
});

/**
 * Get email usage statistics
 */
export const getEmailStatsTool = createTool({
  id: "get-email-stats",
  description: "Admin tool to get usage statistics for all email accounts",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    totalEmails: z.number().optional(),
    activeEmails: z.number().optional(),
    blockedEmails: z.number().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [GetEmailStats] Starting execution', { context });

    try {
      // Verify admin
      const admin = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.adminTelegramId),
      });

      if (!admin || !admin.isAdmin) {
        return {
          success: false,
          message: '❌ Unauthorized. Admin access required.',
        };
      }

      const allEmails = await db.query.emailAccounts.findMany({
        orderBy: [schema.emailAccounts.usageCount],
      });

      const activeEmails = allEmails.filter(e => e.isActive && !e.isBlocked);
      const blockedEmails = allEmails.filter(e => e.isBlocked);

      let message = '📊 Email Account Statistics:\n\n';
      
      allEmails.forEach((email, idx) => {
        const status = email.isBlocked ? '🚫 BLOCKED' : (email.isActive ? '✅ Active' : '❌ Inactive');
        const usage = email.usageCount || 0;
        const lastUsed = email.lastUsedAt ? new Date(email.lastUsedAt).toLocaleString() : 'Never';
        
        message += `${idx + 1}. ${email.email}\n`;
        message += `   Status: ${status}\n`;
        message += `   Usage: ${usage} times\n`;
        message += `   Last used: ${lastUsed}\n`;
        if (email.isBlocked && email.blockedReason) {
          message += `   Blocked reason: ${email.blockedReason}\n`;
        }
        message += '\n';
      });

      message += `📈 Summary:\n`;
      message += `Total: ${allEmails.length}\n`;
      message += `Active: ${activeEmails.length}\n`;
      message += `Blocked: ${blockedEmails.length}`;

      return {
        success: true,
        message,
        totalEmails: allEmails.length,
        activeEmails: activeEmails.length,
        blockedEmails: blockedEmails.length,
      };
    } catch (error) {
      logger?.error('❌ [GetEmailStats] Error', { error });
      return {
        success: false,
        message: 'Failed to get email statistics.',
      };
    }
  },
});
