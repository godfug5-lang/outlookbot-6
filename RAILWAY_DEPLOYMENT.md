# 🚂 Telegram OTP Bot - Railway.app Deployment Guide

এই guide টি follow করে আপনি আপনার Telegram OTP Bot টি Railway.app এ deploy করতে পারবেন।

## 📋 Pre-requisites

1. **Railway Account**: [railway.app](https://railway.app) এ একটা account তৈরি করুন (GitHub দিয়ে sign up করা সবচেয়ে সহজ)
2. **GitHub Repository**: আপনার code একটা GitHub repository তে push করুন
3. **Telegram Bot Token**: @BotFather থেকে bot token নিন
4. **OpenAI API Key**: OpenAI থেকে API key নিন

---

## 🔧 Step 1: GitHub Repository Setup

```bash
# Initialize git if not already done
git init

# Add all files
git add .

# Commit
git commit -m "Initial commit for Railway deployment"

# Create GitHub repo and push
git remote add origin https://github.com/YOUR_USERNAME/telegram-otp-bot.git
git push -u origin main
```

---

## 🚀 Step 2: Railway Deployment

### Method 1: Deploy from GitHub (Recommended)

1. Railway Dashboard এ যান: https://railway.app/dashboard
2. **"New Project"** click করুন
3. **"Deploy from GitHub repo"** select করুন
4. আপনার repository select করুন
5. Railway automatically detect করবে `railway.json` configuration

### Method 2: Railway CLI

```bash
# Install Railway CLI
npm i -g @railway/cli

# Login
railway login

# Link to project
railway link

# Deploy
railway up
```

---

## 🗄️ Step 3: PostgreSQL Database Setup

1. **Railway Dashboard** এ আপনার project এ যান
2. **"+ New"** → **"Database"** → **"PostgreSQL"** click করুন
3. Database automatically provision হবে
4. **`DATABASE_URL`** environment variable automatically set হবে

---

## 🔐 Step 4: Environment Variables Setup

Railway Dashboard এ আপনার service select করে **"Variables"** tab এ যান:

### Required Variables:

```bash
# Telegram Configuration
TELEGRAM_BOT_TOKEN=your_telegram_bot_token_from_botfather

# OpenAI Configuration  
OPENAI_API_KEY=your_openai_api_key

# Security
ENCRYPTION_KEY=your_random_32_character_or_longer_string

# Application Configuration
NODE_ENV=production
PORT=5000
INNGEST_PORT=3000

# Database (Auto-set by Railway PostgreSQL service)
DATABASE_URL=${{Postgres.DATABASE_URL}}

# App URL (Set after first deployment)
APP_URL=https://your-app.up.railway.app
```

### Variable Setup করার পদ্ধতি:

1. **Variables** tab এ click করুন
2. **"+ New Variable"** click করুন
3. প্রতিটা variable name এবং value add করুন
4. **PostgreSQL DATABASE_URL** এর জন্য: `${{Postgres.DATABASE_URL}}` লিখুন (Railway automatically link করবে)

---

## 🌐 Step 5: Get Your App URL

Deployment complete হওয়ার পর:

1. **Deployments** tab এ যান
2. Latest deployment click করুন
3. **"View Logs"** এর পাশে আপনার app URL দেখতে পাবেন (যেমন: `https://telegram-otp-bot.up.railway.app`)
4. এই URL copy করুন
5. **Variables** tab এ গিয়ে `APP_URL` variable update করুন

---

## 🤖 Step 6: Telegram Webhook Setup

App URL পাওয়ার পর, Telegram webhook configure করতে হবে:

### Method 1: Railway Shell থেকে (Recommended)

1. Railway Dashboard → Your Service → **Shell** tab
2. নিচের command run করুন:

```bash
APP_URL=https://your-app.up.railway.app node scripts/setup-telegram-webhook.js
```

### Method 2: Local Terminal থেকে

```bash
# Environment variables set করুন
export TELEGRAM_BOT_TOKEN=your_token
export APP_URL=https://your-app.up.railway.app

# Webhook setup script run করুন
node scripts/setup-telegram-webhook.js
```

### Method 3: Manual cURL

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://your-app.up.railway.app/webhooks/telegram/action",
    "allowed_updates": ["message", "callback_query"]
  }'
```

### Webhook Verify করুন:

```bash
curl "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getWebhookInfo"
```

---

## 🗄️ Step 7: Database Migration

Database schema push করতে হবে:

### Method 1: Railway Shell থেকে

```bash
# Railway Dashboard → Your Service → Shell
./scripts/db-migrate.sh
```

### Method 2: Local থেকে (Railway CLI)

```bash
# Railway CLI install করুন
npm i -g @railway/cli

# Login এবং link করুন
railway login
railway link

# Database URL পান
railway run npx drizzle-kit push
```

---

## 🔍 Environment Variables চেকলিস্ট

Railway Dashboard → Variables এ নিচের সব variables set করুন:

| Variable | Description | Required | Example |
|----------|-------------|----------|---------|
| `TELEGRAM_BOT_TOKEN` | Telegram bot token from @BotFather | ✅ Yes | `1234567890:ABCdefGHI...` |
| `OPENAI_API_KEY` | OpenAI API key for AI agent | ✅ Yes | `sk-...` |
| `ENCRYPTION_KEY` | 32+ character random string | ✅ Yes | `my-super-secret-key-123...` |
| `DATABASE_URL` | PostgreSQL connection (auto-set) | ✅ Yes | `${{Postgres.DATABASE_URL}}` |
| `APP_URL` | Your Railway app URL | ✅ Yes | `https://yourapp.up.railway.app` |
| `NODE_ENV` | Node environment | ✅ Yes | `production` |
| `PORT` | Server port | Auto | `5000` |
| `INNGEST_PORT` | Inngest server port | Auto | `3000` |

