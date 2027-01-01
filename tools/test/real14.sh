# the real app on a screen of 1280 x 900 with a bar of 40 at the bottom, twice
cd /home/user/uitest; export W=$PWD/w14; rm -rf $W; mkdir -p $W/home $W/config/openbox
printf '<?xml version="1.0"?><openbox_config xmlns="http://openbox.org/3.4/rc"><margins><bottom>40</bottom></margins></openbox_config>' > $W/config/openbox/rc.xml
export COMPETENT_LAUNCHER_HOME=$W/launcher THESEUS_CONFIG_DIR=$W/modrinth HOME=$W/home XDG_DATA_HOME=$W/appdata XDG_CONFIG_HOME=$W/config COMPETENT_TEST_SCRIPT=$PWD/real14.js WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1
xvfb-run -a -s "-screen 0 1280x900x24" bash -c 'openbox > /dev/null 2>&1 & sleep 1; for i in 1 2; do timeout 32 /home/user/target/debug/competent-launcher 2>&1 | grep --line-buffered -E "SIZE|FAIL|REJ|DONE|panick" | while read l; do echo "$l"; case $l in *DONE*) pkill -P $$ -f debug/competent-launcher;; esac; done; done'
