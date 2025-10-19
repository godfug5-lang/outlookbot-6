import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db, schema } from "../storage/db";
import { eq, sql, and, desc } from "drizzle-orm";

// Create deposit request tool
export const createDepositRequestTool = createTool({
  id: "create-deposit-request",
  description: "Create a deposit request (bKash/Nagad). User must provide payment method, sender number, and transaction ID.",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
    amount: z.number().min(10).describe("Amount in BDT (minimum 10 TK)"),
    paymentMethod: z.enum(["bkash", "nagad"]).describe("Payment method used"),
    senderNumber: z.string().describe("Phone number that sent the payment"),
    transactionId: z.string().describe("Transaction ID from bKash/Nagad"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    depositId: z.number().optional(),
    coins: z.number().optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [CreateDeposit] Starting execution', { context });

    try {
      // Validate minimum amount
      if (context.amount < 10) {
        return {
          success: false,
          message: 'Minimum deposit amount is 10 TK.',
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

      // Calculate coins (10 TK = 100 coins)
      const coins = context.amount * 10;

      // Create deposit request
      const [depositRequest] = await db.insert(schema.depositRequests).values({
        userId: user.id,
        amount: context.amount,
        coins: coins,
        paymentMethod: context.paymentMethod,
        senderNumber: context.senderNumber,
        transactionId: context.transactionId,
        status: 'pending',
      }).returning();

      logger?.info('✅ [CreateDeposit] Deposit request created', { 
        userId: user.id,
        depositId: depositRequest.id,
        amount: context.amount,
      });

      return {
        success: true,
        depositId: depositRequest.id,
        coins: coins,
        message: `✅ Deposit request submitted!\n\n📋 Details:\n• Request ID: ${depositRequest.id}\n• Amount: ${context.amount} TK\n• Coins: ${coins}\n• Payment: ${context.paymentMethod.toUpperCase()}\n• From: ${context.senderNumber}\n• TrxID: ${context.transactionId}\n\n⏳ Status: Pending admin approval\n\nYou'll be notified once approved.`,
      };
    } catch (error) {
      logger?.error('❌ [CreateDeposit] Error', { error });
      return {
        success: false,
        message: 'Failed to create deposit request. Please try again.',
      };
    }
  },
});

// Get payment info tool
export const getPaymentInfoTool = createTool({
  id: "get-payment-info",
  description: "Get payment information (bKash/Nagad numbers) for deposits",
  inputSchema: z.object({
    method: z.enum(["bkash", "nagad"]).optional().describe("Specific payment method, or leave empty for all"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    paymentMethods: z.array(z.object({
      method: z.string(),
      accountNumber: z.string(),
      accountName: z.string().optional(),
      instructions: z.string().optional(),
    })).optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [GetPaymentInfo] Starting execution', { context });

    try {
      const whereClause = context.method 
        ? and(
            eq(schema.paymentSettings.method, context.method),
            eq(schema.paymentSettings.isActive, true)
          )
        : eq(schema.paymentSettings.isActive, true);

      const settings = await db.query.paymentSettings.findMany({
        where: whereClause,
      });

      if (settings.length === 0) {
        return {
          success: false,
          message: 'No payment methods configured. Please contact admin.',
        };
      }

      const paymentMethods = settings.map(s => ({
        method: s.method,
        accountNumber: s.accountNumber,
        accountName: s.accountName || undefined,
        instructions: s.instructions || undefined,
      }));

      let message = '💳 Payment Information:\n\n';
      paymentMethods.forEach((pm, idx) => {
        message += `${idx + 1}. ${pm.method.toUpperCase()}\n`;
        message += `   Number: ${pm.accountNumber}\n`;
        if (pm.accountName) {
          message += `   Name: ${pm.accountName}\n`;
        }
        if (pm.instructions) {
          message += `   Note: ${pm.instructions}\n`;
        }
        message += '\n';
      });

      message += '💰 Rate: 10 TK = 100 Coins\n';
      message += '📝 Minimum: 10 TK\n\n';
      message += 'After payment, submit deposit request with:\n';
      message += '• Payment method\n';
      message += '• Your sender number\n';
      message += '• Transaction ID';

      logger?.info('✅ [GetPaymentInfo] Payment info retrieved', { 
        count: settings.length,
      });

      return {
        success: true,
        paymentMethods,
        message,
      };
    } catch (error) {
      logger?.error('❌ [GetPaymentInfo] Error', { error });
      return {
        success: false,
        message: 'Failed to retrieve payment information.',
      };
    }
  },
});

// Get user's deposit history
export const getDepositHistoryTool = createTool({
  id: "get-deposit-history",
  description: "Get deposit history for a user",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
    limit: z.number().default(10).describe("Number of recent deposits to show"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    deposits: z.array(z.object({
      id: z.number(),
      amount: z.number(),
      coins: z.number(),
      method: z.string(),
      status: z.string(),
      createdAt: z.date(),
    })).optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [GetDepositHistory] Starting execution', { context });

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

      const deposits = await db.query.depositRequests.findMany({
        where: eq(schema.depositRequests.userId, user.id),
        orderBy: [desc(schema.depositRequests.createdAt)],
        limit: context.limit,
      });

      if (deposits.length === 0) {
        return {
          success: true,
          deposits: [],
          message: 'No deposit history found.',
        };
      }

      const formattedDeposits = deposits.map(dep => ({
        id: dep.id,
        amount: dep.amount,
        coins: dep.coins,
        method: dep.paymentMethod,
        status: dep.status,
        createdAt: dep.createdAt,
      }));

      let message = '💸 Deposit History:\n\n';
      formattedDeposits.forEach((dep, idx) => {
        const statusEmoji = dep.status === 'approved' ? '✅' : dep.status === 'rejected' ? '❌' : '⏳';
        message += `${idx + 1}. ${statusEmoji} ID: ${dep.id}\n`;
        message += `   Amount: ${dep.amount} TK (${dep.coins} coins)\n`;
        message += `   Method: ${dep.method.toUpperCase()}\n`;
        message += `   Status: ${dep.status}\n`;
        message += `   Date: ${dep.createdAt.toLocaleString()}\n\n`;
      });

      logger?.info('✅ [GetDepositHistory] History retrieved', { 
        userId: user.id,
        count: deposits.length,
      });

      return {
        success: true,
        deposits: formattedDeposits,
        message,
      };
    } catch (error) {
      logger?.error('❌ [GetDepositHistory] Error', { error });
      return {
        success: false,
        message: 'Failed to retrieve deposit history.',
      };
    }
  },
});
