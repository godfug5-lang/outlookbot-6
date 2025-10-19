import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db, schema } from "../storage/db";
import { eq, sql, and, gte, desc, count } from "drizzle-orm";

/**
 * Get admin analytics dashboard
 */
export const getAnalyticsDashboardTool = createTool({
  id: "get-analytics-dashboard",
  description: "Admin tool to view comprehensive analytics dashboard - revenue, popular platforms, user stats, etc.",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    period: z.enum(["today", "week", "month", "all"]).default("today").describe("Time period for analytics"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [Analytics] Starting execution', { context });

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

      // Calculate date range
      const now = new Date();
      let startDate: Date;
      
      if (context.period === 'today') {
        startDate = new Date(now.setHours(0, 0, 0, 0));
      } else if (context.period === 'week') {
        startDate = new Date(now.setDate(now.getDate() - 7));
      } else if (context.period === 'month') {
        startDate = new Date(now.setDate(now.getDate() - 30));
      } else {
        startDate = new Date(0); // Beginning of time
      }

      // Get revenue data (deposits approved)
      const deposits = await db.query.depositRequests.findMany({
        where: and(
          eq(schema.depositRequests.status, 'approved'),
          gte(schema.depositRequests.updatedAt, startDate),
        ),
      });

      const totalRevenue = deposits.reduce((sum, d) => sum + d.amount, 0);
      const totalCoinsGiven = deposits.reduce((sum, d) => sum + d.coins, 0);

      // Get OTP stats
      const otpRequests = await db.query.otpRequests.findMany({
        where: gte(schema.otpRequests.createdAt, startDate),
      });

      const otpsByPlatform: Record<string, number> = {};
      const otpSuccess = otpRequests.filter(r => r.otpCode).length;

      otpRequests.forEach(req => {
        otpsByPlatform[req.platform] = (otpsByPlatform[req.platform] || 0) + 1;
      });

      const mostPopularPlatform = Object.entries(otpsByPlatform)
        .sort(([, a], [, b]) => b - a)[0];

      // Get user stats
      const totalUsers = await db.query.users.findMany();
      const newUsers = totalUsers.filter(u => new Date(u.createdAt) >= startDate);
      const activeUsers = await db.query.otpRequests.findMany({
        where: gte(schema.otpRequests.createdAt, startDate),
      });
      const uniqueActiveUsers = new Set(activeUsers.map(r => r.userId)).size;

      // Get coin transactions stats
      const coinTransactions = await db.query.coinTransactions.findMany({
        where: gte(schema.coinTransactions.createdAt, startDate),
      });

      const coinsSpent = coinTransactions
        .filter(t => t.amount < 0)
        .reduce((sum, t) => sum + Math.abs(t.amount), 0);
      const coinsAdded = coinTransactions
        .filter(t => t.amount > 0)
        .reduce((sum, t) => sum + t.amount, 0);

      // Build dashboard message
      const periodName = context.period === 'today' ? 'Today' : 
                        context.period === 'week' ? 'Last 7 Days' :
                        context.period === 'month' ? 'Last 30 Days' : 'All Time';

      let message = `📊 **Analytics Dashboard** (${periodName})\n\n`;
      
      message += `💰 **Revenue:**\n`;
      message += `   Total: ${totalRevenue} TK\n`;
      message += `   Deposits: ${deposits.length}\n`;
      message += `   Coins sold: ${totalCoinsGiven}\n\n`;

      message += `📧 **OTP Service:**\n`;
      message += `   Total requests: ${otpRequests.length}\n`;
      message += `   Successful: ${otpSuccess} (${Math.round((otpSuccess/otpRequests.length)*100) || 0}%)\n`;
      message += `   Coins spent: ${coinsSpent}\n`;
      if (mostPopularPlatform) {
        message += `   Most popular: ${mostPopularPlatform[0]} (${mostPopularPlatform[1]} requests)\n`;
      }
      message += `\n`;

      message += `📈 **Platform Breakdown:**\n`;
      Object.entries(otpsByPlatform)
        .sort(([, a], [, b]) => b - a)
        .forEach(([platform, count]) => {
          message += `   ${platform}: ${count}\n`;
        });
      message += `\n`;

      message += `👥 **Users:**\n`;
      message += `   Total users: ${totalUsers.length}\n`;
      message += `   New users: ${newUsers.length}\n`;
      message += `   Active users: ${uniqueActiveUsers}\n`;
      message += `   Retention: ${Math.round((uniqueActiveUsers/totalUsers.length)*100) || 0}%\n\n`;

      message += `💎 **Coin Economy:**\n`;
      message += `   Coins added: ${coinsAdded}\n`;
      message += `   Coins spent: ${coinsSpent}\n`;
      message += `   Net flow: ${coinsAdded - coinsSpent}\n`;

      logger?.info('✅ [Analytics] Dashboard generated', { 
        period: context.period,
        revenue: totalRevenue,
        otpRequests: otpRequests.length,
      });

      return {
        success: true,
        message,
      };
    } catch (error) {
      logger?.error('❌ [Analytics] Error', { error });
      return {
        success: false,
        message: 'Failed to generate analytics dashboard.',
      };
    }
  },
});

