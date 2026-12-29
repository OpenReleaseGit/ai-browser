#!/bin/sh
# shot.sh SECONDS OUT.png [kinglet args]: runs Kinglet on $DISPLAY and takes a screenshot.
s=$1; o=$2; shift 2
"${OUT:?}/kinglet" --no-sandbox --remote-debugging-port=9333 --remote-allow-origins='*' "$@" >/tmp/kinglet.log 2>&1 &
p=$!; sleep "$s"; import -window root "$o"; kill -TERM $p; wait $p 2>/dev/null; grep -v 'dbus/' /tmp/kinglet.log | head -${LINES_MAX:-60}
