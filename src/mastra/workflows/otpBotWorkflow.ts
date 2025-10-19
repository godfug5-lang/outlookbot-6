import { createStep, createWorkflow } from "../inngest";
import { z } from "zod";
import { otpBotAgent } from "../agents/otpBotAgent";

// Step 1: Use agent to process message
const useAgentStep = createStep({
  id: "use-agent",
  description: "Process user message with OTP bot agent",
  inputSchema: z.object({
    message: z.string().describe("User's message from Telegram"),
    threadId: z.string().describe("Thread ID for conversation context"),
    chatId: z.number().describe("Telegram chat ID"),
  }),
  outputSchema: z.object({
    response: z.string().describe("Agent's response"),
    chatId: z.number().describe("Telegram chat ID to pass to next step"),
  }),
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [UseAgent] Starting execution', { inputData });

    const { text } = await otpBotAgent.generate([
      { role: "user", content: inputData.message }
    ], {
      resourceId: "bot",
      threadId: inputData.threadId,
      maxSteps: 5,
    });

    logger?.info('✅ [UseAgent] Agent responded', { responseLength: text.length });

    return { response: text, chatId: inputData.chatId };
  },
});

// Helper function to generate inline keyboard based on response context
function generateInlineKeyboard(response: string): any {
  const responseLower = response.toLowerCase();
  
  // Welcome/Registration message → Main menu
  if (responseLower.includes('welcome') || responseLower.includes('স্বাগতম') || 
      (responseLower.includes('registered') && responseLower.includes('coin'))) {
    return {
      inline_keyboard: [
        [
          { text: "📱 Request OTP", callback_data: "otp_menu" },
          { text: "💰 Balance", callback_data: "balance" }
        ],
        [
          { text: "📊 My History", callback_data: "my otp history" },
          { text: "💳 Deposit", callback_data: "deposit" }
        ],
        [
          { text: "❓ Help", callback_data: "help" }
        ]
      ]
    };
  }
  
  // OTP request or platform selection → Platform buttons
  if ((responseLower.includes('otp') || responseLower.includes('platform')) && 
      (responseLower.includes('which') || responseLower.includes('choose') || responseLower.includes('select'))) {
    return {
      inline_keyboard: [
        [
          { text: "📷 Instagram", callback_data: "otp for instagram" },
          { text: "📘 Facebook", callback_data: "otp for facebook" }
        ],
        [
          { text: "🐦 Twitter/X", callback_data: "otp for twitter" },
          { text: "🎵 TikTok", callback_data: "otp for tiktok" }
        ],
        [
          { text: "💬 WhatsApp", callback_data: "otp for whatsapp" },
          { text: "💼 LinkedIn", callback_data: "otp for linkedin" }
        ],
        [
          { text: "◀️ Back to Menu", callback_data: "help" }
        ]
      ]
    };
  }
  
  // OTP assigned → Check inbox and request more
  if (responseLower.includes('assigned email') || responseLower.includes('check your inbox') || 
      (responseLower.includes('request id') && responseLower.includes('#'))) {
    // Extract request ID if present
    const requestIdMatch = response.match(/#(\d+)/);
    const requestId = requestIdMatch ? requestIdMatch[1] : '';
    
    return {
      inline_keyboard: [
        [
          { text: "✅ Check Inbox", callback_data: requestId ? `check inbox ${requestId}` : "check inbox" },
        ],
        [
          { text: "📱 Request Another OTP", callback_data: "otp_menu" },
          { text: "💰 Balance", callback_data: "balance" }
        ]
      ]
    };
  }
  
  // Balance/Stats message → Quick actions
  if (responseLower.includes('balance') || responseLower.includes('coin') || responseLower.includes('referral')) {
    return {
      inline_keyboard: [
        [
          { text: "📱 Request OTP", callback_data: "otp_menu" },
          { text: "💳 Deposit Coins", callback_data: "deposit" }
        ],
        [
          { text: "📊 My History", callback_data: "my otp history" },
          { text: "◀️ Main Menu", callback_data: "help" }
        ]
      ]
    };
  }
  
  // Deposit info → Payment methods
  if (responseLower.includes('deposit') && (responseLower.includes('bkash') || responseLower.includes('nagad'))) {
    return {
      inline_keyboard: [
        [
          { text: "📱 My Deposits", callback_data: "my deposits" },
          { text: "💰 Balance", callback_data: "balance" }
        ],
        [
          { text: "◀️ Main Menu", callback_data: "help" }
        ]
      ]
    };
  }
  
  // Help/Commands message → Main menu
  if (responseLower.includes('help') || responseLower.includes('command') || responseLower.includes('সাহায্য')) {
    return {
      inline_keyboard: [
        [
          { text: "📱 Request OTP", callback_data: "otp_menu" },
          { text: "💰 Balance", callback_data: "balance" }
        ],
        [
          { text: "📊 My History", callback_data: "my otp history" },
          { text: "💳 Deposit", callback_data: "deposit" }
        ]
      ]
    };
  }
  
  // Admin messages → Admin quick actions
  if (responseLower.includes('admin') || responseLower.includes('pending deposit')) {
    return {
      inline_keyboard: [
        [
          { text: "📋 Pending Deposits", callback_data: "pending deposits" },
          { text: "📊 Analytics", callback_data: "analytics" }
        ],
        [
          { text: "👥 Blacklisted Users", callback_data: "blacklisted users" },
          { text: "📧 Email Stats", callback_data: "email stats" }
        ]
      ]
    };
  }
  
  // Default: No keyboard
  return null;
}

// Step 2: Send reply to Telegram with inline keyboards
const sendReplyStep = createStep({
  id: "send-reply",
  description: "Send agent response to Telegram with intelligent inline keyboards",
  inputSchema: z.object({
    response: z.string().describe("Response to send"),
    chatId: z.number().describe("Telegram chat ID"),
  }),
  outputSchema: z.object({
    sent: z.boolean().describe("Whether message was sent successfully"),
  }),
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [SendReply] Starting execution', { inputData });

    try {
      // Use Telegram Bot API to send message
      const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
      
      if (!TELEGRAM_BOT_TOKEN) {
        logger?.error('❌ [SendReply] TELEGRAM_BOT_TOKEN not configured');
        return { sent: false };
      }

      // Generate intelligent inline keyboard based on response content
      const keyboard = generateInlineKeyboard(inputData.response);
      
      const messagePayload: any = {
        chat_id: inputData.chatId,
        text: inputData.response,
        parse_mode: 'HTML',
      };
      
      // Add keyboard if generated
      if (keyboard) {
        messagePayload.reply_markup = keyboard;
        logger?.info('🎹 [SendReply] Added inline keyboard', { keyboardType: 'auto-generated' });
      }

      const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messagePayload),
      });

      if (!response.ok) {
        const errorData = await response.json();
        logger?.error('❌ [SendReply] Telegram API error', { error: errorData });
        return { sent: false };
      }

      logger?.info('✅ [SendReply] Message sent successfully');
      return { sent: true };
    } catch (error) {
      logger?.error('❌ [SendReply] Error sending message', { error });
      return { sent: false };
    }
  },
});

// Create workflow
export const otpBotWorkflow = createWorkflow({
  id: "otp-bot-workflow",
  description: "Telegram OTP bot workflow",
  inputSchema: z.object({
    message: z.string(),
    threadId: z.string(),
    chatId: z.number(),
  }),
  outputSchema: z.object({
    sent: z.boolean(),
  }),
})
  .then(useAgentStep)
  .then(sendReplyStep)
  .commit();
