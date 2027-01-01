#!/bin/bash
# people.sh                         Show who can open the library.
# people.sh <login>[,<login>...]    Replace the list and restart the app.
. "$(dirname "$0")/lib.sh"
[ "$(id -u)" = 0 ] || die 'Run this with sudo.'
if [ $# -gt 0 ]; then
  people_list "$1"
  set_setting BOARDWALKER_PEOPLE "$1"
  compose up -d --wait app
fi
setting BOARDWALKER_PEOPLE | tr , '\n'
