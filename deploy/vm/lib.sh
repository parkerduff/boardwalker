# Shared by the VM scripts. BW_HOME holds the settings, photos and backups.
set -euo pipefail
BW_HOME=${BW_HOME:-/srv/apps/boardwalker}
bin=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PATH=$bin:$PATH
# Docker may run as an ordinary user (rootless) instead of system-wide.
rootless=
if [ -z "${DOCKER_HOST:-}" ] && [ ! -S /var/run/docker.sock ]; then
  for socket in /run/user/*/docker.sock; do
    if [ -S "$socket" ]; then export DOCKER_HOST=unix://$socket rootless=$socket; break; fi
  done
fi
# Give the photos to the app's user, which has another number outside a
# rootless container.
own_images() {
  local id=1000 user
  if [ -n "$rootless" ]; then
    user=$(stat -c %U "$rootless")
    id=$(awk -F: -v user="$user" '$1 == user { print $2 + 999; exit }' /etc/subuid)
    [ -n "$id" ] || die "No entry for $user in /etc/subuid"
  fi
  chown -R "$id:$id" "$BW_HOME/images"
}
die() { echo "$*" >&2; exit 1; }
compose() { docker compose --project-directory "$BW_HOME" --env-file "$BW_HOME/.env" -f "$bin/compose.yaml" "$@"; }
setting() { sed -n "s/^$1=//p" "$BW_HOME/.env"; }
set_setting() {
  (umask 077; { grep -v "^$1=" "$BW_HOME/.env" || true; echo "$1=$2"; } > "$BW_HOME/.env.new")
  mv "$BW_HOME/.env.new" "$BW_HOME/.env"
}
# The Mac reads this one word and shows a notification when it is not ok.
update_status() { echo "$1" > "$BW_HOME/backups/update-status"; chmod 644 "$BW_HOME/backups/update-status"; }
pinned() { [[ $1 =~ ^[a-z0-9./:_-]+@sha256:[a-f0-9]{64}$ ]] || die "Use an image pinned by digest: $1"; }
people_list() {
  [[ $1 =~ ^[^[:space:],\$]+@[^[:space:],\$]+(,[^[:space:],\$]+@[^[:space:],\$]+)*$ ]] ||
    die 'Use logins from the Tailscale admin console, separated by commas with no spaces.'
}
photo='[a-f0-9-]{36}/[a-f0-9-]{36}/(original|thumbnail|display)\.(jpg|gif|png|webp)'
# List every stored image and its size, from a database in the running Postgres.
image_list() {
  compose exec -T postgres psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d "$1" -c "
    SELECT image_sizes->>'original' || ' ' || bytes_original FROM \"MediaAsset\" WHERE NOT purge_pending
    UNION ALL SELECT image_sizes->>'thumbnail' || ' ' || bytes_thumbnail FROM \"MediaAsset\" WHERE NOT purge_pending
    UNION ALL SELECT image_sizes->>'display' || ' ' || bytes_display FROM \"MediaAsset\" WHERE NOT purge_pending AND bytes_display IS NOT NULL" </dev/null
}
# Fail if a listed image is missing or has the wrong size.
check_images() {
  local path bytes size
  while read -r path bytes; do
    [[ $path =~ ^$photo$ ]] || die "Unexpected image path: $path"
    size=$(wc -c < "$2/$path" | tr -d ' ') || die "Missing image: $path"
    [ "$size" = "$bytes" ] || die "Damaged image: $path"
  done < "$1"
}
