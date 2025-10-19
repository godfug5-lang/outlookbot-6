import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db, schema } from "../storage/db";
import { eq, sql, and, desc, gte } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { decryptPassword } from "../utils/encryption";
import { extractOTPFromEmail, isValidOTP, type Platform } from "../utils/otpExtractor";

// Request OTP tool - assigns an email and deducts coin (with anti-abuse checks)
export const requestOtpTool = createTool({
  id: "request-otp",
  description: "Request an OTP service (1 coin). Assigns an available email for receiving OTP. Includes automatic rate limiting and blacklist checks. Supports: Instagram, Facebook, Twitter, TikTok, WhatsApp, LinkedIn.",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
    platform: z.enum(["instagram", "facebook", "twitter", "tiktok", "whatsapp", "linkedin"]).describe("Platform needing OTP"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    email: z.string().optional(),
    otpRequestId: z.number().optional(),
    message: z.string(),
    remainingBalance: z.number().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [RequestOTP] Starting execution', { context });

    try {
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

      // 🛡️ ANTI-ABUSE CHECK 1: Check if user is blacklisted
      if (user.isBlacklisted) {
        logger?.warn('🚫 [RequestOTP] Blacklisted user attempted request', { userId: user.id });
        return {
          success: false,
          message: `🚫 You are blacklisted from using OTP services.\n\nReason: ${user.blacklistedReason || 'Policy violation'}\n\nContact admin if you believe this is an error.`,
          remainingBalance: user.coinBalance,
        };
      }

      // 🛡️ ANTI-ABUSE CHECK 2: Rate limiting (tier-based)
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
      const oneMinuteAgo = new Date(now.getTime() - 60 * 1000);

      // Get total OTP count to determine loyalty tier
      const totalOtpResult = await db
        .select({ count: sql<number>`count(*)` })
        .from(schema.otpRequests)
        .where(eq(schema.otpRequests.userId, user.id));
      
      const totalOtps = Number(totalOtpResult[0]?.count || 0);

      // Determine hourly limit based on loyalty tier
      let hourlyLimit = 10; // Starter (0-9 OTPs)
      let tierName = 'Starter';
      
      if (totalOtps >= 200) {
        hourlyLimit = 50; // Platinum
        tierName = 'Platinum';
      } else if (totalOtps >= 100) {
        hourlyLimit = 35; // Gold
        tierName = 'Gold';
      } else if (totalOtps >= 50) {
        hourlyLimit = 25; // Silver
        tierName = 'Silver';
      } else if (totalOtps >= 10) {
        hourlyLimit = 15; // Bronze
        tierName = 'Bronze';
      }

      const requestsLastHour = await db
        .select({ count: sql<number>`count(*)` })
        .from(schema.otpRequests)
        .where(
          and(
            eq(schema.otpRequests.userId, user.id),
            gte(schema.otpRequests.createdAt, oneHourAgo)
          )
        );

      const requestsLastMinute = await db
        .select({ count: sql<number>`count(*)` })
        .from(schema.otpRequests)
        .where(
          and(
            eq(schema.otpRequests.userId, user.id),
            gte(schema.otpRequests.createdAt, oneMinuteAgo)
          )
        );

      const hourlyCount = Number(requestsLastHour[0]?.count || 0);
      const minuteCount = Number(requestsLastMinute[0]?.count || 0);

      logger?.info('📊 [RequestOTP] Rate limit check', { 
        userId: user.id, 
        totalOtps,
        tierName,
        hourlyCount, 
        hourlyLimit, 
        minuteCount 
      });

      if (minuteCount >= 3) {
        return {
          success: false,
          message: '⏰ Too many requests! Please wait 1 minute before trying again.\n\nThis is to prevent abuse and ensure fair service for all users.',
          remainingBalance: user.coinBalance,
        };
      }

      if (hourlyCount >= hourlyLimit) {
        const nextTierMsg = tierName === 'Starter' ? '\n\n💡 Upgrade to Bronze tier (10+ OTPs) for 15 requests/hour!' :
                           tierName === 'Bronze' ? '\n\n💡 Upgrade to Silver tier (50+ OTPs) for 25 requests/hour!' :
                           tierName === 'Silver' ? '\n\n💡 Upgrade to Gold tier (100+ OTPs) for 35 requests/hour!' :
                           tierName === 'Gold' ? '\n\n💡 Upgrade to Platinum tier (200+ OTPs) for 50 requests/hour!' : '';
        
        return {
          success: false,
          message: `⏰ Hourly limit reached!\n\n${tierName} tier: ${hourlyLimit} requests/hour\nYou've used: ${hourlyCount}/${hourlyLimit}${nextTierMsg}\n\nPlease try again later.`,
          remainingBalance: user.coinBalance,
        };
      }

      // Check balance
      if (user.coinBalance < 1) {
        return {
          success: false,
          message: `Insufficient coins! You have ${user.coinBalance} coins. Need 1 coin for OTP service.\n\nYou can:\n• Refer friends (5 coins each)\n• Deposit via bKash/Nagad`,
          remainingBalance: user.coinBalance,
        };
      }

      // Get least recently used active email account (not blocked)
      const emailAccount = await db.query.emailAccounts.findFirst({
        where: and(
          eq(schema.emailAccounts.isActive, true),
          eq(schema.emailAccounts.isBlocked, false),
        ),
        orderBy: [schema.emailAccounts.lastUsedAt],
      });

      if (!emailAccount) {
        return {
          success: false,
          message: 'No email accounts available. Please contact admin.',
        };
      }

      // Deduct 1 coin
      await db.update(schema.users)
        .set({ 
          coinBalance: sql`${schema.users.coinBalance} - 1`,
        })
        .where(eq(schema.users.id, user.id));

      // Record transaction
      await db.insert(schema.coinTransactions).values({
        userId: user.id,
        amount: -1,
        type: 'otp_purchase',
        description: `OTP service for ${context.platform}`,
        metadata: { platform: context.platform },
      });

      // Create OTP request
      const [otpRequest] = await db.insert(schema.otpRequests).values({
        userId: user.id,
        emailAccountId: emailAccount.id,
        platform: context.platform,
        status: 'pending',
      }).returning();

      // Update email account usage
      await db.update(schema.emailAccounts)
        .set({ 
          lastUsedAt: new Date(),
          usageCount: sql`${schema.emailAccounts.usageCount} + 1`,
        })
        .where(eq(schema.emailAccounts.id, emailAccount.id));

      logger?.info('✅ [RequestOTP] OTP requested successfully', { 
        userId: user.id,
        otpRequestId: otpRequest.id,
        email: emailAccount.email,
      });

      return {
        success: true,
        email: emailAccount.email,
        otpRequestId: otpRequest.id,
        message: `✅ OTP Email assigned: ${emailAccount.email}\n\nUse this email for ${context.platform} signup.\nUse /inbox ${otpRequest.id} to check for OTP.\n\n💰 Remaining balance: ${user.coinBalance - 1} coins`,
        remainingBalance: user.coinBalance - 1,
      };
    } catch (error) {
      logger?.error('❌ [RequestOTP] Error', { error });
      return {
        success: false,
        message: 'Failed to request OTP. Please try again.',
      };
    }
  },
});