/**
 * Get top users by activity
 */
export const getTopUsersTool = createTool({
  id: "get-top-users",
  description: "Admin tool to view top users by OTP usage or coins spent",
  inputSchema: z.object({
    adminTelegramId: z.string().describe("Admin's Telegram user ID"),
    limit: z.number().default(10).describe("Number of top users to show"),
    sortBy: z.enum(["otp_usage", "coins_spent", "referrals"]).default("otp_usage").describe("Sort criteria"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [TopUsers] Starting execution', { context });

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

      let message = '';

      if (context.sortBy === 'otp_usage') {
        // Get users with most OTP requests
        const otpCounts = await db
          .select({
            userId: schema.otpRequests.userId,
            count: count(),
          })
          .from(schema.otpRequests)
          .groupBy(schema.otpRequests.userId)
          .orderBy(desc(count()))
          .limit(context.limit);

        const userIds = otpCounts.map(o => o.userId);
        const users = await db.query.users.findMany({
          where: sql`${schema.users.id} IN ${userIds}`,
        });

        message = `🏆 **Top ${context.limit} Users by OTP Usage:**\n\n`;
        
        otpCounts.forEach((otpCount, idx) => {
          const user = users.find(u => u.id === otpCount.userId);
          if (user) {
            message += `${idx + 1}. ${user.firstName || 'Unknown'} (@${user.username || 'N/A'})\n`;
            message += `   OTP requests: ${otpCount.count}\n`;
            message += `   Balance: ${user.coinBalance} coins\n\n`;
          }
        });

      } else if (context.sortBy === 'coins_spent') {
        // Get users who spent most coins
        const coinSpent = await db
          .select({
            userId: schema.coinTransactions.userId,
            totalSpent: sql<number>`SUM(ABS(${schema.coinTransactions.amount}))`,
          })
          .from(schema.coinTransactions)
          .where(sql`${schema.coinTransactions.amount} < 0`)
          .groupBy(schema.coinTransactions.userId)
          .orderBy(desc(sql`SUM(ABS(${schema.coinTransactions.amount}))`))
          .limit(context.limit);

        const userIds = coinSpent.map(c => c.userId);
        const users = await db.query.users.findMany({
          where: sql`${schema.users.id} IN ${userIds}`,
        });

        message = `🏆 **Top ${context.limit} Users by Coins Spent:**\n\n`;
        
        coinSpent.forEach((spent, idx) => {
          const user = users.find(u => u.id === spent.userId);
          if (user) {
            message += `${idx + 1}. ${user.firstName || 'Unknown'} (@${user.username || 'N/A'})\n`;
            message += `   Coins spent: ${spent.totalSpent}\n`;
            message += `   Current balance: ${user.coinBalance} coins\n\n`;
          }
        });

      } else {
        // Get users with most referrals
        const allUsers = await db.query.users.findMany();
        const referralCounts: Record<string, number> = {};

        allUsers.forEach(user => {
          if (user.referredBy) {
            referralCounts[user.referredBy] = (referralCounts[user.referredBy] || 0) + 1;
          }
        });

        const topReferrers = Object.entries(referralCounts)
          .sort(([, a], [, b]) => b - a)
          .slice(0, context.limit);

        message = `🏆 **Top ${context.limit} Users by Referrals:**\n\n`;
        
        for (const [referralCode, count] of topReferrers) {
          const user = allUsers.find(u => u.referralCode === referralCode);
          if (user) {
            message += `${topReferrers.indexOf([referralCode, count]) + 1}. ${user.firstName || 'Unknown'} (@${user.username || 'N/A'})\n`;
            message += `   Referrals: ${count}\n`;
            message += `   Referral code: ${referralCode}\n\n`;
          }
        }
      }

      logger?.info('✅ [TopUsers] Top users retrieved', { 
        sortBy: context.sortBy,
        count: context.limit,
      });

      return {
        success: true,
        message,
      };
    } catch (error) {
      logger?.error('❌ [TopUsers] Error', { error });
      return {
        success: false,
        message: 'Failed to retrieve top users.',
      };
    }
  },
});
