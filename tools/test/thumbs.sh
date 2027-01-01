# the little pictures in Customization > Layout
J="const n = ['My Client', 'Sky PvP', 'Winter World', 'Old Vanilla', 'Nether Hub', 'Reef Build']; MOCK.instances.forEach((i, k) => { i.name = n[k]; i.icon = null; i.state = 'ready'; i.waiting = false; i.created = k; if (k) i.lastPlayed = Date.now() - k * 9e7 })"
for L in bento,cover_flow,inventory launch_pad,lobby,mini orbit,shelf,split stage,tabs,workbench; do L=$L P=T_ D=2 SET='{"theme":"","look":{"layoutPictures":"drawn"}}' JS="$J" node run.mjs home.mjs | grep -v "WebGL\|404\|no errors" & done; wait
O=/home/user/launcher/ui/img/layouts
for f in out/T_*.png; do n=$(basename $f .png); n=${n#T_}
if [ $n = mini ]; then convert /home/user/launcher/ui/img/art/space.jpg -resize 2360x1480^ -gravity center -extent 2360x1480 \( $f -resize x1280 \) -gravity center -composite -resize 1000x -quality 82 $O/$n.webp; else convert $f -resize 1000x -quality 82 $O/$n.webp; fi; done; ls -la $O