// Check inbox for OTP tool (simulated - in production would use Microsoft Graph API)
export const checkInboxTool = createTool({
  id: "check-inbox",
  description: "Check inbox for OTP code from a previous OTP request. Use the OTP request ID from request-otp.",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
    otpRequestId: z.number().describe("OTP request ID from previous request"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    otpCode: z.string().optional(),
    email: z.string().optional(),
    platform: z.string().optional(),
    message: z.string(),
    status: z.string().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [CheckInbox] Starting execution', { context });

    try {
      // Get user
      const user = await db.query.users.findFirst({
        where: eq(schema.users.telegramId, context.telegramId),
      });

      if (!user) {
        return {
          success: false,
          message: 'User not found.',
        };
      }

      // Get OTP request with email account info
      const otpRequest = await db.query.otpRequests.findFirst({
        where: and(
          eq(schema.otpRequests.id, context.otpRequestId),
          eq(schema.otpRequests.userId, user.id),
        ),
        with: {
          emailAccount: true,
        },
      });

      if (!otpRequest) {
        return {
          success: false,
          message: 'OTP request not found or does not belong to you.',
        };
      }

      // Check if OTP already received
      if (otpRequest.otpCode) {
        const autoTag = otpRequest.autoExtracted ? ' 🤖 (Auto-extracted)' : '';
        return {
          success: true,
          otpCode: otpRequest.otpCode,
          email: otpRequest.emailAccount.email,
          platform: otpRequest.platform,
          status: otpRequest.status,
          message: `📧 OTP Code: ${otpRequest.otpCode}${autoTag}\n\nEmail: ${otpRequest.emailAccount.email}\nPlatform: ${otpRequest.platform}`,
        };
      }

      // Try automatic OTP extraction
      const emailAccount = otpRequest.emailAccount;
      
      if (emailAccount.encryptedPassword) {
        logger?.info('📝 [CheckInbox] Attempting automatic OTP extraction', { 
          otpRequestId: otpRequest.id,
          email: emailAccount.email,
        });

        try {
          // Decrypt password
          const password = decryptPassword(emailAccount.encryptedPassword);
          const provider = (emailAccount.provider || 'outlook') as 'gmail' | 'outlook';
          
          // IMAP configuration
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
          logger?.info('✅ [CheckInbox] Connected to IMAP for auto-extraction');

          let lock = await client.getMailboxLock('INBOX');
          
          try {
            // Search for unread messages received after OTP request was created
            const requestTime = new Date(otpRequest.createdAt);
            const searchCriteria = {
              seen: false,
              since: requestTime,
            };

            const messages = await client.search(searchCriteria);
            const messageArray = Array.isArray(messages) ? messages : [];
            
            logger?.info('📝 [CheckInbox] Found unread messages', { count: messageArray.length });

            let extractedOTP: string | null = null;
            const platform = otpRequest.platform as Platform;

            // Fetch and check each message
            for await (let msg of client.fetch(messageArray, { 
              envelope: true, 
              source: true,
            })) {
              const subject = msg.envelope?.subject || '';
              const from = msg.envelope?.from?.[0]?.address || '';
              
              // Get email body text
              let bodyText = '';
              if (msg.source) {
                bodyText = msg.source.toString();
              }

              // Try to extract OTP
              const otp = extractOTPFromEmail(subject, bodyText, platform, logger);

              if (otp && isValidOTP(otp)) {
                extractedOTP = otp;
                logger?.info('✅ [CheckInbox] OTP extracted!', { otp, from, subject });
                break;
              }
            }

            lock.release();
            await client.logout();

            if (extractedOTP) {
              // Update OTP request with extracted code
              await db.update(schema.otpRequests)
                .set({
                  otpCode: extractedOTP,
                  status: 'received',
                  autoExtracted: true,
                  updatedAt: new Date(),
                })
                .where(eq(schema.otpRequests.id, otpRequest.id));

              logger?.info('✅ [CheckInbox] OTP saved to database', { 
                otpRequestId: otpRequest.id,
                otp: extractedOTP 
              });

              return {
                success: true,
                otpCode: extractedOTP,
                email: emailAccount.email,
                platform: otpRequest.platform,
                status: 'received',
                message: `✅ OTP Code: ${extractedOTP}\n\n📧 Email: ${emailAccount.email}\n🤖 Auto-extracted from inbox!`,
              };
            }
          } catch (innerError) {
            lock.release();
            await client.logout();
            throw innerError;
          }
        } catch (extractError) {
          logger?.error('❌ [CheckInbox] Auto-extraction failed', { error: extractError });
          // Continue to manual check message below
        }
      }

      // Check if OTP request has expired (15 minutes timeout)
      const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
      const requestCreatedAt = new Date(otpRequest.createdAt);
      
      if (requestCreatedAt < fifteenMinutesAgo && !otpRequest.refundIssued) {
        logger?.warn('⏰ [CheckInbox] OTP request expired, issuing refund', { 
          otpRequestId: otpRequest.id,
          createdAt: requestCreatedAt 
        });

        // Mark as expired
        await db.update(schema.otpRequests)
          .set({
            status: 'expired',
            refundIssued: true,
            updatedAt: new Date(),
          })
          .where(eq(schema.otpRequests.id, otpRequest.id));

        // Issue refund
        const refundAmount = 1;
        await db.update(schema.users)
          .set({ 
            coinBalance: sql`${schema.users.coinBalance} + ${refundAmount}` 
          })
          .where(eq(schema.users.id, user.id));

        await db.insert(schema.coinTransactions).values({
          userId: user.id,
          amount: refundAmount,
          type: 'otp_refund',
          description: `Auto-refund for expired ${otpRequest.platform} OTP request #${otpRequest.id}`,
          metadata: { otpRequestId: otpRequest.id, platform: otpRequest.platform },
        });

        logger?.info('✅ [CheckInbox] Auto-refund issued for expired OTP', { 
          otpRequestId: otpRequest.id,
          userId: user.id,
          refundAmount 
        });

        // Detect suspicious activity if user has many expired OTPs
        const recentExpired = await db
          .select({ count: sql<number>`count(*)` })
          .from(schema.otpRequests)
          .where(
            and(
              eq(schema.otpRequests.userId, user.id),
              eq(schema.otpRequests.status, 'expired'),
              gte(schema.otpRequests.createdAt, new Date(Date.now() - 60 * 60 * 1000))
            )
          );

        const expiredCount = Number(recentExpired[0]?.count || 0);
        
        if (expiredCount >= 3) {
          const newSuspicionCount = (user.suspiciousActivityCount || 0) + 1;
          
          await db.update(schema.users)
            .set({ suspiciousActivityCount: newSuspicionCount })
            .where(eq(schema.users.id, user.id));

          logger?.warn('⚠️ [CheckInbox] Suspicious activity detected', { 
            userId: user.id, 
            expiredCount,
            suspicionCount: newSuspicionCount 
          });
        }

        return {
          success: false,
          email: otpRequest.emailAccount.email,
          platform: otpRequest.platform,
          status: 'expired',
          message: `⏰ OTP request expired (15 min timeout)\n\n💰 1 coin refunded automatically\n\nEmail: ${otpRequest.emailAccount.email}\nPlatform: ${otpRequest.platform}\n\nPlease request a new OTP if needed.`,
        };
      }

      // No OTP found yet (still pending)
      return {
        success: false,
        email: otpRequest.emailAccount.email,
        platform: otpRequest.platform,
        status: 'pending',
        message: `⏳ No OTP received yet.\n\nEmail: ${otpRequest.emailAccount.email}\nPlatform: ${otpRequest.platform}\n\n🤖 Automatic checking enabled. Try again in a few moments with:\n/inbox ${context.otpRequestId}\n\n⏰ Auto-expires in 15 minutes with refund.`,
      };
    } catch (error) {
      logger?.error('❌ [CheckInbox] Error', { error });
      return {
        success: false,
        message: 'Failed to check inbox.',
      };
    }
  },
});