---

## 🧪 Testing Your Deployment

### 1. Health Check:
```bash
curl https://your-app.up.railway.app/
```

**Expected Response:**
```json
{
  "status": "ok",
  "service": "telegram-otp-bot",
  "timestamp": "2024-10-17T12:00:00.000Z"
}
```

### 2. Webhook Status:
```bash
curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
```

### 3. Test Bot:
- Telegram এ আপনার bot খুলুন
- `/start` command send করুন
- Bot respond করবে কিনা check করুন

---

## 📊 Monitoring & Logs

### View Logs:
1. Railway Dashboard → Your Service
2. **"Deployments"** tab → Latest deployment
3. **"View Logs"** click করুন

### Database Access:
1. Railway Dashboard → PostgreSQL service
2. **"Data"** tab → Browse data
3. অথবা **"Connect"** tab → Connection details

### Metrics:
1. Railway Dashboard → Your Service
2. **"Metrics"** tab → CPU, Memory, Network usage

---

## 🐛 Troubleshooting

### Issue 1: Bot responding না করছে

**Solution:**
1. Logs check করুন: Dashboard → Service → View Logs
2. Webhook verify করুন: `curl https://api.telegram.org/bot<TOKEN>/getWebhookInfo`
3. APP_URL সঠিক আছে কিনা check করুন
4. Environment variables verify করুন

### Issue 2: Database connection failed

**Solution:**
1. `DATABASE_URL` variable check করুন: `${{Postgres.DATABASE_URL}}` আছে কিনা
2. Database migration run করেছেন কিনা verify করুন
3. PostgreSQL service running আছে কিনা check করুন

### Issue 3: Build/Deploy failed

**Solution:**
1. Build logs check করুন
2. `package.json` এ সব dependencies আছে কিনা verify করুন
3. Node version check করুন (20+ required)

### Issue 4: Webhook setup error

**Solution:**
1. APP_URL environment variable set করেছেন কিনা check করুন
2. TELEGRAM_BOT_TOKEN সঠিক আছে কিনা verify করুন
3. URL শেষে `/` নেই কিনা নিশ্চিত করুন

---

## 🔄 Updates & Redeployment

Code update করার পর:

```bash
git add .
git commit -m "Update: your changes"
git push origin main
```

Railway **automatically detect করবে এবং redeploy করবে**।

Manual redeploy করতে:
- Dashboard → Service → **"Deploy"** button → **"Redeploy"**

---

## 💰 Railway Pricing

### Starter Plan (FREE $5 credit/month):
- ✅ $5 credit every month
- ✅ Pay only for what you use
- ✅ No sleep/cold starts
- ✅ PostgreSQL included
- ⚡ ~$0.10-$0.50/day typical usage

### Developer Plan ($5/month):
- ✅ $5 included credit + $5 subscription
- ✅ Better performance
- ✅ Priority support
- ✅ Team collaboration

### Estimated Cost for This Bot:
- 🌐 Web Service: ~$3-5/month
- 🗄️ PostgreSQL: ~$1-2/month
- **Total: ~$4-7/month** (Starter plan এ free $5 credit দিয়ে চলবে)

---

## 🎯 Deployment Checklist

Complete deployment এর জন্য এই steps follow করুন:

- [ ] GitHub repository তে code push করেছি
- [ ] Railway project create করেছি
- [ ] PostgreSQL database add করেছি
- [ ] সব environment variables set করেছি
- [ ] App deploy হয়েছে এবং running
- [ ] APP_URL variable update করেছি
- [ ] Database migration run করেছি (`./scripts/db-migrate.sh`)
- [ ] Telegram webhook setup করেছি
- [ ] Health check endpoint test করেছি (`/`)
- [ ] Telegram bot এ `/start` command test করেছি
- [ ] Bot সঠিকভাবে respond করছে

---

## 🎉 Success!

যদি সবকিছু ঠিকমতো কাজ করে:
- ✅ Telegram bot live এবং responding
- ✅ OTP service working (Instagram, Facebook, etc.)
- ✅ Payment system active (bKash/Nagad deposits)
- ✅ Admin commands working
- ✅ Database connected এবং persistent
- ✅ Analytics tracking users

এখন আপনার bot সম্পূর্ণভাবে production-ready! 🚀

---

## 📞 Support & Resources

### Railway Resources:
- 📖 [Railway Docs](https://docs.railway.app)
- 💬 [Railway Discord](https://discord.gg/railway)
- 🐛 [Railway Status](https://status.railway.app)

### Bot Issues:
1. Logs check করুন (Railway Dashboard)
2. Environment variables verify করুন
3. Telegram webhook status check করুন
4. Database connection test করুন

---

## 🔗 Quick Links

- Railway Dashboard: https://railway.app/dashboard
- Telegram Bot API: https://core.telegram.org/bots/api
- OpenAI API: https://platform.openai.com
- Drizzle ORM: https://orm.drizzle.team

Happy Deploying! 🎊
