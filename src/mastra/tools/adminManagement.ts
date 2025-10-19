import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db, schema } from "../storage/db";
import { eq, sql, desc } from "drizzle-orm";

// Add/Remove coins to user (admin only)
export const adminManageCoinsTool = createTool({
  id: "admin-manage-coins",
  description: "Admin tool to add or remove coins from a user's balance",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    targetTelegramId: z.string().describe("Target user's Telegram ID"),
    amount: z.number().describe("Amount to add (positive) or remove (negative)"),
    reason: z.string().describe("Reason for coin adjustment"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    newBalance: z.number().optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [AdminManageCoins] Starting execution', { context });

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

      // Get target user
      const targetUser = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.targetTelegramId),
      });

      if (!targetUser) {
        return {
          success: false,
          message: 'Target user not found.',
        };
      }

      // Check if removal would make balance negative
      if (context.amount < 0 && targetUser.coinBalance + context.amount < 0) {
        return {
          success: false,
          message: `Cannot remove ${Math.abs(context.amount)} coins. User only has ${targetUser.coinBalance} coins.`,
        };
      }

      // Update balance
      await db.update(schema.users)
        .set({ 
          coinBalance: sql`${schema.users.coinBalance} + ${context.amount}`,
        })
        .where(eq(schema.users.id, targetUser.id));

      // Record transaction
      const type = context.amount > 0 ? 'admin_add' : 'admin_remove';
      await db.insert(schema.coinTransactions).values({
        userId: targetUser.id,
        amount: context.amount,
        type,
        description: `Admin adjustment: ${context.reason}`,
        metadata: { adminId: admin.id },
      });

      const newBalance = targetUser.coinBalance + context.amount;

      logger?.info('✅ [AdminManageCoins] Coins updated', { 
        adminId: admin.id,
        targetUserId: targetUser.id,
        amount: context.amount,
        newBalance,
      });

      return {
        success: true,
        newBalance,
        message: `✅ ${context.amount > 0 ? 'Added' : 'Removed'} ${Math.abs(context.amount)} coins ${context.amount > 0 ? 'to' : 'from'} user ${context.targetTelegramId}\n\nNew balance: ${newBalance} coins\nReason: ${context.reason}`,
      };
    } catch (error) {
      logger?.error('❌ [AdminManageCoins] Error', { error });
      return {
        success: false,
        message: 'Failed to manage coins.',
      };
    }
  },
});

// Approve/Reject deposit request (admin only)
export const adminManageDepositTool = createTool({
  id: "admin-manage-deposit",
  description: "Admin tool to approve or reject deposit requests",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    depositId: z.number().describe("Deposit request ID"),
    action: z.enum(["approve", "reject"]).describe("Action to take"),
    rejectionReason: z.string().optional().describe("Reason for rejection (required if rejecting)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [AdminManageDeposit] Starting execution', { context });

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

      // Get deposit request
      const deposit = await db.query.depositRequests.findFirst({
        where: eq(schema.depositRequests.id, context.depositId),
        with: {
          user: true,
        },
      });

      if (!deposit) {
        return {
          success: false,
          message: 'Deposit request not found.',
        };
      }

      if (deposit.status !== 'pending') {
        return {
          success: false,
          message: `Deposit already ${deposit.status}.`,
        };
      }

      if (context.action === 'approve') {
        // Update deposit status
        await db.update(schema.depositRequests)
          .set({ 
            status: 'approved',
            approvedBy: admin.id,
          })
          .where(eq(schema.depositRequests.id, deposit.id));

        // Add coins to user
        await db.update(schema.users)
          .set({ 
            coinBalance: sql`${schema.users.coinBalance} + ${deposit.coins}`,
          })
          .where(eq(schema.users.id, deposit.userId));

        // Record transaction
        await db.insert(schema.coinTransactions).values({
          userId: deposit.userId,
          amount: deposit.coins,
          type: 'deposit',
          description: `Deposit approved: ${deposit.amount} TK via ${deposit.paymentMethod}`,
          metadata: { 
            depositId: deposit.id,
            adminId: admin.id,
          },
        });

        logger?.info('✅ [AdminManageDeposit] Deposit approved', { 
          adminId: admin.id,
          depositId: deposit.id,
          userId: deposit.userId,
          coins: deposit.coins,
        });

        return {
          success: true,
          message: `✅ Deposit #${deposit.id} approved!\n\nUser: ${deposit.user.telegramId}\nAmount: ${deposit.amount} TK\nCoins added: ${deposit.coins}\n\nUser will be notified.`,
        };
      } else {
        // Reject
        if (!context.rejectionReason) {
          return {
            success: false,
            message: 'Rejection reason is required.',
          };
        }

        await db.update(schema.depositRequests)
          .set({ 
            status: 'rejected',
            approvedBy: admin.id,
            rejectionReason: context.rejectionReason,
          })
          .where(eq(schema.depositRequests.id, deposit.id));

        logger?.info('✅ [AdminManageDeposit] Deposit rejected', { 
          adminId: admin.id,
          depositId: deposit.id,
          reason: context.rejectionReason,
        });

        return {
          success: true,
          message: `❌ Deposit #${deposit.id} rejected.\n\nUser: ${deposit.user.telegramId}\nReason: ${context.rejectionReason}\n\nUser will be notified.`,
        };
      }
    } catch (error) {
      logger?.error('❌ [AdminManageDeposit] Error', { error });
      return {
        success: false,
        message: 'Failed to manage deposit.',
      };
    }
  },
});

