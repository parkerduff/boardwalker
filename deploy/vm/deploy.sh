#!/bin/bash
# deploy.sh <app image@digest> [postgres image@digest]   Update, after a backup.
# deploy.sh --rollback                                  Return to the previous app image.
. "$(dirname "$0")/lib.sh"
[ "$(id -u)" = 0 ] || die 'Run this with sudo.'
old=$(setting APP_IMAGE)
if [ "${1:-}" = --rollback ]; then
  new=$(setting PREVIOUS_APP_IMAGE)
  [ -n "$new" ] || die 'There is no previous version.'
else
  new=${1:?Give the app image and digest}
fi
pinned "$new"
docker pull -q "$new"
if [ -n "${2:-}" ]; then pinned "$2"; docker pull -q "$2"; fi

if [ -n "$old" ]; then
  "$bin/backup.sh"
  compose stop app
fi
# Use the scripts that came with this version. install replaces files safely,
# including this one while it runs.
files=$(mktemp -d)
id=$(docker create "$new")
docker cp -q "$id:/app/deploy/vm/." "$files"
docker rm "$id" >/dev/null
install -m 755 "$files"/*.sh "$files/age" "$bin/"
install -m 644 "$files/compose.yaml" "$bin/"
rm -rf "${files:?}"

if [ -n "${2:-}" ]; then set_setting POSTGRES_IMAGE "$2"; fi
set_setting APP_IMAGE "$new"
if [ -n "$old" ] && [ "$old" != "$new" ]; then set_setting PREVIOUS_APP_IMAGE "$old"; fi
compose up -d --wait postgres
# An older app runs on the newer database only if the migrations between them
# just added things. Check that before rolling back. Otherwise, restore a backup.
if [ "${1:-}" != --rollback ]; then
  compose run --rm -T app node node_modules/prisma/build/index.js migrate deploy </dev/null
fi
compose up -d --wait app
echo "Running $new"
