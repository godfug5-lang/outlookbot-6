import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db } from "../storage/db";
import { users, coinTransactions, otpRequests } from "../storage/schema";
import { eq, sql, and, gte } from "drizzle-orm";

export const claimDailyBonusTool = createTool({
  id: "claim-daily-bonus",
  description: `Claim daily login bonus (1 coin). Users can claim once every 24 hours. Rewards loyalty.`,
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    bonusCoins: z.number().optional(),
    nextClaimTime: z.string().optional(),
  }),
  execute: async ({ context: { telegramId }, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🎁 [Daily Bonus] Checking eligibility', { telegramId });

    try {
      const user = await db.query.users.findFirst({
        where: eq(users.telegramId, telegramId),
      });

      if (!user) {
        return {
          success: false,
          message: 'User not found. Please /start the bot first.',
        };
      }

      // Check last daily bonus claim
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      
      const lastBonus = await db.query.coinTransactions.findFirst({
        where: and(
          eq(coinTransactions.userId, user.id),
          eq(coinTransactions.type, 'daily_bonus'),
          gte(coinTransactions.createdAt, oneDayAgo)
        ),
        orderBy: (coinTransactions, { desc }) => [desc(coinTransactions.createdAt)],
      });

      if (lastBonus) {
        const nextClaimTime = new Date(lastBonus.createdAt.getTime() + 24 * 60 * 60 * 1000);
        const hoursLeft = Math.ceil((nextClaimTime.getTime() - Date.now()) / (60 * 60 * 1000));
        
        return {
          success: false,
          message: `⏰ You already claimed your daily bonus!\n\nNext claim available in ${hoursLeft} hours.`,
          nextClaimTime: nextClaimTime.toISOString(),
        };
      }

      // Give bonus
      const bonusAmount = 1;
      
      await db.update(users)
        .set({ 
          coinBalance: sql`${users.coinBalance} + ${bonusAmount}` 
        })
        .where(eq(users.id, user.id));

      await db.insert(coinTransactions).values({
        userId: user.id,
        amount: bonusAmount,
        type: 'daily_bonus',
        description: 'Daily login bonus',
      });

      logger?.info('✅ [Daily Bonus] Claimed successfully', { 
        userId: user.id, 
        bonusAmount 
      });

      return {
        success: true,
        message: `🎁 Daily bonus claimed!\n\n+${bonusAmount} coin added to your account\n💰 New balance: ${user.coinBalance + bonusAmount} coins\n\nCome back tomorrow for another bonus!`,
        bonusCoins: bonusAmount,
        nextClaimTime: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
    } catch (error) {
      logger?.error('❌ [Daily Bonus] Error', { error });
      return {
        success: false,
        message: 'Failed to claim daily bonus. Please try again.',
      };
    }
  },
});

