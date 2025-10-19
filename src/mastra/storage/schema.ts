import { pgTable, serial, text, integer, timestamp, boolean, jsonb, varchar, unique } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// Users table - stores all Telegram users
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  telegramId: text('telegram_id').notNull().unique(),
  username: text('username'),
  firstName: text('first_name'),
  lastName: text('last_name'),
  coinBalance: integer('coin_balance').default(2).notNull(), // New users get 2 coins
  referralCode: text('referral_code').unique().notNull(),
  referredBy: text('referred_by'), // referral code of who referred them
  isAdmin: boolean('is_admin').default(false).notNull(),
  // Anti-abuse and blacklist fields
  isBlacklisted: boolean('is_blacklisted').default(false).notNull(),
  blacklistedReason: text('blacklisted_reason'),
  blacklistedAt: timestamp('blacklisted_at'),
  suspiciousActivityCount: integer('suspicious_activity_count').default(0).notNull(),
  lastRequestAt: timestamp('last_request_at'), // for rate limiting
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Coin transactions history
export const coinTransactions = pgTable('coin_transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  amount: integer('amount').notNull(), // positive for credit, negative for debit
  type: text('type').notNull(), // 'welcome_bonus', 'referral', 'otp_purchase', 'deposit', 'admin_add', 'admin_remove'
  description: text('description'),
  metadata: jsonb('metadata'), // store additional data like deposit_id, referral_id, etc.
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Deposit requests (bKash/Nagad)
export const depositRequests = pgTable('deposit_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  amount: integer('amount').notNull(), // in BDT
  coins: integer('coins').notNull(), // coins to be credited (amount * 10)
  paymentMethod: text('payment_method').notNull(), // 'bkash' or 'nagad'
  senderNumber: text('sender_number').notNull(), // phone number that sent the money
  transactionId: text('transaction_id').notNull(), // bKash/Nagad transaction ID
  status: text('status').default('pending').notNull(), // 'pending', 'approved', 'rejected'
  approvedBy: integer('approved_by').references(() => users.id),
  rejectionReason: text('rejection_reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Outlook/Hotmail email accounts for OTP
export const emailAccounts = pgTable('email_accounts', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  isActive: boolean('is_active').default(true).notNull(),
  lastUsedAt: timestamp('last_used_at'),
  usageCount: integer('usage_count').default(0).notNull(),
  notes: text('notes'), // admin notes
  // OAuth credentials (Microsoft Graph API) - optional
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  tokenExpiresAt: timestamp('token_expires_at'),
  isOAuthConnected: boolean('is_oauth_connected').default(false).notNull(),
  // IMAP credentials - for Gmail/Outlook App Password
  provider: text('provider').default('outlook'), // 'gmail' or 'outlook'
  encryptedPassword: text('encrypted_password'), // encrypted app password/password
  // Email health monitoring
  isBlocked: boolean('is_blocked').default(false).notNull(), // true if email is suspended/blocked
  blockedReason: text('blocked_reason'), // reason why email is blocked
  failedConnectionAttempts: integer('failed_connection_attempts').default(0).notNull(), // track failed IMAP connections
  lastHealthCheck: timestamp('last_health_check'), // last time email health was checked
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// OTP requests
export const otpRequests = pgTable('otp_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  emailAccountId: integer('email_account_id').references(() => emailAccounts.id).notNull(),
  platform: text('platform').notNull(), // 'instagram', 'facebook', 'twitter', 'tiktok', 'whatsapp', 'linkedin'
  otpCode: text('otp_code'),
  status: text('status').default('pending').notNull(), // 'pending', 'received', 'expired', 'failed'
  autoExtracted: boolean('auto_extracted').default(false).notNull(), // true if OTP was auto-extracted
  refundIssued: boolean('refund_issued').default(false).notNull(), // true if coins were refunded for failed OTP
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Payment settings (bKash/Nagad numbers)
export const paymentSettings = pgTable('payment_settings', {
  id: serial('id').primaryKey(),
  method: text('method').notNull(), // 'bkash' or 'nagad'
  accountNumber: text('account_number').notNull(),
  accountName: text('account_name'),
  instructions: text('instructions'), // instructions for users
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => ({
  uniqueMethod: unique().on(table.method),
}));

// System settings
export const systemSettings = pgTable('system_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(), // 'bulk_otp_enabled', 'daily_login_bonus_enabled', etc.
  value: text('value').notNull(), // JSON string for complex values
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Bulk OTP requests
export const bulkOtpRequests = pgTable('bulk_otp_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).notNull(),
  platform: text('platform').notNull(), // 'instagram', 'facebook', etc.
  quantity: integer('quantity').notNull(), // number of OTPs requested
  coinsCharged: integer('coins_charged').notNull(), // total coins charged
  status: text('status').default('processing').notNull(), // 'processing', 'completed', 'partial', 'failed'
  completedCount: integer('completed_count').default(0).notNull(), // how many OTPs completed
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  coinTransactions: many(coinTransactions),
  depositRequests: many(depositRequests),
  otpRequests: many(otpRequests),
  bulkOtpRequests: many(bulkOtpRequests),
}));

export const coinTransactionsRelations = relations(coinTransactions, ({ one }) => ({
  user: one(users, {
    fields: [coinTransactions.userId],
    references: [users.id],
  }),
}));

export const depositRequestsRelations = relations(depositRequests, ({ one }) => ({
  user: one(users, {
    fields: [depositRequests.userId],
    references: [users.id],
  }),
  approver: one(users, {
    fields: [depositRequests.approvedBy],
    references: [users.id],
  }),
}));

export const otpRequestsRelations = relations(otpRequests, ({ one }) => ({
  user: one(users, {
    fields: [otpRequests.userId],
    references: [users.id],
  }),
  emailAccount: one(emailAccounts, {
    fields: [otpRequests.emailAccountId],
    references: [emailAccounts.id],
  }),
}));

export const emailAccountsRelations = relations(emailAccounts, ({ many }) => ({
  otpRequests: many(otpRequests),
}));

export const bulkOtpRequestsRelations = relations(bulkOtpRequests, ({ one }) => ({
  user: one(users, {
    fields: [bulkOtpRequests.userId],
    references: [users.id],
  }),
}));
