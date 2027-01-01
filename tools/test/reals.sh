for n in "$@"; do bash real.sh $n ${T:-55} & done; wait
for n in "$@"; do echo "== $n: $(grep -c '^ok' app$n.log) ok"; grep -v "^ok" app$n.log | grep -v "WARNING\|^$\|GStreamer\|dbus" | cut -c1-900; grep -v ready world$n.log; done
