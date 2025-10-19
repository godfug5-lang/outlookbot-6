import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db, schema } from "../storage/db";
import { eq } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { encryptPassword, decryptPassword } from "../utils/encryption";

// Test email connection
async function testImapConnection(email: string, password: string, provider: 'gmail' | 'outlook'): Promise<boolean> {
  const imapConfig = provider === 'gmail' 
    ? { host: 'imap.gmail.com', port: 993 }
    : { host: 'outlook.office365.com', port: 993 };

  const client = new ImapFlow({
    ...imapConfig,
    secure: true,
    auth: {
      user: email,
      pass: password,
    },
    logger: false,
  });

  try {
    await client.connect();
    await client.logout();
    return true;
  } catch (error) {
    return false;
  }
}

// Add email account with IMAP login
export const addEmailAccountTool = createTool({
  id: "add-email-account-imap",
  description: "Add email account (Gmail or Outlook) with app password for OTP service",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    email: z.string().email().describe("Email address (Gmail or Outlook/Hotmail)"),
    password: z.string().describe("App password for the email account"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    emailId: z.number().optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [AddEmailAccount] Starting execution', { email: context.email });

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

      // Detect provider
      const isGmail = context.email.toLowerCase().includes('@gmail.com');
      const isOutlook = context.email.toLowerCase().includes('@outlook.') || 
                        context.email.toLowerCase().includes('@hotmail.');
      
      if (!isGmail && !isOutlook) {
        return {
          success: false,
          message: '❌ Only Gmail and Outlook/Hotmail emails are supported.',
        };
      }

      const provider = isGmail ? 'gmail' : 'outlook';

      // Check if email already exists
      const existing = await db.query.emailAccounts.findFirst({
        where: eq(schema.emailAccounts.email, context.email),
      });

      if (existing) {
        return {
          success: false,
          message: `Email ${context.email} already added.`,
        };
      }

      // Test connection
      logger?.info('📝 [AddEmailAccount] Testing IMAP connection...');
      const connected = await testImapConnection(context.email, context.password, provider);

      if (!connected) {
        return {
          success: false,
          message: `❌ Failed to connect to ${provider}. Please check:\n\n${provider === 'gmail' ? 
            '• Gmail: Use App Password (not your regular password)\n• Enable IMAP in Gmail settings\n• Generate App Password: Google Account → Security → 2-Step Verification → App passwords' :
            '• Outlook: Use App Password for personal accounts\n• Enable IMAP in Outlook settings\n• For @outlook.com: Settings → View all Outlook settings → Mail → Sync email → IMAP'}`,
        };
      }

      // Encrypt password
      const encrypted = encryptPassword(context.password);

      // Add email
      const [emailAccount] = await db.insert(schema.emailAccounts).values({
        email: context.email,
        provider,
        encryptedPassword: encrypted,
        isActive: true,
      }).returning();

      logger?.info('✅ [AddEmailAccount] Email added successfully', { 
        adminId: admin.id,
        emailId: emailAccount.id,
        email: context.email,
        provider,
      });

      return {
        success: true,
        emailId: emailAccount.id,
        message: `✅ Email account connected!\n\n📧 Email: ${context.email}\n🔌 Provider: ${provider.toUpperCase()}\n✅ Status: Active\n\nYou can now check inbox using: /check msg`,
      };
    } catch (error) {
      logger?.error('❌ [AddEmailAccount] Error', { error });
      return {
        success: false,
        message: 'Failed to add email account. Please try again.',
      };
    }
  },
});

// Check messages in inbox
export const checkMessagesTool = createTool({
  id: "check-messages-inbox",
  description: "List all connected email accounts and view their inbox messages",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    emailId: z.number().optional().describe("Specific email account ID to check (optional - if not provided, lists all)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    emails: z.array(z.object({
      id: z.number(),
      email: z.string(),
      provider: z.string(),
      unreadCount: z.number().optional(),
    })).optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [CheckMessages] Starting execution', { context });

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

      // If no emailId specified, list all emails
      if (!context.emailId) {
        const allEmails = await db.query.emailAccounts.findMany({
          where: eq(schema.emailAccounts.isActive, true),
        });

        if (allEmails.length === 0) {
          return {
            success: true,
            message: '📭 No email accounts connected yet.\n\nUse: /add mail <email> to add an account.',
            emails: [],
          };
        }

        const emailList = allEmails.map((e, idx) => 
          `${idx + 1}. ${e.email} (${e.provider?.toUpperCase() || 'OUTLOOK'})`
        ).join('\n');

        return {
          success: true,
          message: `📧 Connected Email Accounts:\n\n${emailList}\n\nTo check inbox, use: /check msg <number>`,
          emails: allEmails.map(e => ({
            id: e.id,
            email: e.email,
            provider: e.provider || 'outlook',
          })),
        };
      }

      // Get specific email account
      const emailAccount = await db.query.emailAccounts.findFirst({
        where: eq(schema.emailAccounts.id, context.emailId),
      });

      if (!emailAccount || !emailAccount.encryptedPassword) {
        return {
          success: false,
          message: '❌ Email account not found or not configured.',
        };
      }

      // Decrypt password
      const password = decryptPassword(emailAccount.encryptedPassword);
      const provider = (emailAccount.provider || 'outlook') as 'gmail' | 'outlook';

      // Connect to IMAP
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
      logger?.info('📝 [CheckMessages] Connected to IMAP');

      let lock = await client.getMailboxLock('INBOX');
      
      try {
        // Get unread messages
        const unreadMessages = await client.search({ seen: false });
        const messages = Array.isArray(unreadMessages) ? unreadMessages : [];
        logger?.info('📝 [CheckMessages] Found messages', { count: messages.length });

        if (messages.length === 0) {
          lock.release();
          await client.logout();
          return {
            success: true,
            message: `📭 Inbox: ${emailAccount.email}\n\nNo unread messages.`,
          };
        }

        // Fetch message details (limit to last 10)
        const messagesToFetch = messages.slice(-10);
        let messageList = `📬 Inbox: ${emailAccount.email}\n\n`;
        
        for await (let msg of client.fetch(messagesToFetch, { envelope: true, bodyStructure: true })) {
          const from = msg.envelope?.from?.[0]?.address || 'Unknown';
          const subject = msg.envelope?.subject || '(No subject)';
          const date = msg.envelope?.date ? new Date(msg.envelope.date).toLocaleString() : 'Unknown';
          
          messageList += `📩 From: ${from}\n`;
          messageList += `   Subject: ${subject}\n`;
          messageList += `   Date: ${date}\n\n`;
        }

        messageList += `\nTotal unread: ${messages.length}`;

        lock.release();
        await client.logout();

        return {
          success: true,
          message: messageList,
        };
      } catch (error) {
        lock.release();
        await client.logout();
        throw error;
      }
    } catch (error) {
      logger?.error('❌ [CheckMessages] Error', { error });
      return {
        success: false,
        message: 'Failed to check messages. Connection error.',
      };
    }
  },
});
