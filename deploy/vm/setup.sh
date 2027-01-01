#!/bin/bash
# First install on the VM. Run it from the files copied out of the app image.
#   sudo ./setup.sh <https origin> <tailscale login> <app image@digest> <postgres image@digest> <age public key> <mac ssh public key>
. "$(dirname "$0")/lib.sh"
[ "$(id -u)" = 0 ] || die 'Run this with sudo.'
[ $# = 6 ] || die 'Six values are needed. See deploy/README.md.'
origin=$1 owner=$2 app=$3 pg=$4 recipient=$5 key=$6
[[ $origin =~ ^https://[a-z0-9.-]+(:[0-9]+)?$ ]] || die 'The address must look like https://name.tailnet.ts.net'
[[ $owner =~ ^[^[:space:]\$]+@[^[:space:]\$]+$ ]] || die 'Use the login shown in the Tailscale admin console.'
pinned "$app"; pinned "$pg"
[[ $recipient =~ ^age1[a-z0-9]+$ ]] || die 'Use the age PUBLIC key, which starts with age1.'
[[ $key =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ [A-Za-z0-9@._-]+)?$ ]] || die 'Use the SSH public key printed on the Mac.'
[ ! -e "$BW_HOME/.env" ] || die "Already installed in $BW_HOME. Use deploy.sh to update."

command -v age >/dev/null || { apt-get update -q; apt-get install -yq age; }
id bw-backup >/dev/null 2>&1 || useradd --system --create-home --home-dir /var/lib/bw-backup --shell /bin/sh bw-backup

install -d -m 755 "$(dirname "$BW_HOME")"
install -d -m 711 "$BW_HOME"
install -d -m 755 "$BW_HOME/bin"
install -m 755 "$bin"/*.sh "$BW_HOME/bin/"
install -m 644 "$bin/compose.yaml" "$BW_HOME/bin/"
install -d -m 700 -o 1000 -g 1000 "$BW_HOME/images"
install -d -m 2750 -g bw-backup "$BW_HOME"/backups{,/photos,/db,/db/daily,/db/weekly,/db/monthly}
echo "$recipient" > "$BW_HOME/recipient.txt"
(umask 077; cat > "$BW_HOME/.env" <<ENV
BW_PROJECT=boardwalker
BW_PORT=3000
BOARDWALKER_ORIGIN=$origin
BOARDWALKER_OWNER=$owner
POSTGRES_PASSWORD=$(openssl rand -hex 32)
CURSOR_SECRET=$(openssl rand -hex 32)
ENV
)

install -d -m 700 -o bw-backup -g bw-backup /var/lib/bw-backup/.ssh
echo "restrict,command=\"$BW_HOME/bin/serve-backups.sh\" $key" > /var/lib/bw-backup/.ssh/authorized_keys
chown bw-backup:bw-backup /var/lib/bw-backup/.ssh/authorized_keys
chmod 600 /var/lib/bw-backup/.ssh/authorized_keys

cat > /etc/systemd/system/boardwalker-backup.service <<UNIT
[Unit]
Description=Back up Boardwalker
After=docker.service
Requires=docker.service
[Service]
Type=oneshot
ExecStart=$BW_HOME/bin/backup.sh
UNIT
cat > /etc/systemd/system/boardwalker-backup.timer <<UNIT
[Unit]
Description=Back up Boardwalker every night
[Timer]
OnCalendar=*-*-* 03:15
Persistent=true
[Install]
WantedBy=timers.target
UNIT

"$BW_HOME/bin/deploy.sh" "$app" "$pg"
"$BW_HOME/bin/backup.sh"
systemctl daemon-reload
systemctl enable --now boardwalker-backup.timer
echo
echo 'Installed. Nothing can reach it from another device yet.'
echo 'VM host key, for the Mac backup setup:'
cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub
