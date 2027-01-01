#!/bin/sh
# Keep 7 daily, 4 weekly and 6 monthly database copies, and on the VM the last 5
# made before an update. Photos are never removed.
# The Mac runs this too, so it must work in the macOS shell.
set -eu
for rule in daily:7 weekly:4 monthly:6 updates:5; do
  dir="${1:?}/db/${rule%:*}"
  [ -d "$dir" ] || continue
  ls "$dir" | grep '^20[0-9TWZ-]*\.tar\.age$' | sort -r | tail -n "+$((${rule#*:} + 1))" |
    while read -r name; do rm -- "${dir:?}/${name:?}"; done
done
