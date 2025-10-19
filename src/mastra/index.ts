import { Mastra } from "@mastra/core";
import { MastraError } from "@mastra/core/error";
import { PinoLogger } from "@mastra/loggers";
import { LogLevel, MastraLogger } from "@mastra/core/logger";
import pino from "pino";
import { MCPServer } from "@mastra/mcp";
import { NonRetriableError } from "inngest";
import { z } from "zod";

import { sharedPostgresStorage } from "./storage";
import { inngest, inngestServe } from "./inngest";
import { otpBotWorkflow } from "./workflows/otpBotWorkflow";
import { otpBotAgent } from "./agents/otpBotAgent";
import { registerTelegramTrigger, type TriggerInfoTelegramOnNewMessage } from "../triggers/telegramTriggers";

class ProductionPinoLogger extends MastraLogger {
  protected logger: pino.Logger;

  constructor(
    options: {
      name?: string;
      level?: LogLevel;
    } = {},
  ) {
    super(options);

    this.logger = pino({
      name: options.name || "app",
      level: options.level || LogLevel.INFO,
      base: {},
      formatters: {
        level: (label: string, _number: number) => ({
          level: label,
        }),
      },
      timestamp: () => `,"time":"${new Date(Date.now()).toISOString()}"`,
    });
  }

  debug(message: string, args: Record<string, any> = {}): void {
    this.logger.debug(args, message);
  }

  info(message: string, args: Record<string, any> = {}): void {
    this.logger.info(args, message);
  }

  warn(message: string, args: Record<string, any> = {}): void {
    this.logger.warn(args, message);
  }

  error(message: string, args: Record<string, any> = {}): void {
    this.logger.error(args, message);
  }
}

