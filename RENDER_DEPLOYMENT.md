# 🚀 Telegram OTP Bot - Render Deployment Guide

এই guide টি follow করে আপনি আপনার Telegram OTP Bot টি Render এ deploy করতে পারবেন।

## 📋 Pre-requisites

1. **Render Account**: [render.com](https://render.com) এ একটা free account তৈরি করুন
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
git commit -m "Initial commit for Render deployment"

# Create GitHub repo and push
git remote add origin https://github.com/YOUR_USERNAME/telegram-otp-bot.git
git push -u origin main
```

---

## 🌐 Step 2: Render Deployment

### Option A: Automatic Deployment (Recommended)

1. Render Dashboard এ যান: https://dashboard.render.com
2. **"New"** → **"Blueprint"** click করুন
3. আপনার GitHub repository connect করুন
4. `render.yaml` file automatically detect হবে
5. **Environment Variables** section এ যান এবং এই secrets add করুন:

```
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
OPENAI_API_KEY=your_openai_api_key
ENCRYPTION_KEY=your_32_character_random_string
```

6. **"Apply"** button click করুন
7. Deployment শুরু হবে (5-10 মিনিট লাগতে পারে)

### Option B: Manual Deployment

#### Simple Approach (শুধু Mastra - Recommended for testing):
1. **New Web Service** create করুন:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npx mastra start`
   - **Environment**: `Node`
   - **Note**: Port এবং host automatically environment থেকে নেবে

#### Full Approach (Inngest সহ - Background jobs এর জন্য):
1. **New Web Service** create করুন:
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `bash scripts/start-production.sh`
   - **Environment**: `Node`
   - **Note**: এতে Inngest server + Mastra server দুটোই start হবে
   
2. **Environment Variables** add করুন (Step 2.A এর মতো)

3. **PostgreSQL Database** create করুন:
   - **New** → **PostgreSQL**
   - Database name: `telegram_otp_db`
   - Free tier select করুন
   - Create করার পর `DATABASE_URL` copy করুন
   - Web Service এ `DATABASE_URL` environment variable add করুন

---

## 🤖 Step 3: Telegram Webhook Setup

Deployment complete হওয়ার পর, Telegram webhook configure করতে হবে:

### Method 1: Automatic Script (Recommended)

প্রথমে Render Dashboard এ `APP_URL` environment variable set করুন (আপনার app URL দিয়ে), তারপর Shell access করে run করুন:

```bash
# First, set APP_URL in Render Dashboard Environment section
# Then run from Shell:
node scripts/setup-telegram-webhook.js
```

অথবা direct command:

```bash
APP_URL=https://your-app-name.onrender.com node scripts/setup-telegram-webhook.js
```

### Method 2: Manual API Call

Terminal বা Postman দিয়ে:

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://your-app-name.onrender.com/webhooks/telegram/action",
    "allowed_updates": ["message", "callback_query"]
  }'
```

### Verify Webhook:

```bash
curl "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getWebhookInfo"
```

---

## 🗄️ Step 4: Database Migration

Deployment complete হওয়ার পর, Render Shell access করে database schema push করুন:

### Method 1: Using Migration Script (Recommended)

```bash
# Render Dashboard → Your Service → Shell
chmod +x scripts/db-migrate.sh
./scripts/db-migrate.sh
```

### Method 2: Direct Command

```bash
npx drizzle-kit push
```

### Method 3: From Local Machine

```bash
# .env file create করুন
DATABASE_URL=<your_render_postgres_url>

# Schema push করুন
npx drizzle-kit push
```

**Important**: Migration শুধুমাত্র একবার run করতে হবে প্রথম deployment এর পর।

---

## 🔐 Environment Variables চেকলিস্ট

নিচের সব environment variables Render Dashboard এ set করুন:

| Variable | Description | Required | Example |
|----------|-------------|----------|---------|
| `TELEGRAM_BOT_TOKEN` | Telegram bot token from @BotFather | ✅ Yes | `1234567890:ABCdefGHIjklMNOpqrsTUVwxyz` |
| `OPENAI_API_KEY` | OpenAI API key for AI agent | ✅ Yes | `sk-...` |
| `ENCRYPTION_KEY` | 32+ character random string for email password encryption | ✅ Yes | `my-super-secret-key-123456789` |
| `DATABASE_URL` | PostgreSQL connection string | ✅ Yes | `postgresql://user:pass@host/db` |
| `APP_URL` | Your Render app URL (set after first deploy) | ✅ Yes | `https://your-app.onrender.com` |
| `NODE_ENV` | Node environment | ✅ Yes | `production` |
| `PORT` | Server port (auto-set by Render) | Auto | `5000` |

