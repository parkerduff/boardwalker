#!/bin/bash
# auto-update.sh on | off | status
# When on, the VM checks GitHub every 15 minutes. It installs the newest commit on
# implementation once every check has passed and a trial on this VM has worked.
. "$(dirname "$0")/lib.sh"
[ "$(id -u)" = 0 ] || die 'Run this with sudo.'
api=${BW_API:-https://api.github.com/repos/parkerduff/boardwalker}
handled=$BW_HOME/.update-handled

run() {
  local sha state image code=0
  sha=$(curl -fsS --max-time 30 -H 'Accept: application/vnd.github.sha' "$api/commits/implementation")
  [[ $sha =~ ^[a-f0-9]{40}$ ]] || die 'GitHub did not return a commit.'
  if [ "$sha" = "$(cat "$handled" 2>/dev/null)" ]; then return; fi
  state=$(curl -fsS --max-time 30 "$api/commits/$sha/check-runs?per_page=100" | python3 -c '
import json, sys
runs = json.load(sys.stdin)["check_runs"]
done = {r["name"]: r["conclusion"] for r in runs if r["status"] == "completed"}
needed = ["release", "rehearse (system)", "rehearse (rootless)", "mac", "publish"]
if any(c not in ("success", "skipped", "neutral") for c in done.values()): print("failed")
elif len(done) < len({r["name"] for r in runs}) or any(done.get(n) != "success" for n in needed): print("pending")
else: print("passed")')
  case $state in
    pending) echo "Waiting for the checks on $sha."; return ;;
    failed) echo "The checks failed on $sha. Not installing it."; echo "$sha" > "$handled"; return ;;
  esac
  image=$(setting APP_IMAGE); image=${image%@*}
  docker pull -q "$image:$sha"
  image=$(docker inspect -f '{{range .RepoDigests}}{{println .}}{{end}}' "$image:$sha" | grep -F "$image@" | head -n 1)
  echo "$sha" > "$handled"
  if [ "$image" = "$(setting APP_IMAGE)" ]; then return; fi
  if [ "$image" = "$(setting HELD_APP_IMAGE)" ]; then echo 'You rolled back from this version. Not installing it.'; return; fi
  "$bin/deploy.sh" --auto "$image" || code=$?
  case $code in
    0) ;;
    3) update_status waiting; echo 'This version changes the database, so it is waiting for you.' ;;
    4) update_status failed; die 'The trial failed. The current version is still running.' ;;
    *) if "$bin/deploy.sh" --rollback; then update_status failed; die 'The update failed. The previous version is running again.'; fi
       update_status down; die 'The update and the rollback failed.' ;;
  esac
}

case ${1:-} in
  run) run ;;
  on)
    cat > /etc/systemd/system/boardwalker-update.service <<UNIT
[Unit]
Description=Update Boardwalker after its tests pass
After=network-online.target
[Service]
Type=oneshot
# Docker reads its registry login from here.
Environment=HOME=/root
ExecStart=$BW_HOME/bin/auto-update.sh run
UNIT
    cat > /etc/systemd/system/boardwalker-update.timer <<UNIT
[Unit]
Description=Check for a Boardwalker update
[Timer]
OnCalendar=*:0/15
RandomizedDelaySec=60
[Install]
WantedBy=timers.target
UNIT
    systemctl daemon-reload
    systemctl enable --now boardwalker-update.timer
    echo 'Automatic updates are on.' ;;
  off) systemctl disable --now boardwalker-update.timer; echo 'Automatic updates are off.' ;;
  status)
    echo "Automatic: $(systemctl is-active boardwalker-update.timer || true)"
    echo "Last result: $(cat "$BW_HOME/backups/update-status" 2>/dev/null || echo none)"
    echo "Running: $(setting APP_IMAGE)"
    journalctl -u boardwalker-update.service --no-pager -n 15 ;;
  *) sed -n '2,4p' "$0"; exit 1 ;;
esac
