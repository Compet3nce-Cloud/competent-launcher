"""After real.sh 24: starts the instances as the Modrinth App does (wrapper, Java, its arguments), with a stand-in for the app's own class."""
import json, os, shlex, sqlite3, subprocess
W = '/home/user/uitest/w24/modrinth'; S = '/home/user/uitest/src/'; c = sqlite3.connect(W + '/app.db')
env = {k: v for k, v in os.environ.items() if 'JAVA' not in k}
for name, path, mc, loader, o in c.execute("SELECT i.name, i.path, s.game_version, s.loader, json(o.overrides) FROM instances i JOIN instance_content_sets s ON s.instance_id=i.id JOIN instance_launch_overrides o ON o.instance_id=i.id WHERE i.name LIKE 'Own%'"):
    g = f'{W}/profiles/{path}'; w = json.loads(o)['hooks']['wrapper']; print('==', name, mc, loader, w, sorted(os.listdir(g + '/custom-version')))
    a = ['-Xmx512M', '-Djava.library.path=/tmp/n', '-cp', f'{S}theseus-1.jar:/x/versions/{mc}/{mc}.jar:/x/libraries/a.jar', 'com.modrinth.theseus.MinecraftLaunch', 'net.minecraft.client.main.Main', '--username', 'Tester', '--version', mc, '--gameDir', g, '--accessToken', '0']
    r = subprocess.run(shlex.split(w) + ['/usr/bin/java'] + a, cwd=g, env=env | {'INST_MC_DIR': g}, capture_output=True, text=True, timeout=50); print('exit', r.returncode); print((r.stdout + r.stderr)[:1800])
