"""A whole small Modrinth for tests: its service, the client's releases, and a stand-in for the Modrinth App."""
import base64, gzip, hashlib, io, json, os, shutil, sqlite3, struct, subprocess, sys, threading, time, uuid, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives import serialization as S
W = os.path.abspath(sys.argv[1]); PORT = int(sys.argv[2]); B = f'http://127.0.0.1:{PORT}'
M = W + '/modrinth'; P = M + '/profiles'
assert '/uitest/w' in W; shutil.rmtree(W, ignore_errors=True); os.makedirs(P); os.makedirs(W + '/home'); os.makedirs(W + '/appdata')
subprocess.run([sys.executable, 'mkdb.py', M + '/app.db'], check=True, stdout=subprocess.DEVNULL)
now = lambda: int(time.time())
def db(): return sqlite3.connect(M + '/app.db', timeout=5)
def add(name, mc, loader, lv, stage='installed', last=None):
    i, path = str(uuid.uuid4()), name
    n = 2
    while os.path.exists(f'{P}/{path}'): path = f'{name} ({n})'; n += 1
    os.makedirs(f'{P}/{path}')
    c = db(); s = str(uuid.uuid4())
    c.execute('INSERT INTO instances(id,path,applied_content_set_id,install_stage,launcher_feature_version,name,created,modified,last_played,recent_time_played) VALUES(?,?,?,?,?,?,?,?,?,?)', (i, path, s, stage, 'x', name, now(), now(), last, 3600 * 5 if last else 0))
    c.execute('INSERT INTO instance_content_sets(id,instance_id,name,source_kind,status,game_version,loader,loader_version,created,modified) VALUES(?,?,?,?,?,?,?,?,?,?)', (s, i, 'x', 'local', 'available', mc, loader, lv, now(), now()))
    c.commit(); c.close()
    return i, f'{P}/{path}'
def jar(id, name, ver, needs=None):
    b = io.BytesIO(); z = zipfile.ZipFile(b, 'w'); z.writestr(zipfile.ZipInfo('fabric.mod.json'), json.dumps({'schemaVersion': 1, 'id': id, 'version': ver, 'name': name, 'description': f'{name} for tests', 'icon': 'icon.png', 'depends': needs or {}})); z.writestr(zipfile.ZipInfo('icon.png'), open('pics/icon2.png', 'rb').read()); z.close(); return b.getvalue()
def w(p, d): os.makedirs(os.path.dirname(p), exist_ok=True); open(p, 'wb').write(d if isinstance(d, bytes) else d.encode())
# ---- projects
files, projects, versions = {}, {}, {}
def project(slug, title, kind='mod', deps=(), vers=(('1.0', '1.21.11'), ('1.0', '26.2'), ('1.1', '26.2'))):
    pid = 'P' + hashlib.md5(slug.encode()).hexdigest()[:7]
    projects[pid] = projects[slug] = dict(id=pid, project_id=pid, slug=slug, title=title, author='tester', description=f'{title}, made for tests', body=f'# {title}\n\nSome **text** about it.', project_type=kind, loaders=['fabric'] if kind in ('mod', 'modpack') else ['minecraft'], icon_url=None, downloads=12345, followers=67, follows=67, updated='2026-12-20T10:00:00Z', categories=['utility'], display_categories=['utility'], gallery=[], client_side='required')
    for n, (v, mc) in enumerate(vers):
        vid = 'V' + hashlib.md5(f'{slug}{v}{mc}'.encode()).hexdigest()[:7]
        data = jar(slug, title, v + '+' + mc) if kind == 'mod' else pack(title, mc) if kind == 'modpack' else zipped(title)
        fn = f'{slug}-{v}+{mc}.' + {'mod': 'jar', 'modpack': 'mrpack'}.get(kind, 'zip'); files[fn] = data
        versions[vid] = dict(id=vid, project_id=pid, name=f'{title} {v}', version_number=v, version_type='release', date_published=f'2026-12-{10 + n}T00:00:00Z', loaders=projects[pid]['loaders'], game_versions=[mc], downloads=5, dependencies=[dict(version_id=None, project_id=projects[d]['id'], dependency_type='required') for d in deps], files=[dict(url=f'{B}/files/{fn}', filename=fn, primary=True, size=len(data), hashes=dict(sha1=hashlib.sha1(data).hexdigest(), sha512=hashlib.sha512(data).hexdigest()))])
