#!/bin/bash
# Back up the database and any new photos, encrypted. This VM cannot decrypt them.
# "backup.sh update" keeps the copy apart, so updates never push out daily ones.
. "$(dirname "$0")/lib.sh"
umask 027
exec 9> "$BW_HOME/.backup.lock"
flock -n 9 || die 'Another backup is running.'
out=$BW_HOME/backups
work=$(mktemp -d "$BW_HOME/.work.XXXXXX")
cleanup() {
  rm -rf "${work:?}"
  compose exec -T postgres dropdb -U postgres --if-exists --force backup_check </dev/null >/dev/null 2>&1 || true
}
trap cleanup EXIT

# Restore the dump into a scratch database, so a bad dump is never kept.
compose exec -T postgres pg_dump -U postgres -Fc boardwalker </dev/null > "$work/library.dump"
compose exec -T postgres dropdb -U postgres --if-exists --force backup_check </dev/null
compose exec -T postgres createdb -U postgres backup_check </dev/null
compose exec -T postgres pg_restore -U postgres --exit-on-error -d backup_check < "$work/library.dump"
image_list backup_check > "$work/images.txt"
check_images "$work/images.txt" "$BW_HOME/images"
printf 'APP_IMAGE=%s\nPOSTGRES_IMAGE=%s\n' "$(setting APP_IMAGE)" "$(setting POSTGRES_IMAGE)" > "$work/release.txt"

# Photos never change after they are saved, so each is encrypted once.
added=0
while read -r path _; do
  target=$out/photos/$path.age
  if [ -e "$target" ]; then continue; fi
  mkdir -p "$(dirname "$target")"
  age -R "$BW_HOME/recipient.txt" -o "$target.tmp" "$BW_HOME/images/$path"
  mv "$target.tmp" "$target"
  added=$((added + 1))
done < "$work/images.txt"

kind=daily
if [ "${1:-}" = update ]; then kind=updates; mkdir -p "$out/db/updates"; fi
name=$(date -u +%Y-%m-%dT%H%M%SZ).tar.age
tar -C "$work" -cf - library.dump images.txt release.txt | age -R "$BW_HOME/recipient.txt" -o "$out/db/$name.tmp"
mv "$out/db/$name.tmp" "$out/db/$kind/$name"
# The first backup of each week and month is kept longer.
if [ "$kind" = daily ]; then for period in "weekly/$(date -u +%G-W%V)" "monthly/$(date -u +%Y-%m)"; do
  [ -e "$out/db/$period.tar.age" ] || cp "$out/db/daily/$name" "$out/db/$period.tar.age"
done; fi
"$bin/prune.sh" "$out"
echo "Backed up $name and $added new image files."
