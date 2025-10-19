import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db, schema } from "../storage/db";
import { eq, sql } from "drizzle-orm";

// Helper function to generate unique referral code
function generateReferralCode(telegramId: string): string {
  const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `REF${telegramId.slice(-4)}${randomPart}`;
}

// Register new user tool
export const registerUserTool = createTool({
  id: "register-user",
  description: "Register a new user with welcome bonus and referral tracking. Use when a new user starts the bot.",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
    username: z.string().optional().describe("Telegram username"),
    firstName: z.string().optional().describe("First name"),
    lastName: z.string().optional().describe("Last name"),
    referralCode: z.string().optional().describe("Referral code used to join (if any)"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    user: z.object({
      id: z.number(),
      telegramId: z.string(),
      coinBalance: z.number(),
      referralCode: z.string(),
      isNewUser: z.boolean(),
    }).optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [RegisterUser] Starting execution', { context });

    try {
      // Check if user already exists
      const existingUser = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.telegramId),
      });

      if (existingUser) {
        logger?.info('📝 [RegisterUser] User already exists', { userId: existingUser.id });
        return {
          success: true,
          user: {
            id: existingUser.id,
            telegramId: existingUser.telegramId,
            coinBalance: existingUser.coinBalance,
            referralCode: existingUser.referralCode,
            isNewUser: false,
          },
          message: `Welcome back! You have ${existingUser.coinBalance} coins.`,
        };
      }

      // Validate referral code if provided
      let referrer = null;
      if (context.referralCode) {
        referrer = await db.query.users.findFirst({
          where: eq(schema.users.referralCode, context.referralCode),
        });
        
        if (!referrer) {
          logger?.warn('⚠️ [RegisterUser] Invalid referral code', { referralCode: context.referralCode });
        }
      }

      // Create new user
      const newReferralCode = generateReferralCode(context.telegramId);
      
      const [newUser] = await db.insert(schema.users).values({
        telegramId: context.telegramId,
        username: context.username || null,
        firstName: context.firstName || null,
        lastName: context.lastName || null,
        coinBalance: 2, // Welcome bonus
        referralCode: newReferralCode,
        referredBy: referrer?.referralCode || null,
      }).returning();

      // Record welcome bonus transaction
      await db.insert(schema.coinTransactions).values({
        userId: newUser.id,
        amount: 2,
        type: 'welcome_bonus',
        description: 'Welcome bonus for new user',
        metadata: {},
      });

      // Give referral bonus to referrer if applicable
      if (referrer) {
        await db.update(schema.users)
          .set({ 
            coinBalance: sql`${schema.users.coinBalance} + 5`,
          })
          .where(eq(schema.users.id, referrer.id));

        await db.insert(schema.coinTransactions).values({
          userId: referrer.id,
          amount: 5,
          type: 'referral',
          description: `Referral bonus for inviting ${context.username || context.telegramId}`,
          metadata: { referredUserId: newUser.id },
        });

        logger?.info('🎁 [RegisterUser] Referral bonus awarded', { 
          referrerId: referrer.id, 
          newUserId: newUser.id 
        });
      }

      logger?.info('✅ [RegisterUser] User registered successfully', { userId: newUser.id });

      return {
        success: true,
        user: {
          id: newUser.id,
          telegramId: newUser.telegramId,
          coinBalance: newUser.coinBalance,
          referralCode: newUser.referralCode,
          isNewUser: true,
        },
        message: referrer 
          ? `Welcome! You got 2 coins as welcome bonus. Your referrer got 5 coins! Your referral code: ${newReferralCode}`
          : `Welcome! You got 2 coins as welcome bonus! Your referral code: ${newReferralCode}`,
      };
    } catch (error) {
      logger?.error('❌ [RegisterUser] Error', { error });
      return {
        success: false,
        message: 'Failed to register user. Please try again.',
      };
    }
  },
});

// Get user balance tool
export const getUserBalanceTool = createTool({
  id: "get-user-balance",
  description: "Get current coin balance and referral info for a user",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    balance: z.number().optional(),
    referralCode: z.string().optional(),
    totalReferrals: z.number().optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [GetBalance] Starting execution', { context });

    try {
      const user = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.telegramId),
      });

      if (!user) {
        return {
          success: false,
          message: 'User not found. Please /start the bot first.',
        };
      }

      // Count total referrals
      const referrals = await db.query.users.findMany({
        where: eq(schema.users.referredBy, user.referralCode),
      });

      logger?.info('✅ [GetBalance] Balance retrieved', { 
        userId: user.id, 
        balance: user.coinBalance 
      });

      return {
        success: true,
        balance: user.coinBalance,
        referralCode: user.referralCode,
        totalReferrals: referrals.length,
        message: `💰 Balance: ${user.coinBalance} coins\n🔗 Referral Code: ${user.referralCode}\n👥 Total Referrals: ${referrals.length}`,
      };
    } catch (error) {
      logger?.error('❌ [GetBalance] Error', { error });
      return {
        success: false,
        message: 'Failed to retrieve balance.',
      };
    }
  },
});

// Check if user is admin
export const checkAdminTool = createTool({
  id: "check-admin",
  description: "Check if a user is an admin",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
  }),
  outputSchema: z.object({
    isAdmin: z.boolean(),
    userId: z.number().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [CheckAdmin] Checking admin status', { context });

    try {
      const user = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.telegramId),
      });

      return {
        isAdmin: user?.isAdmin || false,
        userId: user?.id,
      };
    } catch (error) {
      logger?.error('❌ [CheckAdmin] Error', { error });
      return {
        isAdmin: false,
      };
    }
  },
});
