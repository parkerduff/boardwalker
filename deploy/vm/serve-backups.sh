#!/bin/bash
# The only command the Mac's backup key can run. It reads encrypted files
# and the result of the last update.
set -euo pipefail
cd "${BW_HOME:-/srv/apps/boardwalker}/backups"
name='(db/(daily|weekly|monthly)/20[0-9TWZ-]+\.tar\.age|photos/[a-f0-9-]{36}/[a-f0-9-]{36}/(original|thumbnail|display)\.(jpg|gif|png|webp)\.age)'
case ${SSH_ORIGINAL_COMMAND:-} in
  list) find db photos -type f | grep -Ex "$name" | grep -v '^db/updates/' | sort ;;
  status) cat update-status 2>/dev/null || echo ok ;;
  fetch)
    names=$(head -c 200000)
    if [ -z "$names" ] || grep -Evxq "$name" <<< "$names"; then echo 'Refused' >&2; exit 1; fi
    tar --no-recursion --verbatim-files-from -cf - -T - <<< "$names" ;;
  *) echo 'Use list, fetch or status' >&2; exit 1 ;;
esac
