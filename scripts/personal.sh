#!/bin/sh
set -eu
umask 077

# Keep local data and credentials outside the checkout and the web environment.
export BOARDWALKER_DIR="$HOME/.boardwalker"
mkdir -p "$BOARDWALKER_DIR/images"
secret() {
  file="$BOARDWALKER_DIR/$1"
  if [ ! -s "$file" ]; then
    openssl rand -hex 32 > "$file"
  fi
  cat "$file"
}
export PERSONAL_DB_PASSWORD="$(secret postgres)"
export CURSOR_SECRET="$(secret cursor)"
export DATABASE_URL="postgresql://postgres:$PERSONAL_DB_PASSWORD@127.0.0.1:55438/boardwalker"
export DIRECT_URL="$DATABASE_URL"
export BOARDWALKER_MODE=personal APP_ENV=local NEXT_TELEMETRY_DISABLED=1
export ENABLE_TEST_AUTH_BYPASS=false TEST_USER_ID='' USE_MEMORY_STORAGE=false
export NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000
export NEXT_PUBLIC_SUPABASE_URL='' NEXT_PUBLIC_SUPABASE_ANON_KEY=''
export SUPABASE_URL='' SUPABASE_SERVICE_ROLE_KEY='' UPSTASH_REDIS_REST_URL='' UPSTASH_REDIS_REST_TOKEN=''
export CRON_SECRET='' API_KEY_PEPPER='' SHARE_TOKEN_PEPPER=''
docker compose -f compose.personal.yaml up -d --wait
prisma migrate deploy
if [ ! -f .next/BUILD_ID ] || [ "${1:-}" = "--build" ]; then
  prisma generate
  next build
fi
exec next start --hostname 127.0.0.1 --port 3000