def zipped(t): b = io.BytesIO(); z = zipfile.ZipFile(b, 'w'); z.writestr('pack.mcmeta', json.dumps({'pack': {'description': t, 'pack_format': 46}})); z.close(); return b.getvalue()
def pack(t, mc):
    m = next(v for v in versions.values() if v['project_id'] == projects['sodium']['id'] and mc in v['game_versions']); f = m['files'][0]
    b = io.BytesIO(); z = zipfile.ZipFile(b, 'w'); z.writestr('modrinth.index.json', json.dumps(dict(formatVersion=1, game='minecraft', versionId='1', name=t, files=[dict(path='mods/' + f['filename'], hashes=f['hashes'], downloads=[f['url']], fileSize=f['size'])], dependencies={'minecraft': mc, 'fabric-loader': '0.18.4'}))); z.writestr('overrides/config/pack.json', '{"from":"pack"}'); z.close(); return b.getvalue()
for s, t in [('fabric-api', 'Fabric API'), ('sodium', 'Sodium'), ('lithium', 'Lithium'), ('ferrite-core', 'FerriteCore')]: project(s, t)
project('iris', 'Iris', deps=['sodium']); project('only-old', 'Only Old', vers=(('1.0', '1.21.11'),)); project('tiny-pack', 'Tiny Pack', 'modpack'); project('nice-textures', 'Nice Textures', 'resourcepack')
def needy(slug, title, vers): # versions that say what they need: [(version, {id: range})]
    project(slug, title, vers=[(v, '26.2') for v, _ in vers])
    for v, n in vers:
        d = jar(slug, title, v, n); fn = f'{slug}-{v}+26.2.jar'; files[fn] = d
        f = next(x for x in versions.values() if x['files'][0]['filename'] == fn)['files'][0]; f.update(size=len(d), hashes=dict(sha1=hashlib.sha1(d).hexdigest(), sha512=hashlib.sha512(d).hexdigest()))
needy('engine', 'Engine', [('1.0', {}), ('1.1', {}), ('2.0', {})]); needy('shady', 'Shady', [('1.0', {'engine': '1.0.x'}), ('1.5', {'engine': '>=1.1 <2'}), ('2.0', {'engine': '>=3'})])
needy('helper', 'Helper', [('1.0', {})]); needy('menu', 'Menu', [('1.0', {'helper': '>=1.0'})]); needy('hopeless', 'Hopeless', [('1.0', {'nowhere': '*'})])
bz = zipfile.ZipFile(W + '/bad.mrpack', 'w'); bz.writestr('modrinth.index.json', json.dumps(dict(formatVersion=1, game='minecraft', versionId='1', name='Bad Pack', dependencies={'minecraft': '26.2'}, files=[dict(path=f'mods/{n}', hashes=dict(sha1='0', sha512=h), downloads=[f'{B}/files/{n}'], fileSize=len(files[n])) for n, h in (('sodium-1.0+26.2.jar', hashlib.sha512(files['sodium-1.0+26.2.jar']).hexdigest()), ('lithium-1.0+26.2.jar', 'ab' * 64))]))); bz.close()
# ---- releases, signed
key = Ed25519PrivateKey.generate(); spki = base64.b64encode(key.public_key().public_bytes(S.Encoding.DER, S.PublicFormat.SubjectPublicKeyInfo)).decode(); open(W + '/key', 'w').write(spki)
rel = {}
def release(repo, info, file, data):
    info |= dict(file=file, size=len(data), sha256=hashlib.sha256(data).hexdigest()); j = json.dumps(info).encode()
    rel[f'/{repo}/releases/latest/download/update.json'] = j; rel[f'/{repo}/releases/latest/download/update.json.sig'] = base64.b64encode(key.sign(j)); rel[f'/{repo}/releases/download/v{info["version"]}/{file}'] = data
