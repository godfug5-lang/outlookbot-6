import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db } from "../storage/db";
import { users, otpRequests, coinTransactions } from "../storage/schema";
import { eq, and, gte, sql, desc } from "drizzle-orm";

export const checkRateLimitTool = createTool({
  id: "check-rate-limit",
  description: `Check if a user has exceeded rate limits. Rate limits:
- 10 OTP requests per hour for regular users
- 50 OTP requests per hour for power users (>100 coins)
- 3 requests per minute to prevent spam
Returns whether the user is allowed to make a request and how long to wait if rate limited.`,
  inputSchema: z.object({
    userId: z.number().describe("User's database ID"),
  }),
  outputSchema: z.object({
    allowed: z.boolean(),
    reason: z.string(),
    waitTimeMinutes: z.number().optional(),
  }),
  execute: async ({ context: { userId }, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [Rate Limit] Checking rate limit for user:', { userId });

    const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    
    if (!user || user.length === 0) {
      return { allowed: false, reason: "User not found" };
    }

    const userData = user[0];

    if (userData.isBlacklisted) {
      return { 
        allowed: false, 
        reason: `You are blacklisted: ${userData.blacklistedReason || 'Policy violation'}` 
      };
    }

    const now = new Date();
    const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    const oneMinuteAgo = new Date(now.getTime() - 60 * 1000);

    const requestsLastHour = await db
      .select({ count: sql<number>`count(*)` })
      .from(otpRequests)
      .where(
        and(
          eq(otpRequests.userId, userId),
          gte(otpRequests.createdAt, oneHourAgo)
        )
      );

    const requestsLastMinute = await db
      .select({ count: sql<number>`count(*)` })
      .from(otpRequests)
      .where(
        and(
          eq(otpRequests.userId, userId),
          gte(otpRequests.createdAt, oneMinuteAgo)
        )
      );

    const hourlyCount = Number(requestsLastHour[0]?.count || 0);
    const minuteCount = Number(requestsLastMinute[0]?.count || 0);

    const hourlyLimit = userData.coinBalance > 100 ? 50 : 10;

    logger?.info('📊 [Rate Limit] Usage stats:', { 
      userId, 
      hourlyCount, 
      hourlyLimit, 
      minuteCount,
      coinBalance: userData.coinBalance 
    });

    if (minuteCount >= 3) {
      return {
        allowed: false,
        reason: "⏰ Too many requests! Please wait 1 minute before trying again.",
        waitTimeMinutes: 1
      };
    }

    if (hourlyCount >= hourlyLimit) {
      return {
        allowed: false,
        reason: `⏰ Hourly limit reached (${hourlyLimit} requests/hour). Please try again later.`,
        waitTimeMinutes: 60
      };
    }

    await db.update(users)
      .set({ lastRequestAt: now })
      .where(eq(users.id, userId));

    logger?.info('✅ [Rate Limit] Request allowed:', { userId });
    
    return {
      allowed: true,
      reason: `Request allowed. You have ${hourlyLimit - hourlyCount - 1} requests left this hour.`
    };
  },
});

export const detectSuspiciousActivityTool = createTool({
  id: "detect-suspicious-activity",
  description: `Detect suspicious activity patterns for a user:
- Multiple failed OTP requests in a row
- Too many requests from the same IP (if available)
- Unusual request patterns
Increments suspicious activity counter and may trigger blacklist if threshold exceeded.`,
  inputSchema: z.object({
    userId: z.number().describe("User's database ID"),
    reason: z.string().optional().describe("Specific reason for suspicion"),
  }),
  outputSchema: z.object({
    isSuspicious: z.boolean(),
    suspicionLevel: z.string(),
    message: z.string(),
  }),
  execute: async ({ context: { userId, reason }, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔍 [Suspicious Activity] Checking user:', { userId, reason });

    const user = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    
    if (!user || user.length === 0) {
      return { 
        isSuspicious: false, 
        suspicionLevel: 'none',
        message: "User not found" 
      };
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    
    const recentRequests = await db
      .select()
      .from(otpRequests)
      .where(
        and(
          eq(otpRequests.userId, userId),
          gte(otpRequests.createdAt, oneHourAgo)
        )
      )
      .orderBy(desc(otpRequests.createdAt))
      .limit(10);

    const failedRequests = recentRequests.filter((r: typeof recentRequests[0]) => r.status === 'failed');
    const failureRate = recentRequests.length > 0 ? failedRequests.length / recentRequests.length : 0;

    let suspicionLevel = 'none';
    let isSuspicious = false;
    let incrementCount = 0;

    if (failureRate > 0.7 && recentRequests.length >= 5) {
      suspicionLevel = 'high';
      isSuspicious = true;
      incrementCount = 2;
      logger?.warn('⚠️ [Suspicious Activity] High failure rate detected:', { 
        userId, 
        failureRate, 
        totalRequests: recentRequests.length 
      });
    } else if (failureRate > 0.5 && recentRequests.length >= 3) {
      suspicionLevel = 'medium';
      isSuspicious = true;
      incrementCount = 1;
      logger?.warn('⚠️ [Suspicious Activity] Medium failure rate detected:', { 
        userId, 
        failureRate 
      });
    } else if (reason) {
      suspicionLevel = 'low';
      isSuspicious = true;
      incrementCount = 1;
      logger?.info('📝 [Suspicious Activity] Manual flag:', { userId, reason });
    }

    if (isSuspicious && incrementCount > 0) {
      const newCount = (user[0].suspiciousActivityCount || 0) + incrementCount;
      
      await db.update(users)
        .set({ suspiciousActivityCount: newCount })
        .where(eq(users.id, userId));

      logger?.info('📊 [Suspicious Activity] Updated count:', { 
        userId, 
        oldCount: user[0].suspiciousActivityCount, 
        newCount 
      });

      if (newCount >= 5) {
        await db.update(users)
          .set({
            isBlacklisted: true,
            blacklistedReason: `Automatic blacklist: ${newCount} suspicious activities detected. ${reason || 'High failure rate'}`,
            blacklistedAt: new Date(),
          })
          .where(eq(users.id, userId));

        logger?.warn('🚫 [Suspicious Activity] User auto-blacklisted:', { userId, newCount });

        return {
          isSuspicious: true,
          suspicionLevel: 'critical',
          message: `🚫 User blacklisted automatically due to ${newCount} suspicious activities.`
        };
      }

      return {
        isSuspicious: true,
        suspicionLevel,
        message: `⚠️ Suspicious activity detected (${suspicionLevel} level). Count: ${newCount}/5 before auto-blacklist.`
      };
    }

    return {
      isSuspicious: false,
      suspicionLevel: 'none',
      message: '✅ No suspicious activity detected.'
    };
  },
});

export const blacklistUserTool = createTool({
  id: "blacklist-user",
  description: `Blacklist a user manually (admin only). Blacklisted users cannot request OTPs.`,
  inputSchema: z.object({
    userId: z.number().describe("User's database ID to blacklist"),
    reason: z.string().describe("Reason for blacklisting"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context: { userId, reason }, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🚫 [Blacklist] Blacklisting user:', { userId, reason });

    try {
      await db.update(users)
        .set({
          isBlacklisted: true,
          blacklistedReason: reason,
          blacklistedAt: new Date(),
        })
        .where(eq(users.id, userId));

      logger?.info('✅ [Blacklist] User blacklisted successfully:', { userId });

      return {
        success: true,
        message: `✅ User blacklisted successfully. Reason: ${reason}`
      };
    } catch (error) {
      logger?.error('❌ [Blacklist] Error blacklisting user:', { error });
      return {
        success: false,
        message: `❌ Failed to blacklist user: ${error}`
      };
    }
  },
});

export const unblacklistUserTool = createTool({
  id: "unblacklist-user",
  description: `Remove a user from the blacklist (admin only).`,
  inputSchema: z.object({
    userId: z.number().describe("User's database ID to unblacklist"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async ({ context: { userId }, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('✅ [Unblacklist] Removing user from blacklist:', { userId });

    try {
      await db.update(users)
        .set({
          isBlacklisted: false,
          blacklistedReason: null,
          blacklistedAt: null,
          suspiciousActivityCount: 0,
        })
        .where(eq(users.id, userId));

      logger?.info('✅ [Unblacklist] User unblacklisted successfully:', { userId });

      return {
        success: true,
        message: `✅ User removed from blacklist successfully. Suspicious activity count reset.`
      };
    } catch (error) {
      logger?.error('❌ [Unblacklist] Error unblacklisting user:', { error });
      return {
        success: false,
        message: `❌ Failed to unblacklist user: ${error}`
      };
    }
  },
});

export const autoRefundFailedOtpTool = createTool({
  id: "auto-refund-failed-otp",
  description: `Automatically refund coins to user for a failed OTP request. 
This should be called when an OTP request fails to extract the code after reasonable wait time.`,
  inputSchema: z.object({
    otpRequestId: z.number().describe("OTP request ID that failed"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
    coinsRefunded: z.number().optional(),
  }),
  execute: async ({ context: { otpRequestId }, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('💰 [Auto Refund] Processing refund for OTP request:', { otpRequestId });

    try {
      const request = await db
        .select()
        .from(otpRequests)
        .where(eq(otpRequests.id, otpRequestId))
        .limit(1);

      if (!request || request.length === 0) {
        return {
          success: false,
          message: "OTP request not found"
        };
      }

      const otpRequest = request[0];

      if (otpRequest.refundIssued) {
        logger?.info('ℹ️ [Auto Refund] Refund already issued:', { otpRequestId });
        return {
          success: false,
          message: "Refund already issued for this request"
        };
      }

      if (otpRequest.status !== 'failed' && otpRequest.status !== 'expired') {
        logger?.info('ℹ️ [Auto Refund] Request not eligible for refund:', { 
          otpRequestId, 
          status: otpRequest.status 
        });
        return {
          success: false,
          message: `Request status is '${otpRequest.status}', not eligible for refund`
        };
      }

      const refundAmount = 1;

      await db.update(users)
        .set({ 
          coinBalance: sql`${users.coinBalance} + ${refundAmount}` 
        })
        .where(eq(users.id, otpRequest.userId));

      await db.insert(coinTransactions).values({
        userId: otpRequest.userId,
        amount: refundAmount,
        type: 'otp_refund',
        description: `Auto-refund for failed ${otpRequest.platform} OTP request #${otpRequestId}`,
        metadata: { otpRequestId, platform: otpRequest.platform },
      });

      await db.update(otpRequests)
        .set({ refundIssued: true })
        .where(eq(otpRequests.id, otpRequestId));

      logger?.info('✅ [Auto Refund] Refund issued successfully:', { 
        otpRequestId, 
        userId: otpRequest.userId, 
        refundAmount 
      });

      return {
        success: true,
        message: `✅ Automatically refunded ${refundAmount} coin for failed OTP request`,
        coinsRefunded: refundAmount
      };
    } catch (error) {
      logger?.error('❌ [Auto Refund] Error processing refund:', { error, otpRequestId });
      return {
        success: false,
        message: `❌ Failed to process refund: ${error}`
      };
    }
  },
});

export const getBlacklistedUsersTool = createTool({
  id: "get-blacklisted-users",
  description: `Get list of all blacklisted users (admin only).`,
  inputSchema: z.object({
    limit: z.number().optional().describe("Maximum number of users to return (default 20)"),
  }),
  outputSchema: z.object({
    users: z.array(z.object({
      id: z.number(),
      telegramId: z.string(),
      username: z.string().nullable(),
      firstName: z.string().nullable(),
      blacklistedReason: z.string().nullable(),
      blacklistedAt: z.string().nullable(),
      suspiciousActivityCount: z.number(),
    })),
    total: z.number(),
  }),
  execute: async ({ context: { limit = 20 }, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📋 [Blacklist] Fetching blacklisted users:', { limit });

    const blacklistedUsers = await db
      .select({
        id: users.id,
        telegramId: users.telegramId,
        username: users.username,
        firstName: users.firstName,
        blacklistedReason: users.blacklistedReason,
        blacklistedAt: users.blacklistedAt,
        suspiciousActivityCount: users.suspiciousActivityCount,
      })
      .from(users)
      .where(eq(users.isBlacklisted, true))
      .orderBy(desc(users.blacklistedAt))
      .limit(limit);

    logger?.info('✅ [Blacklist] Found blacklisted users:', { count: blacklistedUsers.length });

    return {
      users: blacklistedUsers.map((u: typeof blacklistedUsers[0]) => ({
        ...u,
        blacklistedAt: u.blacklistedAt?.toISOString() || null,
      })),
      total: blacklistedUsers.length
    };
  },
});
