#!/usr/bin/env bash

set -e

echo "🚀 Starting production services..."

# Setup Inngest config
INNGEST_CONFIG=".config/inngest/inngest.yaml"

if [[ ! -f "${INNGEST_CONFIG}" ]]; then
    mkdir -p "$(dirname "${INNGEST_CONFIG}")"
    if [[ -n "${DATABASE_URL}" ]]; then
        printf 'postgres-uri: "%s"\n' "${DATABASE_URL}" > "${INNGEST_CONFIG}"
    else
        printf 'sqlite-dir: "/tmp/inngest"\n' > "${INNGEST_CONFIG}"
    fi
fi

# Set trap BEFORE starting background processes
trap "kill $INNGEST_PID 2>/dev/null || true; exit" EXIT INT TERM

# Start Inngest server in background
echo "📦 Starting Inngest server..."
npx inngest-cli dev --host 0.0.0.0 --port ${INNGEST_PORT:-3000} --config "${INNGEST_CONFIG}" &
INNGEST_PID=$!

# Wait for Inngest to be ready
sleep 5

# Start Mastra server (production mode)
echo "🤖 Starting Mastra server..."
NODE_ENV=production npx mastra start