release('competent-client-26.2', dict(version='1.14.13', minecraft='26.2', changes=[]), 'competent-client-1.14.13.jar', jar('competentclient', 'Competent Client', '1.14.13'))
release('competent-client-1.21.11', dict(version='1.14.13', minecraft='1.21.11', changes=[]), 'competent-client-1.14.13-mc1.21.11.jar', jar('competentclient', 'Competent Client', '1.14.13'))
release('competent-launcher', dict(app='competent-launcher', version='9.0.1', changes=[dict(version='9.0.1', date='2027-01-02', lines=['A test'])]), 'Competent-Launcher-9.0.1-setup.exe', b'#!/bin/sh\necho "$@" > ' + (W + '/setup-ran').encode() + b'\n')
# ---- an instance that was there before
_, g = add('My Client', '26.2', 'fabric', '0.18.4', last=now() - 7200)
w(g + '/mods/competent-client-1.14.12.jar', jar('competentclient', 'Competent Client', '1.14.12')); w(g + '/mods/sodium-1.0+26.2.jar', files['sodium-1.0+26.2.jar']); w(g + '/mods/mine.jar', jar('mine', 'Handmade', '3'))
C = g + '/config/competentclient/'
w(C + 'settings.properties', '#x\nmenuTheme=dusk\naccent=fade;100;4F8CFF,FF5C8C\nmenuButtonStyle=outline\nstyle.panel=solid;100;181020\nmotion.hover=lift\nstyle.panel.corner=3\nfps.enabled=true\ncapeChoice=custom/ruby\n')
w(C + 'themes/dusk/theme.json', json.dumps(dict(name='Dusk', type='image', source='picture.png', sound=False, trimStart=0, trimEnd=0))); shutil.copy('pics/dusk.png', C + 'themes/dusk/picture.png')
w(C + 'capes/ruby/cape.json', json.dumps(dict(name='Ruby', type='image', source='picture.png', sound=False, trimStart=0, trimEnd=0))); shutil.copy('pics/red.png', C + 'capes/ruby/picture.png')
w(g + '/options.txt', 'version:4440\nfov:0.5\nkey_key.jump:key.keyboard.space\nresourcePacks:["vanilla"]\nlastServer:\n'); w(g + '/config/sodium-options.json', '{"a":1}')
def nbt(): # {Data: {LevelName, LastPlayed, GameType}}
    s = lambda x: struct.pack('>H', len(x)) + x.encode()
    return gzip.compress(b'\x0a' + s('') + b'\x0a' + s('Data') + b'\x08' + s('LevelName') + s('Old world') + b'\x04' + s('LastPlayed') + struct.pack('>q', now() * 1000) + b'\x03' + s('GameType') + struct.pack('>i', 1) + b'\x00\x00')
w(g + '/saves/Old/level.dat', nbt()); os.makedirs(g + '/screenshots'); shutil.copy('pics/sea.png', g + '/screenshots/a.png')
add('Old Vanilla', '1.8.9', 'vanilla', None)
if PORT in (18130, 18131):
    _, g = add('Broken', '26.2', 'fabric', '0.18.4', last=now() - 90000)
    if PORT == 18130:
        for f in ('engine-2.0+26.2.jar', 'shady-1.0+26.2.jar', 'menu-1.0+26.2.jar', 'hopeless-1.0+26.2.jar'): w(f'{g}/mods/{f}', files[f])
        w(g + '/mods/lithium-1.0+26.2.jar.disabled', files['lithium-1.0+26.2.jar'])
