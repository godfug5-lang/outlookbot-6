#!/usr/bin/env node

/**
 * Setup Telegram webhook for production deployment
 * Run this script after deployment: node scripts/setup-telegram-webhook.js
 */

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const APP_URL = process.env.APP_URL; // e.g., https://your-app.onrender.com

if (!TELEGRAM_BOT_TOKEN) {
  console.error('❌ Error: TELEGRAM_BOT_TOKEN environment variable is required');
  process.exit(1);
}

if (!APP_URL) {
  console.error('❌ Error: APP_URL environment variable is required');
  console.log('Example: APP_URL=https://your-app.onrender.com');
  process.exit(1);
}

const webhookUrl = `${APP_URL}/webhooks/telegram/action`;

async function setupWebhook() {
  try {
    console.log('🔧 Setting up Telegram webhook...');
    console.log(`📍 Webhook URL: ${webhookUrl}`);
    
    // Set webhook
    const setResponse = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: webhookUrl,
          allowed_updates: ['message', 'callback_query'],
        }),
      }
    );

    const setResult = await setResponse.json();
    
    if (setResult.ok) {
      console.log('✅ Webhook set successfully!');
    } else {
      console.error('❌ Failed to set webhook:', setResult);
      process.exit(1);
    }

    // Get webhook info to verify
    const infoResponse = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getWebhookInfo`
    );
    
    const info = await infoResponse.json();
    
    if (info.ok) {
      console.log('\n📊 Webhook Info:');
      console.log(`   URL: ${info.result.url}`);
      console.log(`   Has Custom Certificate: ${info.result.has_custom_certificate}`);
      console.log(`   Pending Update Count: ${info.result.pending_update_count}`);
      
      if (info.result.last_error_message) {
        console.log(`   ⚠️  Last Error: ${info.result.last_error_message}`);
        console.log(`   Last Error Date: ${new Date(info.result.last_error_date * 1000).toISOString()}`);
      }
    }

    console.log('\n✅ Telegram webhook is now active!');
    console.log('🤖 Your bot is ready to receive messages.');
    
  } catch (error) {
    console.error('❌ Error setting up webhook:', error.message);
    process.exit(1);
  }
}

setupWebhook();
