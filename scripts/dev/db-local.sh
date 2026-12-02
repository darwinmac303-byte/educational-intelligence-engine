#!/usr/bin/env bash
# Isolated LOCAL database lifecycle for development and tests.
#
#   bash scripts/dev/db-local.sh status   # is the local stack up, and where
#   bash scripts/dev/db-local.sh start    # start the minimal local stack (Docker)
#   bash scripts/dev/db-local.sh reset    # re-create the local DB: migrations + supabase/seed/*.sql
#   bash scripts/dev/db-local.sh fresh    # start + reset + pgTAP + regenerate types
#   bash scripts/dev/db-local.sh stop     # stop the stack without keeping a backup
#
# Safety: every action runs against the local stack only. The script refuses
# to run if SUPABASE_DB_URL / DATABASE_URL point anywhere but localhost, or if
# the local API is not on 127.0.0.1. It never links, pushes or uses
# --linked / --db-url (those need the owner's approval, CLAUDE.md §6).
# Seed data is synthetic and non-production (supabase/seed/).
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

SERVICES_OFF="studio,imgproxy,vector,logflare,realtime,storage-api,edge-runtime,supavisor,postgres-meta"

die() { echo "db-local: $*" >&2; exit 1; }

for var in SUPABASE_DB_URL DATABASE_URL; do
  val="${!var:-}"
  if [[ -n "$val" && ! "$val" =~ ^postgres(ql)?://[^@/]*@(127\.0\.0\.1|localhost)(:[0-9]+)?/ ]]; then
    die "$var points to a non-local database; unset it. This script only touches the local stack."
  fi
done

local_api() { { npx --no-install supabase status -o env 2>/dev/null || true; } | sed -n 's/^API_URL="\(.*\)"$/\1/p'; }

require_local() {
  local api
  api="$(local_api)"
  [[ -n "$api" ]] || die "the local stack is not running; run: bash scripts/dev/db-local.sh start"
  [[ "$api" == http://127.0.0.1:* ]] || die "API_URL is $api, not 127.0.0.1; refusing."
}

cmd="${1:-status}"
case "$cmd" in
  status)
    api="$(local_api)"
    if [[ -n "$api" ]]; then echo "local Supabase is running at $api"; else echo "local Supabase is not running"; exit 3; fi
    ;;
  start)
    command -v docker >/dev/null || die "Docker is required for the local stack."
    npx --no-install supabase start -x "$SERVICES_OFF"
    ;;
  reset)
    require_local
    npx --no-install supabase db reset --local
    ;;
  fresh)
    command -v docker >/dev/null || die "Docker is required for the local stack."
    [[ -n "$(local_api)" ]] || npx --no-install supabase start -x "$SERVICES_OFF"
    require_local
    npx --no-install supabase db reset --local
    npx --no-install supabase test db
    npm run --silent db:types
    git diff --quiet -- src/lib/database.types.ts || echo "db-local: src/lib/database.types.ts changed; commit it with the migration."
    if [[ ! -f .env.local ]]; then
      npx --no-install supabase status -o env | awk -F= '
        /^API_URL=/  { gsub(/"/, "", $2); print "NEXT_PUBLIC_SUPABASE_URL=" $2 }
        /^ANON_KEY=/ { v = substr($0, 10); gsub(/"/, "", v); print "NEXT_PUBLIC_SUPABASE_ANON_KEY=" v }' > .env.local
      echo "db-local: wrote .env.local for the local stack"
    fi
    ;;
  stop)
    npx --no-install supabase stop --no-backup
    ;;
  *) die "unknown command '$cmd' (status|start|reset|fresh|stop)";;
esac
