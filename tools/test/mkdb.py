import sqlite3,glob,sys,os
db=sys.argv[1]
if os.path.exists(db): os.remove(db)
c=sqlite3.connect(db)
c.execute("PRAGMA foreign_keys=OFF")
bad=0
for f in sorted(glob.glob('/home/user/modrinth-code/packages/app-lib/migrations/*.sql')):
    try: c.executescript(open(f).read())
    except Exception as e: bad+=1; print(os.path.basename(f),e)
c.commit()
for t in ('instances','instance_content_sets','instance_links'):
    print(t,[(r[1],r[2],r[3],r[4]) for r in c.execute(f'PRAGMA table_info({t})')])
