import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db, schema } from "../storage/db";
import { eq, sql, and } from "drizzle-orm";

/**
 * Check if bulk OTP service is enabled
 */
async function isBulkOtpEnabled(): Promise<boolean> {
  const setting = await db.query.systemSettings.findFirst({
    where: eq(schema.systemSettings.key, 'bulk_otp_enabled'),
  });
  return setting?.value === 'true';
}

/**
 * Request bulk OTP service
 */
export const requestBulkOtpTool = createTool({
  id: "request-bulk-otp",
  description: "Request multiple OTP services at once (bulk service). Cheaper rate for bulk orders. Admin must enable this feature first.",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
    platform: z.enum(["instagram", "facebook", "twitter", "tiktok", "whatsapp", "linkedin"]).describe("Platform needing OTP"),
    quantity: z.number().min(2).max(50).describe("Number of OTPs to request (2-50)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    bulkRequestId: z.number().optional(),
    coinsCharged: z.number().optional(),
    remainingBalance: z.number().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [RequestBulkOTP] Starting execution', { context });

    try {
      // Check if bulk service is enabled
      const bulkEnabled = await isBulkOtpEnabled();
      if (!bulkEnabled) {
        return {
          success: false,
          message: '❌ Bulk OTP service is currently disabled. Please use regular OTP service or contact admin.',
        };
      }

      // Get user
      const user = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.telegramId),
      });

      if (!user) {
        return {
          success: false,
          message: 'User not found. Please /start the bot first.',
        };
      }

      // Calculate cost (bulk discount: 0.8 coins per OTP instead of 1)
      const pricePerOtp = 0.8;
      const totalCost = Math.ceil(context.quantity * pricePerOtp);

      // Check balance
      if (user.coinBalance < totalCost) {
        return {
          success: false,
          message: `Insufficient coins! You have ${user.coinBalance} coins. Need ${totalCost} coins for ${context.quantity} OTPs (${pricePerOtp} coins each).\n\nYou can:\n• Refer friends (5 coins each)\n• Deposit via bKash/Nagad`,
          remainingBalance: user.coinBalance,
        };
      }

      // Deduct coins
      await db.update(schema.users)
        .set({ 
          coinBalance: sql`${schema.users.coinBalance} - ${totalCost}`,
        })
        .where(eq(schema.users.id, user.id));

      // Record transaction
      await db.insert(schema.coinTransactions).values({
        userId: user.id,
        amount: -totalCost,
        type: 'otp_purchase',
        description: `Bulk OTP service - ${context.quantity}x ${context.platform}`,
        metadata: { platform: context.platform, quantity: context.quantity, bulk: true },
      });

      // Create bulk OTP request
      const [bulkRequest] = await db.insert(schema.bulkOtpRequests).values({
        userId: user.id,
        platform: context.platform,
        quantity: context.quantity,
        coinsCharged: totalCost,
        status: 'processing',
        completedCount: 0,
      }).returning();

      logger?.info('✅ [RequestBulkOTP] Bulk request created', { 
        userId: user.id,
        bulkRequestId: bulkRequest.id,
        quantity: context.quantity,
        coinsCharged: totalCost,
      });

      return {
        success: true,
        message: `✅ Bulk OTP request created!\n\n📦 Quantity: ${context.quantity} OTPs\n💰 Charged: ${totalCost} coins (${pricePerOtp} coins/OTP)\n🎯 Platform: ${context.platform}\n🆔 Request ID: ${bulkRequest.id}\n\n⏳ Your OTPs will be assigned shortly. You'll receive email addresses for each OTP.\n\n💰 Remaining balance: ${user.coinBalance - totalCost} coins`,
        bulkRequestId: bulkRequest.id,
        coinsCharged: totalCost,
        remainingBalance: user.coinBalance - totalCost,
      };
    } catch (error) {
      logger?.error('❌ [RequestBulkOTP] Error', { error });
      return {
        success: false,
        message: 'Failed to request bulk OTP. Please try again.',
      };
    }
  },
});

