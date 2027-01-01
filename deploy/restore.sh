#!/bin/bash
# Restore a backup into a new, separate library.
#   restore.sh <backup folder> <archive, e.g. db/daily/NAME.tar.age> <age key file> <new folder> <https origin> <tailscale logins> [port]
here=$(cd "$(dirname "$0")" && pwd)
[ $# -ge 6 ] || { sed -n '2,3p' "$0"; exit 1; }
backups=$1 archive=$2 identity=$3
mkdir "$4" || exit 1
BW_HOME=$(cd "$4" && pwd)
. "$here/vm/lib.sh"
umask 077
people_list "$6"
mkdir "$BW_HOME/images" "$BW_HOME/restore"
age -d -i "$identity" "$backups/$archive" | tar -C "$BW_HOME/restore" -xf - library.dump images.txt release.txt
while read -r path _; do
  [[ $path =~ ^$photo$ ]] || die "Unexpected image path: $path"
  mkdir -p "$BW_HOME/images/$(dirname "$path")"
  age -d -i "$identity" -o "$BW_HOME/images/$path" "$backups/photos/$path.age"
done < "$BW_HOME/restore/images.txt"
check_images "$BW_HOME/restore/images.txt" "$BW_HOME/images"
if [ "$(id -u)" = 0 ]; then chown -R 1000:1000 "$BW_HOME/images"; fi

cat "$BW_HOME/restore/release.txt" - > "$BW_HOME/.env" <<ENV
BW_PROJECT=boardwalker-restore-$(openssl rand -hex 4)
BW_PORT=${7:-3100}
BOARDWALKER_ORIGIN=$5
BOARDWALKER_PEOPLE=$6
POSTGRES_PASSWORD=$(openssl rand -hex 32)
CURSOR_SECRET=$(openssl rand -hex 32)
ENV
pinned "$(setting APP_IMAGE)"; pinned "$(setting POSTGRES_IMAGE)"
compose up -d --wait postgres
compose exec -T postgres pg_restore -U postgres --exit-on-error -d boardwalker < "$BW_HOME/restore/library.dump"
image_list boardwalker | sort | cmp - <(sort "$BW_HOME/restore/images.txt") || die 'The restored library does not match its backup.'
compose up -d --wait app
rm -rf "${BW_HOME:?}/restore"
echo "Restored to $BW_HOME as $(setting BW_PROJECT), on 127.0.0.1:$(setting BW_PORT)."
