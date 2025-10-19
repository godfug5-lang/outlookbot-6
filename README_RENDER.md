# 🤖 Telegram OTP Service Bot

AI-powered Telegram bot for OTP service with coin-based payment system.

## 🚀 Quick Deploy to Render

### 1️⃣ One-Click Deploy

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com)

1. Click "Deploy to Render" button
2. Connect your GitHub repository
3. Set environment variables:
   - `TELEGRAM_BOT_TOKEN` - from @BotFather
   - `OPENAI_API_KEY` - from OpenAI
   - `ENCRYPTION_KEY` - random 32+ char string
4. Deploy!

### 2️⃣ Setup Telegram Webhook

After deployment, run:

```bash
APP_URL=https://your-app.onrender.com node scripts/setup-telegram-webhook.js
```

### 3️⃣ Test Your Bot

Open Telegram and send `/start` to your bot!

---

## 📚 Full Documentation

- **[Complete Deployment Guide](./RENDER_DEPLOYMENT.md)** - Step by step বাংলা guide
- **[Admin Guide](./ADMIN_GUIDE.md)** - Admin commands এবং management
- **[Mastra Docs](./docs-mastra.md)** - Framework documentation

---

## ✨ Features

- 💰 **Coin-based OTP Service** (1 coin = 1 OTP)
- 📱 **Multi-Platform Support**: Instagram, Facebook, Twitter, TikTok, WhatsApp, LinkedIn
- 💳 **Payment Integration**: bKash/Nagad deposit
- 🎁 **Referral System**: 5 coins per referral
- 👨‍💼 **Admin Panel**: Manage users, deposits, emails
- 📊 **Analytics Dashboard**
- 🛡️ **Anti-Abuse System**
- 🎉 **Promotional Features**: Daily bonus, weekend offers

---

## 🔐 Environment Variables

```bash
TELEGRAM_BOT_TOKEN=<from_@BotFather>
OPENAI_API_KEY=<from_OpenAI>
ENCRYPTION_KEY=<random_32_chars>
DATABASE_URL=<auto_from_render>
APP_URL=<your_render_url>
NODE_ENV=production
```

See `.env.example` for complete list.

---

## 🛠️ Local Development

```bash
# Install dependencies
npm install

# Setup environment
cp .env.example .env
# Edit .env with your values

# Run database migration
npm run db:push

# Start development server
npm run dev
```

---

## 📦 Tech Stack

- **Framework**: [Mastra](https://mastra.ai) - AI agent framework
- **Runtime**: Node.js 20+
- **Database**: PostgreSQL
- **AI**: OpenAI GPT-4o
- **Background Jobs**: Inngest
- **Deployment**: Render

---

## 📞 Support

- 📖 Read [Deployment Guide](./RENDER_DEPLOYMENT.md)
- 🐛 Found a bug? Open an issue
- 💬 Need help? Check logs in Render Dashboard

---

Made with ❤️ using Mastra
