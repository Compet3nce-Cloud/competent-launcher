# real.sh <n> [seconds]: the real app, hidden, with the small Modrinth; runs of other numbers can go on beside it
cd /home/user/uitest; N=$1; W=$PWD/w$N; PO=$((18120 + N)); A=http://127.0.0.1:$PO; L=app$N.log
python3 world.py w$N $PO > world$N.log 2>&1 & WP=$!
for i in $(seq 60); do grep -q ready world$N.log 2>/dev/null && break; sleep .2; done
export COMPETENT_LAUNCHER_HOME=$W/launcher COMPETENT_TEST_API=$A COMPETENT_TEST_META=$A COMPETENT_TEST_RELEASES=$A COMPETENT_TEST_KEY=$(cat $W/key) COMPETENT_TEST_HAND=$W/hand.log THESEUS_CONFIG_DIR=$W/modrinth HOME=$W/home XDG_DATA_HOME=$W/appdata COMPETENT_TEST_SCRIPT=$PWD/real$N.js NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1 N L
rm -f $L
[ $N = 7 -o $N = 8 -o $N = 11 -o $N -ge 20 ] && unset COMPETENT_TEST_API COMPETENT_TEST_META COMPETENT_TEST_RELEASES COMPETENT_TEST_KEY
xvfb-run -a -s "-screen 0 1280x900x24" bash -c "/home/user/target/debug/competent-launcher > $L 2>&1 & A=\$!; for i in \$(seq $(( ${2:-60} * 2 ))); do sleep .5; S=\$(grep '^SHOT' $L | tail -1); [ -n \"\$S\" ] && [ \"\$S\" != \"\$O\" ] && import -window root -crop 1180x800+50+50 +repage \"out/shot-\${S#SHOT }.png\" && O=\$S; grep -q '^DONE' $L && break; [ $N = 6 ] && chmod +x $COMPETENT_LAUNCHER_HOME/updates/*.exe 2>/dev/null; [ $N = 5 ] && echo \"\$(xdotool search --onlyvisible --name 'Competent Launcher' 2>/dev/null | wc -l) \$(ps -o rss= -p \$A) \$(pgrep -P \$A -c)\" >> out/windows5.log; kill -0 \$A 2>/dev/null || break; done; import -window root out/real$N.png; kill \$A"
kill $WP