// Get pending deposits (admin only)
export const adminGetPendingDepositsTool = createTool({
  id: "admin-get-pending-deposits",
  description: "Admin tool to view all pending deposit requests",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    limit: z.number().default(20).describe("Number of pending deposits to show"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    deposits: z.array(z.object({
      id: z.number(),
      userId: z.number(),
      userTelegramId: z.string(),
      amount: z.number(),
      coins: z.number(),
      method: z.string(),
      senderNumber: z.string(),
      transactionId: z.string(),
      createdAt: z.date(),
    })).optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [AdminGetPendingDeposits] Starting execution', { context });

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

      const deposits = await db.query.depositRequests.findMany({
        where: eq(schema.depositRequests.status, 'pending'),
        with: {
          user: true,
        },
        orderBy: [desc(schema.depositRequests.createdAt)],
        limit: context.limit,
      });

      if (deposits.length === 0) {
        return {
          success: true,
          deposits: [],
          message: 'No pending deposits.',
        };
      }

      const formattedDeposits = deposits.map(dep => ({
        id: dep.id,
        userId: dep.userId,
        userTelegramId: dep.user.telegramId,
        amount: dep.amount,
        coins: dep.coins,
        method: dep.paymentMethod,
        senderNumber: dep.senderNumber,
        transactionId: dep.transactionId,
        createdAt: dep.createdAt,
      }));

      let message = '💸 Pending Deposits:\n\n';
      formattedDeposits.forEach((dep, idx) => {
        message += `${idx + 1}. ID: ${dep.id}\n`;
        message += `   User: ${dep.userTelegramId}\n`;
        message += `   Amount: ${dep.amount} TK (${dep.coins} coins)\n`;
        message += `   Method: ${dep.method.toUpperCase()}\n`;
        message += `   From: ${dep.senderNumber}\n`;
        message += `   TrxID: ${dep.transactionId}\n`;
        message += `   Date: ${dep.createdAt.toLocaleString()}\n\n`;
      });

      message += `Total pending: ${deposits.length}`;

      logger?.info('✅ [AdminGetPendingDeposits] Retrieved', { 
        adminId: admin.id,
        count: deposits.length,
      });

      return {
        success: true,
        deposits: formattedDeposits,
        message,
      };
    } catch (error) {
      logger?.error('❌ [AdminGetPendingDeposits] Error', { error });
      return {
        success: false,
        message: 'Failed to retrieve pending deposits.',
      };
    }
  },
});

// Add email account (admin only)
export const adminAddEmailAccountTool = createTool({
  id: "admin-add-email-account",
  description: "Admin tool to add Outlook/Hotmail email account for OTP service",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    email: z.string().email().describe("Email address (Outlook/Hotmail)"),
    notes: z.string().optional().describe("Admin notes about this email"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    emailId: z.number().optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [AdminAddEmail] Starting execution', { context });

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

      // Add email
      const [emailAccount] = await db.insert(schema.emailAccounts).values({
        email: context.email,
        isActive: true,
        notes: context.notes || null,
      }).returning();

      logger?.info('✅ [AdminAddEmail] Email added', { 
        adminId: admin.id,
        emailId: emailAccount.id,
        email: context.email,
      });

      return {
        success: true,
        emailId: emailAccount.id,
        message: `✅ Email account added!\n\nEmail: ${context.email}\nID: ${emailAccount.id}\nStatus: Active\n\n⚠️ Note: Configure Outlook API access for automatic OTP retrieval.`,
      };
    } catch (error) {
      logger?.error('❌ [AdminAddEmail] Error', { error });
      return {
        success: false,
        message: 'Failed to add email account.',
      };
    }
  },
});

