#!/bin/sh
# Set up the backup copy on the Mac that is signed in to iCloud.
#   setup.sh key                                   Make the SSH key and print its public half.
#   setup.sh enable <VM address> "<VM host key>"   Test it, then run it every day.
#   setup.sh app                                   Make only the background app.
set -eu
src=$(cd "$(dirname "$0")" && pwd)
home="$HOME/Library/Application Support/Boardwalker Backup"
label=local.boardwalker.backup
app="$home/Boardwalker Backup.app"
# macOS grants access to iCloud Drive per app. Without one, the permission would
# have to go to /bin/sh, and so to every background script.
make_app() {
  [ ! -e "$app" ] || return 0
  osacompile -o "$app" -e 'try
  set here to POSIX path of (path to library folder from user domain) & "Application Support/Boardwalker Backup/"
  do shell script "/bin/sh " & quoted form of (here & "pull-backups.sh") & " >> " & quoted form of (here & "log") & " 2>&1"
end try'
  info="$app/Contents/Info.plist"
  plutil -replace CFBundleIdentifier -string "$label" "$info"
  plutil -replace LSUIElement -bool true "$info"
  codesign --force --sign - "$app"
}
case ${1:-} in
  key)
    mkdir -p "$home"; chmod 700 "$home"
    [ -e "$home/key" ] || ssh-keygen -q -t ed25519 -N '' -C boardwalker-backup -f "$home/key"
    cat "$home/key.pub" ;;
  enable)
    vm=${2:?Give the VM address}; hostkey=${3:?Give the VM host key}
    echo "$vm" | grep -Eqx '[A-Za-z0-9.-]+' || { echo 'Unexpected VM address' >&2; exit 1; }
    echo "$hostkey" | grep -Eqx 'ssh-ed25519 [A-Za-z0-9+/=]+' || { echo 'Unexpected host key' >&2; exit 1; }
    echo "BW_VM=$vm" > "$home/config"
    echo "$vm $hostkey" > "$home/known_hosts"
    cp "$src/pull-backups.sh" "$src/../vm/prune.sh" "$home/"
    chmod 700 "$home/pull-backups.sh" "$home/prune.sh"
    "$home/pull-backups.sh"
    make_app
    plist="$HOME/Library/LaunchAgents/$label.plist"
    mkdir -p "$HOME/Library/LaunchAgents"
    cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$label</string>
<key>ProgramArguments</key><array><string>/usr/bin/open</string><string>-g</string><string>$app</string></array>
<key>RunAtLoad</key><true/>
<key>StartCalendarInterval</key><dict><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer></dict>
</dict></plist>
PLIST
    plutil -lint "$plist"
    launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$plist"
    echo 'It runs at 9:00 each day, or when the Mac next wakes.'
    echo 'If macOS asks whether Boardwalker Backup may use iCloud Drive, allow it.'
    echo "Then check the last line of its log: $home/log" ;;
  app) mkdir -p "$home"; make_app ;;
  *) sed -n '2,5p' "$0"; exit 1 ;;
esac
