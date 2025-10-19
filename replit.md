# OTP Service Telegram Bot

## Overview

This is a Telegram bot service that provides OTP (One-Time Password) receiving capabilities for multiple social media platforms (Instagram, Facebook, Twitter, TikTok, WhatsApp, LinkedIn). The system uses a coin-based payment model where users purchase OTP services using coins, which can be obtained through deposits (bKash/Nagad) or referrals.

The application is built using the Mastra framework, which provides AI agent capabilities, workflow orchestration, and integrations with external services. The bot features automatic OTP extraction using IMAP email monitoring, admin management tools, anti-abuse systems, and promotional features to encourage user engagement.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Core Framework
- **Mastra Framework**: Agent-based workflow system that orchestrates bot interactions
  - Provides AI agent capabilities for natural language processing
  - Workflow engine for multi-step processes (message handling → agent processing → response)
  - Built-in logging with Pino for production environments
  - Integration with Inngest for background job processing

### Agent Architecture
- **OTP Bot Agent**: Main conversational agent powered by GPT-4o-mini (OpenAI)
  - Processes user commands in natural language (supports English and Bengali)
  - Has access to 25+ specialized tools for different operations
  - Maintains conversation memory using PostgreSQL storage
  - Handles admin commands, user requests, and automated workflows

### Data Storage
- **PostgreSQL Database**: Primary data store using Drizzle ORM
  - User management (balance, referrals, admin status, blacklist)
  - Transaction history (coin credits/debits)
  - OTP requests and history
  - Deposit requests and payment tracking
  - Email account pool management
  - Bulk OTP service tracking
  - System settings and analytics

### Email Integration
- **IMAP-based OTP Extraction**: Automated email monitoring system
  - Uses `imapflow` library to connect to Gmail/Outlook accounts
  - Platform-specific regex patterns for OTP extraction
  - Encrypted password storage using AES-256-CBC
  - Email health monitoring and blocked account detection
  - Automatic assignment of available email accounts to OTP requests

### Bot Integration
- **Telegram Bot API**: Webhook-based message handling
  - Receives messages via HTTP webhooks at `/webhooks/telegram/action`
  - Inline keyboard UI for user interactions
  - Dynamic button generation based on conversation context
  - Supports both text commands and callback queries

### Tool Architecture
The system uses a tool-based architecture where each business capability is a separate tool:

1. **User Management Tools**: Registration, balance checking, admin verification
2. **OTP Management Tools**: Request OTP, check inbox, view history
3. **Deposit Management Tools**: Create deposit requests, payment info, history
4. **Admin Management Tools**: Manage coins, approve deposits, add email accounts, configure settings
5. **Email Account Tools**: Add/test IMAP accounts, check messages
6. **Email Health Tools**: Monitor account health, detect blocks, view statistics
7. **Bulk OTP Tools**: Bulk service requests and status tracking
8. **Analytics Tools**: Dashboard, revenue tracking, top users
9. **Anti-Abuse Tools**: Rate limiting, suspicious activity detection, blacklist management
10. **Promotional Tools**: Daily bonus, weekend offers, loyalty tiers

### Workflow Design Pattern
- **Single Workflow Pattern**: All Telegram messages flow through `otpBotWorkflow`
  - Step 1: Agent processes message using natural language understanding
  - Step 2: Send response back to Telegram with appropriate inline keyboard
  - Keeps conversation context using thread IDs
  - Error handling with retry logic in production

### Security Features
- **Encryption**: Email passwords encrypted with AES-256-CBC using environment-based key
- **Anti-Abuse System**: 
  - Rate limiting (10 OTP/hour for regular users, 50 for power users)
  - Blacklist management with automatic detection
  - Suspicious activity tracking
  - Request throttling (3 requests/minute)
- **Admin Authorization**: Separate admin flag in database, verified before privileged operations

### Promotional System
- **Welcome Bonus**: 2 coins for new users
- **Referral System**: 5 coins per successful referral
- **Daily Bonus**: 1 coin/day for active users
- **Weekend Offers**: 50% bonus on deposits (Friday-Sunday)
- **Loyalty Tiers**: Bronze/Silver/Gold/Platinum with escalating benefits

## External Dependencies

### AI/ML Services
- **OpenAI GPT-4o-mini**: Powers the conversational agent for natural language understanding and command processing

### Payment Integration
- **bKash/Nagad**: Manual payment verification system
  - Users send payment and submit transaction details
  - Admin manually approves/rejects deposit requests
  - No direct API integration (manual reconciliation)

### Email Services
- **Gmail IMAP** (imap.gmail.com:993): For receiving OTPs
- **Outlook IMAP** (outlook.office365.com:993): Alternative email provider
- Requires app passwords for authentication

### Database
- **PostgreSQL**: Production database for all persistent data
  - Connection via `DATABASE_URL` environment variable
  - Drizzle ORM for type-safe database operations
  - Migration system using `drizzle-kit`

### Background Jobs
- **Inngest**: Event-driven background job processing
  - Workflow execution engine
  - Real-time development mode with SSE
  - Production configuration for reliability (3 retry attempts)

### Telegram Platform
- **Telegram Bot API**: Message sending and webhook handling
  - Requires `TELEGRAM_BOT_TOKEN` environment variable
  - Webhook endpoint for receiving updates
  - Inline keyboard support for interactive UI

### Development Tools
- **Mastra Dev Server**: Local development environment with hot reload
- **TypeScript**: Type safety across the application
- **Prettier**: Code formatting