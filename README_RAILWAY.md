# 🤖 Telegram OTP Service Bot

AI-powered Telegram bot for OTP service with coin-based payment system.

## 🚂 Quick Deploy to Railway

### 1️⃣ One-Click Setup

1. **Railway Account তৈরি করুন**: [railway.app](https://railway.app)
2. **"New Project"** → **"Deploy from GitHub repo"**
3. আপনার repository select করুন
4. PostgreSQL database add করুন: **"+ New"** → **"Database"** → **"PostgreSQL"**

### 2️⃣ Environment Variables

Railway Dashboard → Variables:

```bash
TELEGRAM_BOT_TOKEN=<from_@BotFather>
OPENAI_API_KEY=<from_OpenAI>
ENCRYPTION_KEY=<random_32+_chars>
DATABASE_URL=${{Postgres.DATABASE_URL}}
NODE_ENV=production
PORT=5000
APP_URL=<your_railway_url>
```

### 3️⃣ Database Migration

Railway Shell থেকে:
```bash
./scripts/db-migrate.sh
```

### 4️⃣ Telegram Webhook Setup

```bash
APP_URL=https://yourapp.up.railway.app node scripts/setup-telegram-webhook.js
```

### 5️⃣ Test Your Bot

Telegram এ `/start` command send করুন! 🎉

---

## 📚 Documentation

- **[Complete Railway Guide](./RAILWAY_DEPLOYMENT.md)** - বিস্তারিত deployment guide (বাংলা)
- **[Admin Guide](./ADMIN_GUIDE.md)** - Admin commands এবং management
- **[Mastra Docs](./docs-mastra.md)** - Framework documentation

---

## ✨ Features

- 💰 **Coin-based OTP Service** (1 coin = 1 OTP)
- 📱 **Multi-Platform**: Instagram, Facebook, Twitter, TikTok, WhatsApp, LinkedIn
- 💳 **Payment**: bKash/Nagad deposit system
- 🎁 **Referral System**: 5 coins per referral
- 👨‍💼 **Admin Panel**: Manage users, deposits, emails
- 📊 **Analytics Dashboard**
- 🛡️ **Anti-Abuse System**
- 🎉 **Promotions**: Daily bonus, weekend offers, loyalty rewards

---

## 💻 Local Development

```bash
# Install dependencies
npm install

# Setup environment
cp .env.example .env
# Edit .env with your values

# Run database migration
npx drizzle-kit push

# Start development server
npm run dev
```

---

## 📦 Tech Stack

- **Framework**: [Mastra](https://mastra.ai) - AI agent framework
- **Runtime**: Node.js 20+
- **Database**: PostgreSQL (Railway)
- **AI**: OpenAI GPT-4o
- **Background Jobs**: Inngest
- **Deployment**: Railway.app

---

## 💰 Estimated Cost

Railway Starter Plan: **~$4-7/month**
- 💵 FREE $5 credit every month
- ⚡ No sleep/cold starts
- 🗄️ PostgreSQL included
- 📊 Pay only for usage

---

## 🐛 Troubleshooting

### Bot not responding?
1. Check logs: Railway Dashboard → Service → View Logs
2. Verify webhook: `curl https://api.telegram.org/bot<TOKEN>/getWebhookInfo`
3. Check APP_URL environment variable
4. Verify all environment variables are set

### Database issues?
1. Ensure DATABASE_URL is set: `${{Postgres.DATABASE_URL}}`
2. Run migration: `./scripts/db-migrate.sh`
3. Check PostgreSQL service is running

### Build/Deploy failed?
1. Check build logs in Railway Dashboard
2. Verify Node version (20+ required)
3. Ensure all dependencies in package.json

---

## 📞 Support

- 📖 Read [Railway Deployment Guide](./RAILWAY_DEPLOYMENT.md)
- 🐛 Found a bug? Check logs first
- 💬 Need help? See troubleshooting section

---

## 🎯 Quick Start Checklist

- [ ] Railway project created
- [ ] PostgreSQL database added
- [ ] Environment variables set
- [ ] App deployed successfully
- [ ] Database migration completed
- [ ] Telegram webhook configured
- [ ] Bot tested with `/start` command

---

Made with ❤️ using Mastra | Deployed on Railway 🚂