// Get user's OTP history
export const getOtpHistoryTool = createTool({
  id: "get-otp-history",
  description: "Get OTP request history for a user",
  inputSchema: z.object({
    telegramId: z.string().describe("Telegram user ID"),
    limit: z.number().default(10).describe("Number of recent requests to show"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    requests: z.array(z.object({
      id: z.number(),
      platform: z.string(),
      email: z.string(),
      status: z.string(),
      otpCode: z.string().optional(),
      createdAt: z.date(),
    })).optional(),
    message: z.string(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [GetOtpHistory] Starting execution', { context });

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

      const requests = await db.query.otpRequests.findMany({
        where: eq(schema.otpRequests.userId, user.id),
        with: {
          emailAccount: true,
        },
        orderBy: [desc(schema.otpRequests.createdAt)],
        limit: context.limit,
      });

      if (requests.length === 0) {
        return {
          success: true,
          requests: [],
          message: 'No OTP requests found.',
        };
      }

      const formattedRequests = requests.map(req => ({
        id: req.id,
        platform: req.platform,
        email: req.emailAccount.email,
        status: req.status,
        otpCode: req.otpCode || undefined,
        createdAt: req.createdAt,
      }));

      let message = '📜 OTP Request History:\n\n';
      formattedRequests.forEach((req, idx) => {
        message += `${idx + 1}. ID: ${req.id}\n`;
        message += `   Platform: ${req.platform}\n`;
        message += `   Email: ${req.email}\n`;
        message += `   Status: ${req.status}\n`;
        if (req.otpCode) {
          message += `   OTP: ${req.otpCode}\n`;
        }
        message += `   Date: ${req.createdAt.toLocaleString()}\n\n`;
      });

      logger?.info('✅ [GetOtpHistory] History retrieved', { 
        userId: user.id,
        count: requests.length,
      });

      return {
        success: true,
        requests: formattedRequests,
        message,
      };
    } catch (error) {
      logger?.error('❌ [GetOtpHistory] Error', { error });
      return {
        success: false,
        message: 'Failed to retrieve OTP history.',
      };
    }
  },
});