export const checkWeekendOfferTool = createTool({
  id: "check-weekend-offer",
  description: `Check if weekend special offer is active (Friday-Sunday). Weekend offer: 50% bonus coins on deposits.`,
  inputSchema: z.object({}),
  outputSchema: z.object({
    active: z.boolean(),
    message: z.string(),
    bonusPercentage: z.number().optional(),
  }),
  execute: async ({ mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🎉 [Weekend Offer] Checking weekend offer status');

    try {
      const now = new Date();
      const dayOfWeek = now.getDay(); // 0 = Sunday, 5 = Friday, 6 = Saturday
      
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 5 || dayOfWeek === 6;
      
      if (isWeekend) {
        logger?.info('✅ [Weekend Offer] Weekend offer is active');
        return {
          active: true,
          bonusPercentage: 50,
          message: `🎉 WEEKEND SPECIAL! 🎉\n\n50% BONUS on all deposits!\n\nDeposit now and get extra coins:\n• 10 TK = 150 coins (instead of 100)\n• 50 TK = 750 coins (instead of 500)\n• 100 TK = 1500 coins (instead of 1000)\n\nOffer valid Friday-Sunday only!`,
        };
      } else {
        const daysUntilFriday = (5 - dayOfWeek + 7) % 7 || 7;
        logger?.info('❌ [Weekend Offer] Weekend offer not active', { daysUntilFriday });
        
        return {
          active: false,
          message: `Weekend offer not active.\n\nNext weekend offer in ${daysUntilFriday} days (Friday).\n\n🎁 50% bonus coins on all deposits during weekends!`,
        };
      }
    } catch (error) {
      logger?.error('❌ [Weekend Offer] Error', { error });
      return {
        active: false,
        message: 'Failed to check weekend offer status.',
      };
    }
  },
});

export const getLoyaltyRewardsTool = createTool({
  id: "get-loyalty-rewards",
  description: `Check user's loyalty tier and rewards. Tiers based on total OTP requests: Bronze (10+), Silver (50+), Gold (100+), Platinum (200+). Each tier gets discount benefits.`,
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    tier: z.string().optional(),
    totalRequests: z.number().optional(),
    discount: z.number().optional(),
    nextTier: z.string().optional(),
    requestsToNextTier: z.number().optional(),
    message: z.string(),
  }),
  execute: async ({ context: { telegramId }, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('👑 [Loyalty] Checking loyalty tier', { telegramId });

    try {
      const user = await db.query.users.findFirst({
        where: eq(users.telegramId, telegramId),
      });

      if (!user) {
        return {
          success: false,
          message: 'User not found.',
        };
      }

      // Count total OTP requests
      const totalRequestsResult = await db
        .select({ count: sql<number>`count(*)` })
        .from(otpRequests)
        .where(eq(otpRequests.userId, user.id));
      
      const totalRequests = Number(totalRequestsResult[0]?.count || 0);

      // Determine tier
      let tier = 'Starter';
      let discount = 0;
      let nextTier = 'Bronze';
      let requestsToNextTier = 10 - totalRequests;

      if (totalRequests >= 200) {
        tier = 'Platinum';
        discount = 20;
        nextTier = 'MAX';
        requestsToNextTier = 0;
      } else if (totalRequests >= 100) {
        tier = 'Gold';
        discount = 15;
        nextTier = 'Platinum';
        requestsToNextTier = 200 - totalRequests;
      } else if (totalRequests >= 50) {
        tier = 'Silver';
        discount = 10;
        nextTier = 'Gold';
        requestsToNextTier = 100 - totalRequests;
      } else if (totalRequests >= 10) {
        tier = 'Bronze';
        discount = 5;
        nextTier = 'Silver';
        requestsToNextTier = 50 - totalRequests;
      }

      logger?.info('✅ [Loyalty] Tier calculated', { 
        userId: user.id, 
        tier, 
        totalRequests, 
        discount 
      });

      const tierEmoji = {
        'Starter': '⭐',
        'Bronze': '🥉',
        'Silver': '🥈',
        'Gold': '🥇',
        'Platinum': '💎'
      }[tier] || '⭐';

      let message = `${tierEmoji} LOYALTY STATUS\n\nTier: ${tier}\nTotal OTPs: ${totalRequests}\nDiscount: ${discount}%\n\n`;

      if (nextTier !== 'MAX') {
        message += `📈 Next tier: ${nextTier}\nNeed ${requestsToNextTier} more OTP requests\n\n`;
      } else {
        message += `🎉 You've reached MAX tier!\n\n`;
      }

      message += `💡 Benefits:\n`;
      if (discount > 0) {
        message += `• ${discount}% off on bulk OTP orders\n`;
      }
      message += `• Priority support\n• Early access to new features`;

      return {
        success: true,
        tier,
        totalRequests,
        discount,
        nextTier: nextTier !== 'MAX' ? nextTier : undefined,
        requestsToNextTier: nextTier !== 'MAX' ? requestsToNextTier : undefined,
        message,
      };
    } catch (error) {
      logger?.error('❌ [Loyalty] Error', { error });
      return {
        success: false,
        message: 'Failed to check loyalty status.',
      };
    }
  },
});