if PORT != 18126: w(W + '/launcher/launcher.json', '{"launcherUpdates": false}')
# ---- the game's own shield
from PIL import Image
sb = io.BytesIO(); Image.new('RGBA', (64, 64), (120, 80, 40, 255)).save(sb, 'PNG'); jb = io.BytesIO(); z = zipfile.ZipFile(jb, 'w'); z.writestr('assets/minecraft/textures/entity/shield/shield_base_nopattern.png', sb.getvalue()); z.close(); w(M + '/meta/versions/26.2/26.2.jar', jb.getvalue())
# ---- the service
class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, d, code=200):
        d = d if isinstance(d, bytes) else json.dumps(d).encode(); self.send_response(code); self.send_header('content-length', str(len(d))); self.end_headers(); self.wfile.write(d)
    def do_POST(self):
        q = json.loads(self.rfile.read(int(self.headers['content-length']))); out = {}
        for h in q['hashes']:
            v = next((v for v in versions.values() if v['files'][0]['hashes']['sha1'] == h), None)
            if v and self.path.endswith('/update'):
                l = [x for x in versions.values() if x['project_id'] == v['project_id'] and set(x['game_versions']) & set(q['game_versions'])]; v = max(l, key=lambda x: x['date_published']) if l else None
            if v: out[h] = v
        self.out(out)
    def do_GET(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}; p = u.path.split('/')[1:]
        if u.path in rel: return self.out(rel[u.path])
        if u.path == '/minecraft/v0/manifest.json': return self.out(dict(versions=[dict(id=v, url=f'{B}/java/{j}') for v, j in (('26.2', 25), ('1.21.11', 21), ('1.8.9', 8))]))
        if p[0] == 'java': return self.out(dict(javaVersion=dict(majorVersion=int(p[1]))))
        if p[0] == 'minecraft': return self.out(dict(id='0' * 31 + '1', name='Tester') if p[-1] == 'Tester' else {})
        if p[0] == 'session': return self.out(dict(id=p[-1], properties=[dict(name='textures', value=base64.b64encode(json.dumps(dict(textures=dict(SKIN=dict(url='http://textures.minecraft.net/texture/abc1', metadata=dict(model='slim')), CAPE=dict(url='http://textures.minecraft.net/texture/abc2')))).encode()).decode())]))
        if p[0] == 'texture': return self.out(open({'abc1': 'pics/myskin.png', 'abc2': 'pics/mycape.png'}[p[1]], 'rb').read())
        if p[0] == 'files': return self.out(files[p[1]])
        if p[0] == 'search':
            f = json.loads(q['facets']); kind = f[0][0].split(':')[1]; l = [x for k, x in projects.items() if k == x['slug'] and x['project_type'] == kind and q.get('query', '').lower() in x['title'].lower()]
            for g in f: l = [x for x in l if not g[0].startswith('versions:') or any(g[0][9:] in v['game_versions'] for v in versions.values() if v['project_id'] == x['id'])]
            return self.out(dict(hits=l, total_hits=len(l)))
        if p[0] == 'projects': return self.out([projects[i] for i in json.loads(q['ids'])])
        if p[0] == 'project' and p[1] in projects:
            if len(p) == 2: return self.out(projects[p[1]])
            return self.out([v for v in versions.values() if v['project_id'] == projects[p[1]]['id'] and ('game_versions' not in q or set(json.loads(q['game_versions'])) & set(v['game_versions'])) and ('loaders' not in q or set(json.loads(q['loaders'])) & set(v['loaders']))])
        if p[0] == 'version': return self.out(versions[p[1]])
        if u.path == '/tag/game_version': return self.out([dict(version=v, version_type='release', date='2026', major=True) for v in ('26.2', '1.21.11', '1.8.9')])
        if u.path == '/tag/category': return self.out([dict(name='utility', project_type='mod')])
        if u.path.endswith('/manifest.json'): return self.out(dict(gameVersions=[dict(id=v, loaders=[]) for v in ('26.2', '1.21.11')] + [dict(id='${modrinth.gameVersion}', loaders=[dict(id='0.18.4', stable=True), dict(id='0.18.3', stable=True)])]))
        print('404', self.path, flush=True); self.out(b'{}', 404)
threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever, daemon=True).start()
# ---- the stand-in for the app
import concurrent.futures, urllib.request
pool = concurrent.futures.ThreadPoolExecutor(8)
def put(g, f):
    u = f['downloads'][0]
    if u.startswith(B): data = files[u.split('/')[-1]]
    else:
        assert u.startswith('https://cdn.modrinth.com/'), u; data = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'launcher-test/0.1'}), timeout=60).read()
    assert hashlib.sha1(data).hexdigest() == f['hashes']['sha1'], f
    p = os.path.normpath(f'{g}/{f["path"]}'); assert p.startswith(g); w(p, data)
shutil.copy(shutil.which('sleep'), W + '/java')
hand = W + '/hand.log'; open(hand, 'w').close(); at = 0
print('ready', flush=True)
while True:
    if os.path.exists(f'app{PORT - 18120}.log') and 'REFUSE' in open(f'app{PORT - 18120}.log', errors='ignore').read() and not os.path.exists(P + '/Broken/refuse'): w(P + '/Broken/refuse', '1')
    time.sleep(.3)
    with open(hand) as f: f.seek(at); lines = f.read().splitlines(); at = f.tell()
    for l in lines:
        print('app got:', l, flush=True)
        if l.startswith('modrinth://launch/instance/'):
            i = unquote(l.split('/')[-1].split('?')[0]); c = db(); path, = c.execute('SELECT path FROM instances WHERE id=?', (i,)).fetchone(); c.execute('UPDATE instances SET last_played=? WHERE id=?', (now(), i)); c.commit(); c.close(); g = f'{P}/{path}'
            def run(g=g):
                time.sleep(1); w(g + '/logs/latest.log', '[12:00:00] [main/INFO]: Loading Minecraft 26.2 with Fabric Loader 0.18.4\n[12:00:01] [Render thread/INFO]: Setting user: Tester\n[12:00:01] [Render thread/WARN]: careful --accessToken, secret123, x\n')
                if os.path.exists(g + '/refuse'): # the loader says no, in a window of its own
                    w(g + '/logs/latest.log', '[12:00:00] [main/INFO]: Loading Minecraft 26.2 with Fabric Loader 0.18.4\n[12:00:00] [main/ERROR]: Incompatible mods found!\nnet.fabricmc.loader.impl.FormattedException: Some of your mods are incompatible with the game or each other!\n')
                    subprocess.Popen(['java', '12'], executable=W + '/java', cwd=g).wait(); return
                x = open(g + '/config/competentclient/settings.properties').read() if os.path.exists(g + '/config/competentclient/settings.properties') else ''
                pr = subprocess.Popen(['java', '9'], executable=W + '/java', cwd=g); time.sleep(4)
                w(g + '/config/competentclient/shields/ingame/shield.json', json.dumps(dict(name='Made in the game', type='image', source='picture.png'))); shutil.copy('pics/blue.png', g + '/config/competentclient/shields/ingame/picture.png')
                w(g + '/config/competentclient/settings.properties', x + 'zoom.enabled=true\n') # changed in the game
                w(g + '/options.txt', open(g + '/options.txt').read().replace('fov:0.5', 'fov:0.9') if os.path.exists(g + '/options.txt') else 'fov:0.9\n'); pr.wait()
            threading.Thread(target=run).start()
        else:
            z = zipfile.ZipFile(l); x = json.loads(z.read('modrinth.index.json')); d = x['dependencies']
            i, g = add(x['name'], d['minecraft'], *next(((l, d[k]) for k, l in (('fabric-loader', 'fabric'), ('forge', 'forge'), ('neoforge', 'neoforge'), ('quilt-loader', 'quilt')) if k in d), ('vanilla', None)), 'pack_installing'); time.sleep(1.5)
            list(pool.map(lambda f: put(g, f), x['files']))
            for n in z.namelist():
                if n.startswith('overrides/') and not n.endswith('/'): w(f'{g}/{n[10:]}', z.read(n))
            c = db(); c.execute("UPDATE instances SET install_stage='installed' WHERE id=?", (i,)); c.commit(); c.close()
