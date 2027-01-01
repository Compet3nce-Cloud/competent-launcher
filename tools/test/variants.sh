A=bento,cover_flow,inventory,launch_pad,lobby,orbit; B=shelf,split,stage,tabs,workbench
IDLE="MOCK.instances.forEach(i => { if (i.state === 'running') i.state = 'ready' }); MOCK.instances.pop();"
MANY="$IDLE for (let n = 0; n < 34; n++) MOCK.instances.push({ ...MOCK.instances[n % 5], id: 'x' + n, name: n % 3 ? 'Instance number ' + n : 'A very long name of an instance that somebody typed in ' + n, icon: n % 2 ? null : MOCK.instances[0].icon, lastPlayed: 1e12 + n, group: n % 4 ? '' : 'Group ' + n % 8 }); MOCK.instances[1].name = 'The one with the very longest name in all of the launcher, really';MOCK.instances[1].lastPlayed = Date.now();"
v() { for L in $A $B; do L=$L P=$1 W=$2 HH=$3 SET="$4" JS="$5" node run.mjs home.mjs | grep -v "WebGL\|404\|^no errors" | sed "s/^/$1 /" & done; }
v s_ 900 560 '{}' "$IDLE"; v b_ 1920 1080 '{"theme":""}' "$IDLE"; wait
v z_ 900 560 '{"theme":"","look":{"menuScale":150}}' "$IDLE"; v m_ 1180 740 '{"theme":"","look":{"layoutPictures":"drawn"}}' "$MANY"; wait