export const mastra = new Mastra({
  storage: sharedPostgresStorage,
  // Register your workflows here
  workflows: { otpBotWorkflow },
  // Register your agents here
  agents: { otpBotAgent },
  mcpServers: {
    allTools: new MCPServer({
      name: "allTools",
      version: "1.0.0",
      tools: {},
    }),
  },
  bundler: {
    // A few dependencies are not properly picked up by
    // the bundler if they are not added directly to the
    // entrypoint.
    externals: [
      "@slack/web-api",
      "inngest",
      "inngest/hono",
      "hono",
      "hono/streaming",
    ],
    // sourcemaps are good for debugging.
    sourcemap: true,
  },
  server: {
    host: "0.0.0.0",
    port: parseInt(process.env.PORT || "5000", 10),
    middleware: [
      async (c, next) => {
        const mastra = c.get("mastra");
        const logger = mastra?.getLogger();
        logger?.debug("[Request]", { method: c.req.method, url: c.req.url });
        try {
          await next();
        } catch (error) {
          logger?.error("[Response]", {
            method: c.req.method,
            url: c.req.url,
            error,
          });
          if (error instanceof MastraError) {
            if (error.id === "AGENT_MEMORY_MISSING_RESOURCE_ID") {
              // This is typically a non-retirable error. It means that the request was not
              // setup correctly to pass in the necessary parameters.
              throw new NonRetriableError(error.message, { cause: error });
            }
          } else if (error instanceof z.ZodError) {
            // Validation errors are never retriable.
            throw new NonRetriableError(error.message, { cause: error });
          }

          throw error;
        }
      },
    ],
    apiRoutes: [
      // Health check endpoint for deployment platforms
      {
        path: "/",
        method: "GET",
        createHandler: async () => (c) => {
          return c.json({ 
            status: "ok", 
            service: "telegram-otp-bot",
            timestamp: new Date().toISOString() 
          });
        },
      },
      // This API route is used to register the Mastra workflow (inngest function) on the inngest server
      {
        path: "/api/inngest",
        method: "ALL",
        createHandler: async ({ mastra }) => inngestServe({ mastra, inngest }),
        // The inngestServe function integrates Mastra workflows with Inngest by:
        // 1. Creating Inngest functions for each workflow with unique IDs (workflow.${workflowId})
        // 2. Setting up event handlers that:
        //    - Generate unique run IDs for each workflow execution
        //    - Create an InngestExecutionEngine to manage step execution
        //    - Handle workflow state persistence and real-time updates
        // 3. Establishing a publish-subscribe system for real-time monitoring
        //    through the workflow:${workflowId}:${runId} channel
      },
      // Telegram trigger
      ...registerTelegramTrigger({
        triggerType: "telegram/message",
        handler: async (mastra: Mastra, triggerInfo: TriggerInfoTelegramOnNewMessage) => {
          const logger = mastra.getLogger();
          logger?.info("📝 [Telegram Trigger] Received message", { triggerInfo });

          const payload = triggerInfo.payload;
          
          // Handle both regular messages and callback queries (inline keyboard button clicks)
          let chatId, userId, username, firstName, lastName, userMessage, referralCode = null;
          
          if (payload.callback_query) {
            // User clicked an inline keyboard button
            const callbackQuery = payload.callback_query;
            chatId = callbackQuery.message.chat.id;
            userId = callbackQuery.from.id;
            username = callbackQuery.from.username;
            firstName = callbackQuery.from.first_name;
            lastName = callbackQuery.from.last_name;
            userMessage = callbackQuery.data; // button's callback_data becomes the message
            
            logger?.info("🎹 [Telegram Trigger] Callback query received", { 
              callbackData: userMessage,
              chatId 
            });
            
            // Answer the callback query to remove loading state
            if (process.env.TELEGRAM_BOT_TOKEN) {
              fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ callback_query_id: callbackQuery.id })
              }).catch((err: any) => logger?.error("Error answering callback:", err));
            }
          } else if (payload.message) {
            // Regular text message
            const message = payload.message;
            
            if (!message || !message.text || !message.chat || !message.from) {
              logger?.warn("⚠️ [Telegram Trigger] Invalid message format", { payload });
              return;
            }
            
            chatId = message.chat.id;
            userId = message.from.id;
            username = message.from.username;
            firstName = message.from.first_name;
            lastName = message.from.last_name;
            userMessage = message.text;
            
            // Check if message starts with /start and has a referral code
            if (userMessage.startsWith('/start ')) {
              const parts = userMessage.split(' ');
              if (parts.length > 1) {
                referralCode = parts[1];
                userMessage = `/start with referral code: ${referralCode}`;
              }
            }
          } else {
            logger?.warn("⚠️ [Telegram Trigger] Unknown payload type", { payload });
            return;
          }

          // Create thread ID based on chat
          const threadId = `telegram/${chatId}`;

          // Build full message with user context for agent
          const fullMessage = JSON.stringify({
            text: userMessage,
            telegramId: userId.toString(),
            username: username,
            firstName: firstName,
            lastName: lastName,
            referralCode: referralCode,
          });

          logger?.info("📝 [Telegram Trigger] Starting workflow", { 
            chatId: chatId,
            threadId,
            messageType: payload.callback_query ? 'callback_query' : 'message',
          });

          const run = await mastra.getWorkflow("otpBotWorkflow").createRunAsync();
          await run.start({
            inputData: {
              message: fullMessage,
              threadId: threadId,
              chatId: chatId,
            }
          });
        },
      }),
    ],
  },
  logger:
    process.env.NODE_ENV === "production"
      ? new ProductionPinoLogger({
          name: "Mastra",
          level: "info",
        })
      : new PinoLogger({
          name: "Mastra",
          level: "info",
        }),
});

/*  Sanity check 1: Throw an error if there are more than 1 workflows.  */
// !!!!!! Do not remove this check. !!!!!!
if (Object.keys(mastra.getWorkflows()).length > 1) {
  throw new Error(
    "More than 1 workflows found. Currently, more than 1 workflows are not supported in the UI, since doing so will cause app state to be inconsistent.",
  );
}

/*  Sanity check 2: Throw an error if there are more than 1 agents.  */
// !!!!!! Do not remove this check. !!!!!!
if (Object.keys(mastra.getAgents()).length > 1) {
  throw new Error(
    "More than 1 agents found. Currently, more than 1 agents are not supported in the UI, since doing so will cause app state to be inconsistent.",
  );
}
