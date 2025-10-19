# OTP Service Telegram Bot - Admin Guide v2.0

এই bot Instagram, Facebook, Twitter, TikTok, WhatsApp, LinkedIn এর জন্য OTP service প্রদান করে। Users coin দিয়ে OTP service কিনতে পারবে।

## 🚀 Features

### User Features:
- **Welcome Bonus**: নতুন user পায় 2 coins
- **Referral System**: 1 referral = 5 coins (referrer কে)
- **OTP Service**: 1 coin = 1 OTP (6 platforms supported)
- **Automatic OTP Extraction**: 🤖 IMAP-based auto OTP detection
- **Deposit System**: 10 TK = 100 coins (bKash/Nagad)
- **Bulk OTP Service**: Multiple OTPs in one request (admin-controlled)
- **Promotional Features**:
  - Daily login bonus (1 coin/day)
  - Weekend special offer (50% bonus on deposits, Friday-Sunday)
  - Loyalty tiers with discounts (Bronze/Silver/Gold/Platinum)

### Admin Features:
- ✅ Deposit request approval/rejection
- ✅ User balance management (add/remove coins)
- ✅ Email account management with auto-credentials
- ✅ **NEW**: Bulk OTP service control (/on bulk otp service, /off bulk otp service)
- ✅ **NEW**: Analytics dashboard (revenue, user stats, platform usage)
- ✅ **NEW**: Anti-abuse system (rate limiting, blacklist, auto-refund)
- ✅ **NEW**: Email health monitoring (usage tracking, blocked detection)

## 📋 Setup Steps

### 1. First Time Admin Setup

Bot deploy হওয়ার পর, আপনাকে manually database এ admin user add করতে হবে:

```sql
-- Replace YOUR_TELEGRAM_ID with your actual Telegram user ID
UPDATE users 
SET is_admin = true 
WHERE telegram_id = 'YOUR_TELEGRAM_ID';
```

**How to get your Telegram ID:**
1. Bot এ /start command দিন
2. Database check করুন users table এ
3. আপনার username/name দিয়ে খুঁজুন
4. সেই row এর telegram_id নোট করুন

### 2. Configure Payment Methods

Admin হিসেবে bot এ message করুন:

```
set payment bkash 01700000000
```

Or for Nagad:

```
set payment nagad 01800000000
```

### 3. Add Email Accounts for OTP

**With Password (Auto OTP Extraction Enabled):**
```
add email your-email@outlook.com yourpassword Some optional notes
```

**Without Password (Manual OTP Only):**
```
add email another@gmail.com
```

**Important Notes:**
- Gmail এবং Outlook/Hotmail support করে
- Password দিলে automatic OTP extraction কাজ করবে (IMAP)
- Bot automatically least-used email assign করবে
- Email passwords encrypted হয়ে database এ store হয়

## 🎮 Admin Commands

### Deposit Management

**View Pending Deposits:**
```
pending deposits
```

**Approve Deposit:**
```
approve deposit 123
```
(123 = deposit request ID)

**Reject Deposit:**
```
reject deposit 123 Invalid transaction ID
```

### Coin Management

