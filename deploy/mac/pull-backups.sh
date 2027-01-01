#!/bin/sh
# Copy new encrypted backups from the VM into iCloud Drive.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
. "$here/config"
icloud="$HOME/Library/Mobile Documents/com~apple~CloudDocs"
dest=${BW_DEST:-"$icloud/Boardwalker Backups"}
name='(db/(daily|weekly|monthly)/20[0-9TWZ-]+\.tar\.age|photos/[a-f0-9-]{36}/[a-f0-9-]{36}/(original|thumbnail|display)\.(jpg|gif|png|webp)\.age)'
vm() {
  ssh -i "$here/key" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 \
    -o StrictHostKeyChecking=yes -o UserKnownHostsFile="\"$here/known_hosts\"" "bw-backup@$BW_VM" "$1"
}
alert() {
  echo "$1" >&2
  if command -v osascript >/dev/null; then
    osascript -e "display notification \"$1\" with title \"Boardwalker backup\"" || true
  fi
}
work=$(mktemp -d "$here/work.XXXXXX")
finish() {
  status=$?
  rm -rf "${work:?}"
  # Being away from the Mini for a day is normal. Three days is worth a warning.
  cutoff=$(date -u -v-3d +%Y-%m-%dT%H%M%SZ 2>/dev/null || date -u -d '3 days ago' +%Y-%m-%dT%H%M%SZ)
  newest=$(ls "$dest/db/daily" 2>/dev/null | grep '^20' | sort | tail -n 1)
  if [ "$status" != 0 ] && ! ls "$dest/db/daily" > /dev/null 2>&1; then exit "$status"; fi
  if [ -z "$newest" ] || [ "$(printf '%s\n' "$newest" "$cutoff" | sort | head -n 1)" = "$newest" ]; then
    alert 'The newest copy in iCloud is over 3 days old. Check the Mini and this Mac.'
  fi
  exit "$status"
}
trap finish EXIT

[ -n "${BW_DEST:-}" ] || [ -d "$icloud" ] || { alert 'iCloud Drive is off on this Mac.'; exit 1; }
mkdir -p "$dest/db/daily" "$dest/db/weekly" "$dest/db/monthly" "$dest/photos"
# macOS can hide a folder's contents without failing anything above.
ls "$dest/db/daily" > /dev/null || { alert 'macOS is blocking access to iCloud Drive.'; exit 1; }
vm list < /dev/null > "$work/all"
if grep -Evxq "$name" "$work/all"; then echo 'Unexpected file name from the VM' >&2; exit 1; fi
while read -r file; do [ -e "$dest/$file" ] || echo "$file"; done < "$work/all" > "$work/missing"

# Fetch in groups, and move each file only when its group has arrived.
split -l 200 "$work/missing" "$work/group."
for group in "$work"/group.*; do
  [ -s "$group" ] || continue
  mkdir "$group.new"
  vm fetch < "$group" > "$group.tar"
  tar -C "$group.new" -xf "$group.tar"
  while read -r file; do
    mkdir -p "$dest/$(dirname "$file")"
    mv "$group.new/$file" "$dest/$file"
  done < "$group"
done
"$here/prune.sh" "$dest"
case $(vm status < /dev/null 2>/dev/null || true) in
  waiting) alert 'An update that changes the database is waiting for you.' ;;
  failed) alert 'An update failed its test. The previous version is still running.' ;;
  down) alert 'An update failed and Boardwalker may be down.' ;;
esac
echo "$(date): copied $(wc -l < "$work/missing" | tr -d ' ') new files"