---

## 🧪 Testing Your Deployment

1. **Health Check**: 
   ```bash
   curl https://your-app.onrender.com/
   ```

2. **Webhook Status**:
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
   ```

3. **Test Bot**:
   - Telegram এ আপনার bot খুলুন
   - `/start` command send করুন
   - Bot respond করবে কিনা check করুন

---

## 🐛 Troubleshooting

### Bot responding না করলে:

1. **Logs check করুন**: Render Dashboard → Your Service → Logs
2. **Webhook verify করুন**: 
   ```bash
   curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
   ```
3. **Environment variables check করুন**: Dashboard → Environment
4. **Database connection verify করুন**: Logs এ database error আছে কিনা দেখুন

### Common Issues:

**Issue**: "Error: Cannot find module '/opt/render/project/src/index.js'" অথবা "error: unknown option '--host'"
- **Solution**: Start command ঠিক করুন। Use করুন:
  - Simple: `npx mastra start`
  - Full: `bash scripts/start-production.sh`
- **Reason**: 
  - TypeScript project, তাই `.js` file খুঁজে পাচ্ছে না
  - `mastra start` command `--host` বা `--port` flag support করে না
  - Port/host configuration code এর মধ্যে করা আছে (environment variable থেকে নেয়)

**Issue**: "Webhook not set" error
- **Solution**: Step 3 আবার করুন, সঠিক APP_URL দিন

**Issue**: Database connection failed
- **Solution**: DATABASE_URL সঠিক আছে কিনা check করুন, db:push run করেছেন কিনা verify করুন

**Issue**: Bot timeout হচ্ছে
- **Solution**: Render free tier sleep mode এ যায় 15 min inactivity পর। Paid plan upgrade করুন অথবা cron job দিয়ে keep-alive করুন

**Issue**: Build success কিন্তু server start হচ্ছে না
- **Solution**: Logs check করুন, সব environment variables (বিশেষত DATABASE_URL, OPENAI_API_KEY) set করা আছে কিনা verify করুন

---

## 📊 Monitoring

### View Logs:
```bash
# Render Dashboard → Your Service → Logs
# অথবা Render CLI:
render logs -s your-service-name
```

### Database Management:
```bash
# Render Dashboard → Your Database → Connect
# Use provided connection string with any PostgreSQL client
```

---

## 🔄 Updates & Redeployment

Code update করার পর:

```bash
git add .
git commit -m "Update: your changes"
git push origin main
```

Render automatically detect করবে এবং redeploy করবে।

Manual redeploy করতে: **Render Dashboard → Manual Deploy → Deploy latest commit**

---

## 💰 Cost Estimation

### Free Tier (0 TK/month):
- ✅ Web Service: 750 hours/month
- ✅ PostgreSQL: 90 days free (then $7/month)
- ⚠️ Free services sleep after 15 min inactivity

### Starter Plan ($7/month):
- ✅ Always-on web service
- ✅ PostgreSQL database included
- ✅ No sleep/cold starts
- ✅ Better performance

---

## 🎉 Success!

যদি সবকিছু ঠিকমতো কাজ করে:
- ✅ Telegram bot live এবং responding
- ✅ OTP service working
- ✅ Database connected
- ✅ Admin commands working

এখন আপনার bot সম্পূর্ণভাবে production-ready! 🚀

---

## 📞 Support

সমস্যা হলে:
1. Logs check করুন (Render Dashboard)
2. Webhook status verify করুন
3. Environment variables verify করুন
4. GitHub Issues এ report করুন

Happy Deploying! 🎊
