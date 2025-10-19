#!/usr/bin/env bash

set -e

echo "🗄️  Running database migration..."

# Check if DATABASE_URL is set
if [[ -z "${DATABASE_URL}" ]]; then
  echo "❌ Error: DATABASE_URL environment variable is not set"
  exit 1
fi

# Run drizzle-kit push to sync schema with database
npx drizzle-kit push

echo "✅ Database migration completed successfully!"
