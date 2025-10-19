# 🔧 Render Deployment - Quick Fix Guide

## ❌ Error যা আসতে পারে:
```
Error: Cannot find module '/opt/render/project/src/index.js'
অথবা
error: unknown option '--host'
```

## ✅ Solution (যা আমি ঠিক করে দিয়েছি):

### 1️⃣ Updated Files:
- ✅ `render.yaml` - Start command update করা হয়েছে
- ✅ `scripts/start-production.sh` - `npx` command add করা হয়েছে
- ✅ `RENDER_DEPLOYMENT.md` - নতুন instructions add করা হয়েছে

### 2️⃣ Render Dashboard এ যা করতে হবে:

#### **Option 1: Simple Deployment (Recommended)**
Render Dashboard → Your Service → Settings → Build & Deploy:

**Build Command:**
```bash
npm install && npm run build
```

**Start Command:**
```bash
npx mastra start
```

**Note:** Port এবং host automatic code থেকে নেবে (environment variable `PORT` থেকে)

#### **Option 2: Full Deployment (Inngest সহ)**
**Build Command:**
```bash
npm install && npm run build
```

**Start Command:**
```bash
bash scripts/start-production.sh
```

---

## 🔐 Environment Variables চেক করুন:

Render Dashboard → Environment → Add Environment Variables:

```bash
TELEGRAM_BOT_TOKEN=your_bot_token_here
OPENAI_API_KEY=sk-your_openai_key_here
ENCRYPTION_KEY=your_random_32_character_string
DATABASE_URL=postgresql://... (database থেকে auto আসবে)
APP_URL=https://your-app.onrender.com
NODE_ENV=production
```

---

## 📝 Step by Step:

### ধাপ ১: Settings Update
1. Render Dashboard খুলুন
2. Your Service → Settings
3. Build & Deploy section এ scroll করুন
4. Start Command edit করুন (উপরের Option 1 বা 2 দেখুন)
5. **Save Changes** click করুন

### ধাপ ২: Environment Variables Set
1. Environment tab এ যান
2. উপরের সব variables add করুন
3. Save করুন

### ধাপ ৩: Manual Deploy
1. Manual Deploy → Deploy latest commit
2. Logs দেখুন - build + start successful হচ্ছে কিনা

### ধাপ ৪: Database Migration
Deployment successful হওয়ার পর Shell access করে:
```bash
npx drizzle-kit push
```

### ধাপ ৫: Telegram Webhook Setup
```bash
APP_URL=https://your-app.onrender.com node scripts/setup-telegram-webhook.js
```

---

## ✅ Success Check:

```bash
# Health check
curl https://your-app.onrender.com/

# Webhook verify
curl "https://api.telegram.org/bot<YOUR_TOKEN>/getWebhookInfo"
```

---

## 🎯 কেন এই errors হয়েছিল?

### Error 1: "Cannot find module '/opt/render/project/src/index.js'"
- আপনার project **TypeScript** এ লেখা (`.ts` files)
- Node.js direct `.js` file খুঁজছিল
- `mastra` CLI automatically TypeScript compile করে run করে

### Error 2: "error: unknown option '--host'"
- `mastra start` command এ `--host` বা `--port` flag নেই
- Port এবং host configuration করতে হয় **code এর ভিতরে**
- `src/mastra/index.ts` এ এখন `process.env.PORT` থেকে port নেয়
- Render automatic `PORT` environment variable set করে দেয়

---

## 💡 Quick Tips:

1. **Free tier limitation**: 15 min inactive থাকলে sleep হয়ে যায়
2. **Paid plan** ($7/month) এ upgrade করলে 24/7 চলবে
3. Logs regularly check করুন: Dashboard → Logs
4. DATABASE_URL সবসময় set করা থাকতে হবে

---

## 🆘 Still Having Issues?

1. Logs screenshot নিয়ে share করুন
2. Build command এবং Start command double-check করুন
3. সব Environment Variables set আছে কিনা verify করুন
4. `RENDER_DEPLOYMENT.md` full guide দেখুন

---

Made with ❤️ | Updated: 2025
