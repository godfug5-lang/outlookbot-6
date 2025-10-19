import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { db, schema } from "../storage/db";
import { eq, and, gte } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { decryptPassword } from "../utils/encryption";
import { extractOTPFromEmail, isValidOTP, type Platform } from "../utils/otpExtractor";

/**
 * Automatically check email inbox and extract OTP code
 * This tool connects to IMAP, reads recent unread messages, and extracts OTP
 */
export const autoExtractOtpTool = createTool({
  id: "auto-extract-otp",
  description: "Automatically check email inbox and extract OTP code for a pending OTP request. Uses IMAP to read emails and regex patterns to extract codes.",
  inputSchema: z.object({
    otpRequestId: z.number().describe("OTP request ID to check"),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    otpCode: z.string().optional(),
    message: z.string(),
    autoExtracted: z.boolean().optional(),
  }),
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [AutoExtractOTP] Starting execution', { context });

    try {
      // Get OTP request with email account
      const otpRequest = await db.query.otpRequests.findFirst({
        where: eq(schema.otpRequests.id, context.otpRequestId),
        with: {
          emailAccount: true,
          user: true,
        },
      });

      if (!otpRequest) {
        return {
          success: false,
          message: 'OTP request not found.',
        };
      }

      // If already has OTP, return it
      if (otpRequest.otpCode) {
        return {
          success: true,
          otpCode: otpRequest.otpCode,
          message: `📧 OTP already received: ${otpRequest.otpCode}`,
          autoExtracted: otpRequest.autoExtracted,
        };
      }

      const emailAccount = otpRequest.emailAccount;
      
      if (!emailAccount.encryptedPassword) {
        return {
          success: false,
          message: 'Email account not configured with password.',
        };
      }

      // Decrypt password
      const password = decryptPassword(emailAccount.encryptedPassword);
      const provider = (emailAccount.provider || 'outlook') as 'gmail' | 'outlook';
      
      // IMAP configuration
      const imapConfig = provider === 'gmail' 
        ? { host: 'imap.gmail.com', port: 993 }
        : { host: 'outlook.office365.com', port: 993 };

      logger?.info('📝 [AutoExtractOTP] Connecting to IMAP', { 
        email: emailAccount.email,
        provider 
      });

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
      logger?.info('✅ [AutoExtractOTP] Connected to IMAP');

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
        
        logger?.info('📝 [AutoExtractOTP] Found unread messages', { 
          count: messageArray.length 
        });

        if (messageArray.length === 0) {
          lock.release();
          await client.logout();
          return {
            success: false,
            message: '⏳ No new messages found. OTP not received yet.',
          };
        }

        let extractedOTP: string | null = null;
        const platform = otpRequest.platform as Platform;

        // Fetch and check each message
        for await (let msg of client.fetch(messageArray, { 
          envelope: true, 
          bodyStructure: true,
          source: true,
        })) {
          const subject = msg.envelope?.subject || '';
          const from = msg.envelope?.from?.[0]?.address || '';
          
          // Get email body text
          let bodyText = '';
          if (msg.source) {
            bodyText = msg.source.toString();
          }

          logger?.info('📧 [AutoExtractOTP] Checking message', { 
            from, 
            subject,
            bodyLength: bodyText.length
          });

          // Try to extract OTP
          const otp = extractOTPFromEmail(subject, bodyText, platform, logger);

          if (otp && isValidOTP(otp)) {
            extractedOTP = otp;
            logger?.info('✅ [AutoExtractOTP] OTP extracted!', { 
              otp,
              from,
              subject 
            });
            break; // Found it, stop searching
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

          logger?.info('✅ [AutoExtractOTP] OTP saved to database', { 
            otpRequestId: otpRequest.id,
            otp: extractedOTP 
          });

          return {
            success: true,
            otpCode: extractedOTP,
            message: `✅ OTP Code: ${extractedOTP}\n\n📧 Email: ${emailAccount.email}\n🤖 Auto-extracted from inbox!`,
            autoExtracted: true,
          };
        } else {
          return {
            success: false,
            message: `📭 No OTP code found in ${messageArray.length} message(s).\n\nThe OTP might arrive soon. Try again in a few moments.`,
          };
        }
      } catch (error) {
        lock.release();
        await client.logout();
        throw error;
      }
    } catch (error) {
      logger?.error('❌ [AutoExtractOTP] Error', { error });
      return {
        success: false,
        message: 'Failed to check inbox for OTP. Connection error.',
      };
    }
  },
});
