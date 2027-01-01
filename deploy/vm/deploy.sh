#!/bin/bash
# deploy.sh <app image@digest> [postgres image@digest]   Update, after a trial and a backup.
# deploy.sh --rollback                                  Return to the previous app image.
# deploy.sh --auto <app image@digest>                   As above, but exit 3 without
#   updating if the database would change, or 4 if the trial fails.
. "$(dirname "$0")/lib.sh"
[ "$(id -u)" = 0 ] || die 'Run this with sudo.'
exec 8> "$BW_HOME/.deploy.lock"
flock -n 8 || die 'Another update is running.'
auto=
if [ "${1:-}" = --auto ]; then auto=1; shift; fi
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

if [ -n "$old" ] && [ "${1:-}" != --rollback ]; then
  echo 'Trying it on a copy of the library'
  result=0
  "$bin/try.sh" "$new" || result=$?
  if [ "$result" != 0 ] && [ "$result" != 3 ]; then
    echo 'The trial failed. Nothing was changed.' >&2
    exit 4
  fi
  if [ "$result" = 3 ] && [ -n "$auto" ]; then exit 3; fi
fi
if [ -n "$old" ]; then
  "$bin/backup.sh" update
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
# After a rollback, automatic updates must not put the same version back.
if [ "${1:-}" = --rollback ]; then set_setting HELD_APP_IMAGE "$old"; else set_setting HELD_APP_IMAGE ''; fi
update_status ok

# Keep only the current and previous app images.
repo=${new%@*}
keep=$(docker inspect -f '{{.Id}}' "$new"; if [ -n "$(setting PREVIOUS_APP_IMAGE)" ]; then docker inspect -f '{{.Id}}' "$(setting PREVIOUS_APP_IMAGE)" 2>/dev/null || true; fi)
docker images --no-trunc --format '{{.ID}}' "$repo" | sort -u | grep -vxF "$keep" | while read -r id; do docker rmi -f "$id" >/dev/null || true; done || true
echo "Running $new"