**Add Coins to User:**
```
add coins 123456789 100 Promotional bonus
```
(123456789 = user's Telegram ID)

**Remove Coins:**
```
remove coins 123456789 50 Penalty for abuse
```

### Email Management

**Add New Email (with password for auto-OTP):**
```
add email newemail@outlook.com mypassword123 Notes here
```

**Add Email (without password, manual OTP only):**
```
add email email@gmail.com
```

**View Email Status:**
```
list emails
```

### Bulk OTP Service Control

**Enable Bulk Service:**
```
/on bulk otp service
```

**Disable Bulk Service:**
```
/off bulk otp service
```

**Check Bulk Service Status:**
```
bulk service status
```

### Analytics Dashboard

**View Analytics:**
```
analytics
analytics today
analytics week
analytics month
analytics all
```

Shows:
- Total revenue
- Active users
- Popular platforms
- Success rate
- User retention

**Top Users:**
```
top users
top users by coins
top users by referrals
```

### Anti-Abuse & Security

**Check Rate Limits:**
```
check rate limit <user_id>
```

**Blacklist User:**
```
blacklist user <user_id> Reason for blacklist
```

**Unblacklist User:**
```
unblacklist user <user_id>
```

**View Blacklisted Users:**
```
blacklisted users
show blacklist
```

**Check Suspicious Activity:**
```
check suspicious <user_id>
```

**Manual Refund (if needed):**
```
refund otp <otp_request_id>
```

### Manual OTP (Fallback)

যদি automatic OTP extraction fail করে, manually set করুন:

```
set otp 456 123456
```
(456 = OTP request ID, 123456 = OTP code)

## 👥 User Commands (For Reference)

Users এই commands ব্যবহার করবে:

### Basic Commands:
- `/start` বা `/start REF123` - Start bot (with optional referral code)
- `balance` - Check balance and referral code
- `help` - Get help

### OTP Service:
- `otp for instagram` - Request OTP for Instagram
- `otp for facebook` - Request OTP for Facebook
- `otp for twitter` - Request OTP for Twitter
- `otp for tiktok` - Request OTP for TikTok
- `otp for whatsapp` - Request OTP for WhatsApp
- `otp for linkedin` - Request OTP for LinkedIn
- `inbox 123` - Check inbox for OTP (123 = request ID)
- `my otps` - View OTP history

### Bulk OTP (if enabled):
- `bulk otp 5 instagram` - Request 5 OTPs for Instagram
- `bulk otp 10 facebook` - Request 10 OTPs for Facebook

### Deposits:
- `deposit` - View payment information
- `deposit 100 bkash 01700000000 ABC123XYZ` - Submit deposit request
- `my deposits` - View deposit history

### Promotional:
- `daily bonus` or `claim bonus` - Claim daily login bonus
- `weekend offer` - Check weekend special offer
- `loyalty status` or `my tier` - Check loyalty tier

## 💡 Business Rules

### Pricing:
- 1 OTP = 1 coin
- Bulk OTP = coins × quantity
- 10 TK = 100 coins (150 coins on weekends!)
- Minimum deposit: 10 TK

### Bonuses:
- Welcome bonus: 2 coins
- Referral bonus: 5 coins (to referrer)
- Daily login bonus: 1 coin (every 24 hours)
- Weekend bonus: 50% extra on deposits (Friday-Sunday)

### Loyalty Tiers (based on total OTP requests):
- **Starter** (0-9 OTPs): No discount
- **Bronze** (10-49 OTPs): 5% discount on bulk orders
- **Silver** (50-99 OTPs): 10% discount on bulk orders
- **Gold** (100-199 OTPs): 15% discount on bulk orders
- **Platinum** (200+ OTPs): 20% discount on bulk orders

### Deposits:
- Users submit deposit with transaction details
- Admin manually verifies and approves
- Coins automatically credited on approval
- Weekend deposits get 50% bonus!

### Anti-Abuse Protection:
- **Rate Limits**:
  - 3 requests per minute (all users)
  - 10 requests per hour (regular users, <100 coins)
  - 50 requests per hour (power users, 100+ coins)
- **Auto-Refund**: OTPs expire after 15 minutes with automatic coin refund
- **Blacklist**: Admins can blacklist abusive users
- **Suspicious Activity Tracking**: System flags users with unusual patterns

## 🔧 Troubleshooting

### User Says "OTP Not Received"

1. Check if email has password configured (for auto-extraction):
   ```
   list emails
   ```
2. If auto-extraction enabled, wait 1-2 minutes and ask user to check again:
   ```
   /inbox <request_id>
   ```
3. If still not working, manually check email and set OTP:
   ```
   set otp <request_id> <otp_code>
   ```
4. Check if OTP expired (15 min timeout):
   - If expired, user will be auto-refunded
   - Ask user to request new OTP

### Email Account Blocked

System automatically tracks:
- Usage count per email
- Last used time
- Blocked status

If email getting blocked frequently:
1. Add more email accounts
2. Consider using different email provider
3. Space out OTP requests

### Deposit Not Working

1. Check payment settings configured:
   ```
   set payment bkash <number>
   ```
2. User should use correct format:
   ```
   deposit <amount> <method> <sender_number> <transaction_id>
   ```
3. Check pending deposits:
   ```
   pending deposits
   ```

### User Balance Wrong

1. Check transaction history in database
2. Admin command to adjust:
   ```
   add coins <telegram_id> <amount> Balance adjustment
   ```

### Rate Limit Issues

1. Check user's rate limit status:
   ```
   check rate limit <user_id>
   ```
2. Limits reset automatically (3/min, 10-50/hour)
3. Power users (100+ coins) get higher limits

### Suspicious Activity Detected

System automatically:
- Tracks users with multiple expired OTPs
- Monitors unusual request patterns
- Increments suspicion count

Admin can:
1. Check activity:
   ```
   check suspicious <user_id>
   ```
2. Blacklist if confirmed abuse:
   ```
   blacklist user <user_id> Reason
   ```

## 📊 Database Tables

Admin হিসেবে আপনি এই tables access করতে পারবেন:

- `users` - All users এবং their balances, blacklist status
- `coin_transactions` - All coin movements (purchase, refund, bonus, etc.)
- `deposit_requests` - Deposit requests (pending/approved/rejected)
- `otp_requests` - OTP requests এবং their status (pending/received/expired)
- `email_accounts` - Email accounts for OTP with usage stats
- `payment_settings` - bKash/Nagad settings
- `bulk_otp_requests` - Bulk OTP orders tracking
- `system_settings` - System-wide settings (bulk service enabled, etc.)

## 🚨 Important Notes

1. **Security**: 
   - Admin credentials secure রাখুন
   - Email passwords encrypted store হয়
   - User data privacy maintain করুন

2. **Deposits**: 
   - সব deposit manually verify করুন before approval
   - Weekend deposits automatically get 50% bonus

3. **OTP Service**: 
   - Auto-extraction শুধু password-configured emails এ কাজ করে
   - 15 minute timeout এর পর auto-refund হয়
   - Expired OTPs track suspicious activity

4. **Anti-Abuse**:
   - Rate limits automatically enforce হয়
   - 3+ expired OTPs/hour = suspicious activity flag
   - Blacklisted users cannot request OTPs

5. **Bulk Service**:
   - Admin-controlled feature (on/off)
   - Minimum 2 OTPs, maximum 100 OTPs per request
   - Users pay upfront (non-refundable for bulk)

6. **Support**: 
   - Users কে সাহায্য করার সময় professional থাকুন
   - Inline keyboards use করে better UX provide করুন

## 📈 Performance Metrics

Monitor করুন:
- Daily active users (analytics dashboard)
- Popular platforms (Instagram/Facebook usually highest)
- Success rate (received OTPs / total requests)
- Revenue trends (daily/weekly/monthly)
- Email account health (usage per email)

## 🔐 Security Best Practices

1. **Email Security**:
   - Use app-specific passwords (not main password)
   - Rotate email accounts periodically
   - Monitor for blocked accounts

2. **User Privacy**:
   - Never share user data
   - Keep transaction details confidential
   - Respect blacklist decisions

3. **Financial Security**:
   - Verify all deposits manually
   - Keep payment method details updated
   - Track all coin transactions

## 📞 Support

Bot এ কোন problem হলে:
1. Logs check করুন (workflow logs)
2. Database verify করুন (relevant tables)
3. User এর exact telegram_id এবং request IDs note করুন
4. Check anti-abuse logs for rate limit/blacklist issues

---

**Version:** 2.0.0  
**Last Updated:** October 2025  
**Major Updates:**
- ✅ 6 platform support (Instagram, Facebook, Twitter, TikTok, WhatsApp, LinkedIn)
- ✅ Automatic OTP extraction with IMAP
- ✅ Bulk OTP service with admin controls
- ✅ Analytics dashboard
- ✅ Anti-abuse system with rate limiting
- ✅ Auto-refund for expired OTPs
- ✅ Promotional features (daily bonus, weekend offers, loyalty tiers)
- ✅ Telegram inline keyboards for better UX
