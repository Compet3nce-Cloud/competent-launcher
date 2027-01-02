import sqlite3,glob,sys,os
db=sys.argv[1]
if os.path.exists(db): os.remove(db)
c=sqlite3.connect(db)
c.execute("PRAGMA foreign_keys=OFF")
bad=0
for f in sorted(glob.glob('/home/user/modrinth-code/packages/app-lib/migrations/*.sql')):
    try: c.executescript(open(f).read())
    except Exception as e: bad+=1; print(os.path.basename(f),e)
if not c.execute("SELECT 1 FROM sqlite_master WHERE name='instances'").fetchone(): # without the app's source: only what the launcher reads
    c.executescript("""CREATE TABLE settings(custom_dir TEXT); INSERT INTO settings VALUES(NULL);
    CREATE TABLE instances(id TEXT PRIMARY KEY,path TEXT,applied_content_set_id TEXT,install_stage TEXT,launcher_feature_version TEXT,name TEXT,icon_path TEXT,created INT,modified INT,last_played INT,submitted_time_played INT DEFAULT 0,recent_time_played INT DEFAULT 0);
    CREATE TABLE instance_content_sets(id TEXT PRIMARY KEY,instance_id TEXT,name TEXT,source_kind TEXT,status TEXT,game_version TEXT,loader TEXT,loader_version TEXT,created INT,modified INT);
    CREATE TABLE instance_links(instance_id TEXT,modrinth_project_id TEXT,modrinth_version_id TEXT);""")
if c.execute("SELECT 1 FROM sqlite_master WHERE name='app_metadata'").fetchone(): # an app of today, with the Java for 26.2 only
    c.execute("INSERT OR REPLACE INTO app_metadata(key,value,updated_at) VALUES('app_version','0.25.0',1)"); c.execute("INSERT INTO java_versions VALUES(8,'1.8.0','x86_64',?)", (sys.executable,)); c.execute("INSERT INTO java_versions VALUES(17,'17.0.1','x86_64',?)", (sys.executable,)); c.execute("INSERT INTO java_versions VALUES(25,'25.0.1','x86_64',?)", (sys.executable,))
c.commit()
for t in ('instances','instance_content_sets','instance_links'):
    print(t,[(r[1],r[2],r[3],r[4]) for r in c.execute(f'PRAGMA table_info({t})')])
