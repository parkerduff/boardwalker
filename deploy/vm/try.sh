#!/bin/bash
# try.sh <app image@digest>   Run a version on a temporary copy of the library.
# Exits 0 if it works, 3 if it works but changes the database, 1 if it fails.
. "$(dirname "$0")/lib.sh"
umask 077
image=${1:?Give the app image and digest}
pinned "$image"
live_home=$BW_HOME live_bin=$bin
trial=$live_home/.trial
live() { (BW_HOME=$live_home bin=$live_bin; compose "$@"); }
cleanup() {
  # This project name belongs to the trial only, so its volume is the copy.
  if [ -e "$trial/.env" ]; then compose down -v --remove-orphans >/dev/null 2>&1 || true; fi
  rm -rf "${trial:?}"
}
rm -rf "${trial:?}"
mkdir "$trial"
id=$(docker create "$image")
docker cp -q "$id:/app/deploy/vm/." "$trial/files"
docker rm "$id" >/dev/null
cat > "$trial/.env" <<ENV
BW_PROJECT=boardwalker-trial
BW_PORT=3101
BW_IMAGES=$live_home/images
BW_IMAGES_MODE=ro
APP_IMAGE=$image
POSTGRES_IMAGE=$(setting POSTGRES_IMAGE)
BOARDWALKER_ORIGIN=$(setting BOARDWALKER_ORIGIN)
BOARDWALKER_PEOPLE=$(setting BOARDWALKER_PEOPLE)
POSTGRES_PASSWORD=$(openssl rand -hex 32)
CURSOR_SECRET=$(openssl rand -hex 32)
ENV
BW_HOME=$trial bin=$trial/files
trap cleanup EXIT
compose down -v --remove-orphans >/dev/null 2>&1 || true

compose up -d --wait postgres
live exec -T postgres pg_dump -U postgres -Fc boardwalker </dev/null > "$trial/library.dump"
compose exec -T postgres pg_restore -U postgres --exit-on-error -d boardwalker < "$trial/library.dump"
query() { compose exec -T postgres psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d boardwalker -c "$1" </dev/null; }
totals='SELECT (SELECT count(*) FROM "Board"), (SELECT count(*) FROM "Tile"), (SELECT count(*) FROM "MediaAsset")'
before=$(query "$totals")
migrations=$(query 'SELECT count(*) FROM _prisma_migrations')
compose run --rm -T app node node_modules/prisma/build/index.js migrate deploy </dev/null
compose up -d --wait app

host=$(setting BOARDWALKER_ORIGIN); host=${host#https://}
person=$(setting BOARDWALKER_PEOPLE); person=${person%%,*}
get() {
  curl -fsS --max-time 30 -o /dev/null -H "Host: $host" -H "Tailscale-User-Login: $person" "http://127.0.0.1:3101$1" ||
    die "The new version failed on ${1%%\?*}"
}
get /dashboard
get '/api/boards?pageSize=1'
# Other people's photos are private, so ask for one of this person's own.
quote="'"
photo_path=$(query "SELECT image_sizes->>'thumbnail' FROM \"MediaAsset\" WHERE NOT purge_pending
  AND owner_id = (SELECT id FROM \"User\" WHERE email = lower('${person//$quote/$quote$quote}')) LIMIT 1")
if [ -n "$photo_path" ]; then get "/api/library?image=$photo_path"; fi
[ "$(query "$totals")" = "$before" ] || die 'The new version changed the number of boards, tiles or photos.'
[ "$(query 'SELECT count(*) FROM _prisma_migrations')" = "$migrations" ] || exit 3
