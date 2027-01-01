//! Only in test builds: does what the Modrinth App would do, in a database and a folder made for the test.
use crate::{instances, modrinth::Version, modrinth_app, net, paths, task, util};
use anyhow::{anyhow, bail, Result};
use rusqlite::{params, Connection};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub fn start() {
    let (Some(log), Some(_)) = (std::env::var_os("COMPETENT_TEST_HAND").map(PathBuf::from), std::env::var_os("COMPETENT_TEST_STANDIN")) else { return };
    tauri::async_runtime::spawn(async move {
        let mut at = 0;
        loop {
            tokio::time::sleep(Duration::from_millis(300)).await;
            let s = std::fs::read_to_string(&log).unwrap_or_default();
            for l in s.lines().skip(at) { at += 1; if let Err(e) = got(l).await { crate::test_say(format!("FAIL stand-in {e:#}")) } }
        }
    });
}

async fn got(l: &str) -> Result<()> {
    let home = modrinth_app::home();
    if !home.to_string_lossy().contains("test") { bail!("only for a test folder") }
    let db = || Connection::open(home.join("app.db"));
    let now = util::now() / 1000;
    if let Some(r) = l.strip_prefix("modrinth://launch/instance/") {
        let id = r.split('?').next().unwrap_or("");
        let c = db()?;
        let path: String = c.query_row("SELECT path FROM instances WHERE id=?1", [id], |r| r.get(0))?;
        c.execute("UPDATE instances SET last_played=?1 WHERE id=?2", params![now, id])?;
        let g = home.join("profiles").join(path);
        util::write(&g.join("logs").join("latest.log"), b"[12:00:00] [main/INFO]: Loading Minecraft 26.2 with Fabric Loader 0.20.1\n[12:00:01] [Render thread/WARN]: careful --accessToken, secret123, x\n")?;
        let mut j = std::process::Command::new(std::env::var_os("COMPETENT_TEST_JAVA").ok_or_else(|| anyhow!("no java"))?);
        j.arg(std::env::var_os("COMPETENT_TEST_SLEEP").unwrap_or_default()).current_dir(&g).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
        #[cfg(windows)]
        { use std::os::windows::process::CommandExt; j.creation_flags(0x0800_0000); }
        let mut j = j.spawn()?;
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(5));
            // changed in the game
            let f = paths::client_dir(&g).join("settings.properties");
            let s = std::fs::read_to_string(&f).unwrap_or_default();
            let _ = util::write(&f, (s + "zoom.enabled=true\n").as_bytes());
            let _ = j.wait();
        });
        return Ok(());
    }
    let x = instances::pack_index(Path::new(l))?;
    let d = &x["dependencies"];
    let name = x["name"].as_str().unwrap_or("Pack").to_string();
    let mut path = name.clone();
    for n in 2.. { if !home.join("profiles").join(&path).exists() { break } path = format!("{name} ({n})"); }
    let g = home.join("profiles").join(&path);
    std::fs::create_dir_all(&g)?;
    let id = format!("{:032x}", rand::random::<u128>());
    db()?.execute("INSERT INTO instances(id,path,applied_content_set_id,install_stage,launcher_feature_version,name,created,modified) VALUES(?1,?2,?1,'pack_installing','x',?3,?4,?4)", params![id, path, name, now])?;
    db()?.execute("INSERT INTO instance_content_sets(id,instance_id,name,source_kind,status,game_version,loader,loader_version,created,modified) VALUES(?1,?1,'x','local','available',?2,?3,?4,?5,?5)",
        params![id, d["minecraft"].as_str(), if d["fabric-loader"].is_string() { "fabric" } else { "vanilla" }, d["fabric-loader"].as_str(), now])?;
    let t = task::silent();
    for f in x["files"].as_array().into_iter().flatten() {
        let v: Version = serde_json::from_value(serde_json::json!({"id": "", "project_id": "", "files": [{"url": f["downloads"][0], "filename": "x.jar", "hashes": f["hashes"], "size": f["fileSize"]}]}))?;
        let (u, to) = (v.file()?, paths::inside(&g, f["path"].as_str().unwrap_or("")).ok_or_else(|| anyhow!("bad path"))?);
        net::download(&t, &u.url, &to, &u.check(), (0.0, 0.0)).await?;
    }
    let mut z = zip::ZipArchive::new(std::fs::File::open(l)?)?;
    for i in 0..z.len() {
        let mut e = z.by_index(i)?;
        let Some(r) = e.name().strip_prefix("overrides/").filter(|r| !r.ends_with('/')).map(str::to_string) else { continue };
        let mut b = vec![];
        e.read_to_end(&mut b)?;
        if let Some(p) = paths::inside(&g, &r) { util::write(&p, &b)? }
    }
    db()?.execute("UPDATE instances SET install_stage='installed' WHERE id=?1", [&id])?;
    Ok(())
}
