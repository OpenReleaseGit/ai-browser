#!/bin/sh
# shot.sh SECONDS OUT.png [glasstide args]: runs Glasstide on $DISPLAY and takes a screenshot.
s=$1; o=$2; shift 2
"${OUT:?}/glasstide" --no-sandbox --remote-debugging-port=9333 --remote-allow-origins='*' "$@" >/tmp/glasstide.log 2>&1 &
p=$!; sleep "$s"; import -window root "$o"; kill -TERM $p; wait $p 2>/dev/null; grep -v 'dbus/' /tmp/glasstide.log | head -${LINES_MAX:-60}