// Update payment settings (admin only)
export const adminUpdatePaymentSettingsTool = createTool({
  id: "admin-update-payment-settings",
  description: "Admin tool to set or update bKash/Nagad payment information",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    method: z.enum(["bkash", "nagad"]).describe("Payment method"),
    accountNumber: z.string().describe("Account/phone number"),
    accountName: z.string().optional().describe("Account holder name"),
    instructions: z.string().optional().describe("Payment instructions for users"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [AdminUpdatePayment] Starting execution', { context });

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

      // Check if payment setting exists
      const existing = await db.query.paymentSettings.findFirst({
        where: eq(schema.paymentSettings.method, context.method),
      });

      if (existing) {
        // Update existing
        await db.update(schema.paymentSettings)
          .set({ 
            accountNumber: context.accountNumber,
            accountName: context.accountName || null,
            instructions: context.instructions || null,
            isActive: true,
          })
          .where(eq(schema.paymentSettings.id, existing.id));

        logger?.info('✅ [AdminUpdatePayment] Payment updated', { 
          adminId: admin.id,
          method: context.method,
        });

        return {
          success: true,
          message: `✅ ${context.method.toUpperCase()} payment info updated!\n\nNumber: ${context.accountNumber}\nName: ${context.accountName || 'N/A'}\n\nUsers can now deposit via ${context.method.toUpperCase()}.`,
        };
      } else {
        // Create new
        await db.insert(schema.paymentSettings).values({
          method: context.method,
          accountNumber: context.accountNumber,
          accountName: context.accountName || null,
          instructions: context.instructions || null,
          isActive: true,
        });

        logger?.info('✅ [AdminUpdatePayment] Payment created', { 
          adminId: admin.id,
          method: context.method,
        });

        return {
          success: true,
          message: `✅ ${context.method.toUpperCase()} payment info added!\n\nNumber: ${context.accountNumber}\nName: ${context.accountName || 'N/A'}\n\nUsers can now deposit via ${context.method.toUpperCase()}.`,
        };
      }
    } catch (error) {
      logger?.error('❌ [AdminUpdatePayment] Error', { error });
      return {
        success: false,
        message: 'Failed to update payment settings.',
      };
    }
  },
});

// Manually set OTP for a request (admin only)
export const adminSetOtpTool = createTool({
  id: "admin-set-otp",
  description: "Admin tool to manually set OTP code for a request (temporary solution until API integration)",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    otpRequestId: z.number().describe("OTP request ID"),
    otpCode: z.string().describe("OTP code received in email"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [AdminSetOtp] Starting execution', { context });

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

      // Get OTP request
      const otpRequest = await db.query.otpRequests.findFirst({
        where: eq(schema.otpRequests.id, context.otpRequestId),
        with: {
          user: true,
          emailAccount: true,
        },
      });

      if (!otpRequest) {
        return {
          success: false,
          message: 'OTP request not found.',
        };
      }

      // Update OTP
      await db.update(schema.otpRequests)
        .set({ 
          otpCode: context.otpCode,
          status: 'received',
        })
        .where(eq(schema.otpRequests.id, context.otpRequestId));

      logger?.info('✅ [AdminSetOtp] OTP set', { 
        adminId: admin.id,
        otpRequestId: context.otpRequestId,
      });

      return {
        success: true,
        message: `✅ OTP set for request #${context.otpRequestId}\n\nUser: ${otpRequest.user.telegramId}\nEmail: ${otpRequest.emailAccount.email}\nPlatform: ${otpRequest.platform}\nOTP: ${context.otpCode}\n\nUser can now retrieve it with /inbox ${context.otpRequestId}`,
      };
    } catch (error) {
      logger?.error('❌ [AdminSetOtp] Error', { error });
      return {
        success: false,
        message: 'Failed to set OTP.',
      };
    }
  },
});