/**
 * Get bulk OTP request status
 */
export const getBulkOtpStatusTool = createTool({
  id: "get-bulk-otp-status",
  description: "Check status of a bulk OTP request",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
    bulkRequestId: z.number().describe("Bulk request ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    status: z.string().optional(),
    completedCount: z.number().optional(),
    totalQuantity: z.number().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [GetBulkOtpStatus] Starting execution', { context });

    try {
      const user = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.telegramId),
      });

      if (!user) {
        return {
          success: false,
          message: 'User not found.',
        };
      }

      const bulkRequest = await db.query.bulkOtpRequests.findFirst({
        where: and(
          eq(schema.bulkOtpRequests.id, context.bulkRequestId),
          eq(schema.bulkOtpRequests.userId, user.id),
        ),
      });

      if (!bulkRequest) {
        return {
          success: false,
          message: 'Bulk request not found or does not belong to you.',
        };
      }

      const progressPercent = Math.round((bulkRequest.completedCount / bulkRequest.quantity) * 100);
      
      let statusEmoji = '⏳';
      if (bulkRequest.status === 'completed') statusEmoji = '✅';
      else if (bulkRequest.status === 'failed') statusEmoji = '❌';
      else if (bulkRequest.status === 'partial') statusEmoji = '⚠️';

      const message = `${statusEmoji} Bulk OTP Request Status:\n\n🆔 Request ID: ${bulkRequest.id}\n🎯 Platform: ${bulkRequest.platform}\n📦 Quantity: ${bulkRequest.quantity}\n✅ Completed: ${bulkRequest.completedCount}/${bulkRequest.quantity} (${progressPercent}%)\n📊 Status: ${bulkRequest.status}\n💰 Coins charged: ${bulkRequest.coinsCharged}\n📅 Created: ${new Date(bulkRequest.createdAt).toLocaleString()}`;

      return {
        success: true,
        message,
        status: bulkRequest.status,
        completedCount: bulkRequest.completedCount,
        totalQuantity: bulkRequest.quantity,
      };
    } catch (error) {
      logger?.error('❌ [GetBulkOtpStatus] Error', { error });
      return {
        success: false,
        message: 'Failed to get bulk request status.',
      };
    }
  },
});

/**
 * Admin tool to toggle bulk OTP service on/off
 */
export const toggleBulkOtpServiceTool = createTool({
  id: "toggle-bulk-otp-service",
  description: "Admin tool to enable or disable bulk OTP service",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    enabled: z.boolean().describe("true to enable, false to disable"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [ToggleBulkOtpService] Starting execution', { context });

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

      // Check if setting exists
      const existing = await db.query.systemSettings.findFirst({
        where: eq(schema.systemSettings.key, 'bulk_otp_enabled'),
      });

      if (existing) {
        // Update existing
        await db.update(schema.systemSettings)
          .set({ 
            value: context.enabled ? 'true' : 'false',
            updatedAt: new Date(),
          })
          .where(eq(schema.systemSettings.key, 'bulk_otp_enabled'));
      } else {
        // Create new
        await db.insert(schema.systemSettings).values({
          key: 'bulk_otp_enabled',
          value: context.enabled ? 'true' : 'false',
          description: 'Enable/disable bulk OTP service',
        });
      }

      const action = context.enabled ? 'enabled ✅' : 'disabled ❌';
      logger?.info(`✅ [ToggleBulkOtpService] Bulk service ${action}`, { 
        adminId: admin.id,
        enabled: context.enabled
      });

      return {
        success: true,
        message: `✅ Bulk OTP service has been ${action}.\n\n${context.enabled ? 'Users can now request 2-50 OTPs at once with 20% discount (0.8 coins/OTP).' : 'Users must use regular OTP service (1 coin/OTP).'}`,
      };
    } catch (error) {
      logger?.error('❌ [ToggleBulkOtpService] Error', { error });
      return {
        success: false,
        message: 'Failed to toggle bulk OTP service.',
      };
    }
  },
});
