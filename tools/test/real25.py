"""After real.sh 25: plays one of its instances, hidden, the way the Modrinth App starts it. Needs Java 8 and 17. Without an account: only the title screen."""
import json, os, re, shlex, sqlite3, subprocess, sys, time, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor
W = '/home/user/uitest/w25/modrinth'; S = '/home/user/uitest/src/'; L = '/home/user/uitest/libs/'; n = sys.argv[1]
get = lambda u: urllib.request.urlopen(urllib.request.Request(u.replace('launcher.mojang.com', 'piston-data.mojang.com').replace('launchermeta.mojang.com', 'piston-meta.mojang.com'), headers={'User-Agent': 'launcher-test'}), timeout=50).read()
path, mc, o = sqlite3.connect(W + '/app.db').execute("SELECT i.path, s.game_version, json(o.overrides) FROM instances i JOIN instance_content_sets s ON s.instance_id=i.id JOIN instance_launch_overrides o ON o.instance_id=i.id WHERE i.name=?", (n,)).fetchone()
g = f'{W}/profiles/{path}'; w = json.loads(o)['hooks']['wrapper']
d = json.loads(get(next(v['url'] for v in json.loads(get('https://launcher-meta.modrinth.com/minecraft/v0/manifest.json'))['versions'] if v['id'] == mc)))
def on(l): # as the app: a rule that lets in only other systems keeps it out, whatever comes after
    r = [(x['action'] == 'allow', not x.get('os') or x['os'].get('name') in (None, 'linux') and x['os'].get('arch') in (None, 'x86_64')) for x in l.get('rules') or []]
    return all(a == m for a, m in r if a or m)
def have(u, p):
    if not os.path.exists(L + p): os.makedirs(os.path.dirname(L + p), exist_ok=True); q = f'{L}{p}.{os.getpid()}'; open(q, 'wb').write(get(u)); os.replace(q, L + p)
    return L + p
libs, nat, jobs = [], [], []
for l in filter(on, d['libraries']):
    a = l['name'].split(':'); p = f"{a[0].replace('.', '/')}/{a[1]}/{a[2]}/{a[1]}-{a[2]}{'-' + a[3] if len(a) > 3 else ''}.jar"; dl = l.get('downloads') or {}
    if (l.get('natives') or {}).get('linux'):
        c = (dl.get('classifiers') or {}).get(l['natives']['linux'].replace('${arch}', '64'))
        if c: nat.append((c['url'], 'nat/' + os.path.basename(c['url'])))
    elif l.get('include_in_classpath', True):
        u = (dl.get('artifact') or {}).get('url') or (l.get('url') or 'https://libraries.minecraft.net/').rstrip('/') + '/' + p; libs.append((u, p))
with ThreadPoolExecutor(12) as x: cp = list(x.map(lambda a: have(*a), dict.fromkeys(libs))); nz = list(x.map(lambda a: have(*a), dict.fromkeys(nat)))
N = f'/tmp/nat-{n}'; os.makedirs(N, exist_ok=True)
for z in nz: zipfile.ZipFile(z).extractall(N)
A = '/tmp/assets'; os.makedirs(A + '/indexes', exist_ok=True); i = d['assetIndex']['id']; open(f'{A}/indexes/{i}.json', 'wb').write(get(d['assetIndex']['url']))
v = {'auth_player_name': 'Tester', 'auth_session': '0', 'auth_access_token': '0', 'auth_uuid': '0' * 32, 'version_name': mc, 'game_directory': g, 'assets_root': A, 'game_assets': A, 'assets_index_name': i, 'user_type': 'msa', 'version_type': 'release', 'user_properties': '{}'}
t = d['minecraftArguments'].split(' ') if d.get('minecraftArguments') else [a for a in d['arguments']['game'] if isinstance(a, str)]
args = [re.sub(r'\$\{(\w+)\}', lambda m: v.get(m[1], '0'), a) for a in t]; J = '/usr/lib/jvm/java-%d-openjdk-amd64/bin/java' % (d.get('javaVersion') or {}).get('majorVersion', 8)
cmd = shlex.split(w) + [J, '-Xmx1500M', '-Djava.library.path=' + N, '-cp', ':'.join([S + 'theseus-1.jar', f'/x/versions/{mc}/{mc}.jar', *cp]), 'com.modrinth.theseus.MinecraftLaunch', d['mainClass'], *args]
env = {k: x for k, x in os.environ.items() if 'JAVA' not in k} | {'INST_MC_DIR': g, 'LIBGL_ALWAYS_SOFTWARE': '1'}
D = ':%d' % (60 + len(n)); X = subprocess.Popen(['Xvfb', D, '-screen', '0', '1024x640x24'], stderr=subprocess.DEVNULL); time.sleep(1); env['DISPLAY'] = D
log = open(f'out/game-{n}.log', 'w'); p = subprocess.Popen(cmd, cwd=g, env=env, stdout=log, stderr=log); t0 = time.time()
while time.time() - t0 < int(sys.argv[2]) and p.poll() is None: time.sleep(1)
subprocess.run(['import', '-window', 'root', f'out/game-{n}.png'], env=env); print(n, 'based on', mc, 'still running' if p.poll() is None else f'ENDED {p.returncode}', f'{time.time() - t0:.0f} s', 'java' in open(f'/proc/{p.pid}/cmdline').read() if p.poll() is None else ''); p.kill(); X.kill()
