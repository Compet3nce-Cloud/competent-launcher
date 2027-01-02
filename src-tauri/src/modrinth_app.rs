//! The Modrinth App starts the game, with the account that is signed in there.
//!
//! What is used of it is what it offers to others: opening a .mrpack makes an instance, and the address
//! modrinth://launch/instance/<id> (the one in its own desktop shortcuts) starts one. Of its database only the tables that list
//! its instances are read, and one thing is written: a new instance is added to that list, so that the app doesn't have to be
//! opened for it. What is there is never changed, and accounts are never looked at.
use crate::{background, paths, settings, util};
use anyhow::{bail, Context, Result};
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    /// Name of its folder in profiles/.
    pub path: String,
    pub name: String,
    pub mc: String,
    pub loader: String,
    pub loader_version: String,
    pub icon: Option<String>,
    pub created: i64,
    pub last_played: i64,
    /// Seconds.
    pub played: i64,
    pub stage: String,
    /// The Modrinth project and version of the modpack it was made from.
    pub project: Option<String>,
    pub version: Option<String>,
}

/// Where the app keeps its settings and database.
pub fn home() -> PathBuf {
    let own = settings::text("modrinthFolder", "");
    if !own.is_empty() { return PathBuf::from(own) }
    if let Some(p) = std::env::var_os("THESEUS_CONFIG_DIR") { return PathBuf::from(p) }
    paths::roaming().join("ModrinthApp")
}

fn database() -> Result<Connection> {
    let f = home().join("app.db");
    if !f.is_file() { bail!("The Modrinth App has not been used on this computer yet") }
    let c = Connection::open_with_flags(&f, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX).context("The list of the Modrinth App can't be opened")?;
    c.busy_timeout(std::time::Duration::from_secs(4))?;
    Ok(c)
}

fn has(c: &Connection, table: &str) -> bool {
    c.query_row("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?1", [table], |_| Ok(())).is_ok()
}

/// The folder with profiles/ and meta/ in it: the app lets people move it.
fn data_of(c: &Connection) -> PathBuf {
    c.query_row("SELECT custom_dir FROM settings", [], |r| r.get::<_, Option<String>>(0)).ok().flatten().filter(|s| !s.is_empty()).map(PathBuf::from).unwrap_or_else(home)
}

pub fn data() -> PathBuf { database().map(|c| data_of(&c)).unwrap_or_else(|_| home()) }
pub fn profiles() -> PathBuf { data().join("profiles") }

fn ms(v: Option<i64>) -> i64 {
    // kept in seconds by some versions and in milliseconds by others
    match v.unwrap_or(0) { s if s > 0 && s < 100_000_000_000 => s * 1000, m => m }
}

/// Every instance of the app, and the folder they are in.
pub fn list() -> Result<(PathBuf, Vec<Entry>)> {
    let c = database()?;
    let dir = data_of(&c).join("profiles");
    let row = |r: &rusqlite::Row| -> rusqlite::Result<Entry> {
        Ok(Entry {
            id: r.get(0)?,
            path: r.get(1)?,
            name: r.get(2)?,
            mc: r.get::<_, Option<String>>(3)?.unwrap_or_default(),
            loader: loader(&r.get::<_, Option<String>>(4)?.unwrap_or_default()),
            loader_version: r.get::<_, Option<String>>(5)?.unwrap_or_default(),
            icon: r.get(6)?,
            created: ms(r.get(7)?),
            last_played: ms(r.get(8)?),
            played: r.get::<_, Option<i64>>(9)?.unwrap_or(0),
            stage: r.get(10)?,
            project: r.get(11)?,
            version: r.get(12)?,
        })
    };
    let sql = if has(&c, "instances") && has(&c, "instance_content_sets") {
        "SELECT i.id, i.path, i.name, s.game_version, s.loader, s.loader_version, i.icon_path, i.created, i.last_played,
            i.submitted_time_played + i.recent_time_played, i.install_stage, l.modrinth_project_id, l.modrinth_version_id
         FROM instances i LEFT JOIN instance_content_sets s ON s.id = i.applied_content_set_id LEFT JOIN instance_links l ON l.instance_id = i.id"
    } else if has(&c, "profiles") {
        "SELECT path, path, name, game_version, mod_loader, mod_loader_version, icon_path, created, last_played,
            submitted_time_played + recent_time_played, install_stage, linked_project_id, linked_version_id FROM profiles"
    } else {
        bail!("This version of the Modrinth App keeps its list in a way the launcher doesn't know yet")
    };
    let mut q = c.prepare(sql).context("The list of the Modrinth App can't be read")?;
    let list = q.query_map([], row)?.collect::<rusqlite::Result<Vec<_>>>().context("The list of the Modrinth App can't be read")?;
    Ok((dir, list))
}

/// The first version whose start fetches the files of Minecraft that are missing, and whose list looks as it is written here.
const ADDS: [u32; 3] = [0, 23, 0];

/// Whether an instance for this Java can be put into the app's list. If not, the app has to make it itself, from a pack.
pub fn takes(java: u32) -> bool {
    let ask = || -> Result<bool> {
        let c = database()?;
        let v: String = c.query_row("SELECT value FROM app_metadata WHERE key = 'app_version'", [], |r| r.get(0))?;
        if util::numbers(&v).is_none_or(|n| n < ADDS) { return Ok(false) }
        for t in ["instances", "instance_content_sets", "instance_links", "instance_launch_overrides", "instance_sync_preferences", "sync_feature_settings"] { if !has(&c, t) { return Ok(false) } }
        // Java comes with the first instance that the app makes for it
        let path: String = c.query_row("SELECT path FROM java_versions WHERE major_version = ?1", [java], |r| r.get(0))?;
        Ok(Path::new(&path).is_file())
    };
    ask().unwrap_or(false)
}

pub struct New<'a> {
    pub path: &'a str,
    pub name: &'a str,
    pub mc: &'a str,
    pub loader: &'a str,
    pub loader_version: &'a str,
    /// The modpack on Modrinth it was made from: project and version.
    pub pack: Option<(&'a str, &'a str)>,
    /// A command in front of Java, for a version of one's own (custom.rs).
    pub wrapper: Option<String>,
}

/// A name for the folder of a new instance, as the app would choose it, that is neither in its list nor on the disk.
pub fn free(name: &str) -> Result<String> {
    let (dir, list) = list()?;
    let base: String = name.chars().map(|c| if c.is_control() || "/\\?*:'\"|<>!".contains(c) { '_' } else { c }).collect();
    let base = base.trim().trim_end_matches(['.', ' ']);
    let low = base.to_lowercase();
    let device = matches!(low.split('.').next().unwrap_or(""), "con" | "prn" | "aux" | "nul") || low.len() == 4 && (low.starts_with("com") || low.starts_with("lpt"));
    let base = if base.is_empty() || device { format!("Instance {base}").trim().to_string() } else { base.to_string() };
    let taken = |n: &str| dir.join(n).exists() || list.iter().any(|e| e.path.eq_ignore_ascii_case(n));
    Ok(if taken(&base) { (1..).map(|i| format!("{base} ({i})")).find(|n| !taken(n)).unwrap() } else { base })
}

/// Puts an instance into the app's list, all of it or nothing. Its folder is there by then. The same as the app's own create_instance.
pub fn add(n: &New) -> Result<()> {
    let f = home().join("app.db");
    let mut c = Connection::open_with_flags(&f, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX).context("The list of the Modrinth App can't be opened")?;
    c.busy_timeout(std::time::Duration::from_secs(15))?;
    c.pragma_update(None, "foreign_keys", true)?;
    let t = c.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let uuid = || { let mut b: [u8; 16] = rand::random(); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; let h = util::hex(&b); format!("{}-{}-{}-{}-{}", &h[..8], &h[8..12], &h[12..16], &h[16..20], &h[20..]) };
    let (id, set, now) = (format!("local:{}", uuid()), format!("content-set:{}", uuid()), util::now() / 1000);
    let kind = if n.pack.is_some() { "modrinth_modpack" } else { "local" };
    t.execute("INSERT INTO instances (id, path, applied_content_set_id, install_stage, launcher_feature_version, update_channel, name, created, modified, submitted_time_played, recent_time_played)
        VALUES (?1, ?2, ?3, 'installed', 'migrated_launch_hooks', 'release', ?4, ?5, ?5, 0, 0)", rusqlite::params![id, n.path, set, n.name, now])?;
    t.execute("INSERT INTO instance_sync_preferences (instance_id, feature, enabled) SELECT ?1, feature, new_instance_default FROM sync_feature_settings", [&id])?;
    t.execute("INSERT INTO instance_content_sets (id, instance_id, name, source_kind, status, game_version, loader, loader_version, created, modified) VALUES (?1, ?2, 'Default', ?3, 'available', ?4, ?5, ?6, ?7, ?7)",
        rusqlite::params![set, id, kind, n.mc, n.loader, Some(n.loader_version).filter(|v| !v.is_empty()), now])?;
    t.execute("INSERT INTO instance_links (instance_id, link_kind, modrinth_project_id, modrinth_version_id) VALUES (?1, ?2, ?3, ?4)", rusqlite::params![id, if n.pack.is_some() { kind } else { "unmanaged" }, n.pack.map(|p| p.0), n.pack.map(|p| p.1)])?;
    t.execute("INSERT INTO instance_launch_overrides (instance_id, overrides) VALUES (?1, jsonb(?2))", rusqlite::params![id, serde_json::json!({"hooks": n.wrapper.as_ref().map(|w| serde_json::json!({"wrapper": w})).unwrap_or(serde_json::json!({}))}).to_string()])?;
    t.commit().context("The instance could not be added to the list of the Modrinth App")
}

/// Tells the app where the program in front of Java is now. Only for an instance with a version of one's own, and only when it moved.
pub fn set_wrapper(id: &str, w: &str) -> Result<()> {
    let f = home().join("app.db");
    let c = Connection::open_with_flags(&f, OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NO_MUTEX).context("The list of the Modrinth App can't be opened")?;
    c.busy_timeout(std::time::Duration::from_secs(15))?;
    c.execute("UPDATE instance_launch_overrides SET overrides = jsonb_set(overrides, '$.hooks.wrapper', ?2) WHERE instance_id = ?1 AND json_extract(overrides, '$.hooks.wrapper') IS NOT ?2", [id, w])?;
    let now: Option<String> = c.query_row("SELECT json_extract(overrides, '$.hooks.wrapper') FROM instance_launch_overrides WHERE instance_id = ?1", [id], |r| r.get(0)).context("The Modrinth App doesn't know this instance")?;
    if now.as_deref() != Some(w) { bail!("The Modrinth App could not be told how to start this version") }
    Ok(())
}

/// The loader's name as Modrinth writes it in searches.
fn loader(s: &str) -> String {
    match s { "" => "vanilla", "neo" => "neoforge", x => x }.to_string()
}

/// The program itself, so that a file goes to it and not to another launcher that also opens .mrpack files.
pub fn program() -> Option<PathBuf> {
    let own = settings::text("modrinthProgram", "");
    if !own.is_empty() && Path::new(&own).is_file() { return Some(PathBuf::from(own)) }
    #[cfg(windows)]
    {
        let mut tries = vec![];
        for key in ["Software\\Classes\\modrinth\\shell\\open\\command"] {
            for root in [windows_sys::Win32::System::Registry::HKEY_CURRENT_USER, windows_sys::Win32::System::Registry::HKEY_LOCAL_MACHINE] {
                if let Some(s) = registry(root, key) {
                    // "C:\...\Modrinth App.exe" "%1"
                    let s = s.trim();
                    let exe = if let Some(r) = s.strip_prefix('"') { r.split('"').next().unwrap_or("").to_string() } else { s.split(".exe").next().map(|x| format!("{x}.exe")).unwrap_or_default() };
                    if exe.to_lowercase().contains("modrinth") { tries.push(PathBuf::from(exe)) }
                }
            }
        }
        for v in ["LOCALAPPDATA", "ProgramFiles"] {
            if let Some(d) = std::env::var_os(v) {
                tries.push(PathBuf::from(&d).join("Modrinth App").join("Modrinth App.exe"));
                tries.push(PathBuf::from(&d).join("Programs").join("Modrinth App").join("Modrinth App.exe"));
            }
        }
        return tries.into_iter().find(|p| p.is_file());
    }
    #[cfg(not(windows))]
    {
        std::env::split_paths(&std::env::var_os("PATH")?).flat_map(|d| [d.join("ModrinthApp"), d.join("modrinth-app")]).find(|p| p.is_file())
    }
}

#[cfg(windows)]
fn registry(root: windows_sys::Win32::System::Registry::HKEY, key: &str) -> Option<String> {
    use windows_sys::Win32::System::Registry::{RegGetValueW, RRF_RT_REG_SZ};
    let wide: Vec<u16> = key.encode_utf16().chain([0]).collect();
    let mut buf = [0u16; 1024];
    let mut size = (buf.len() * 2) as u32;
    let r = unsafe { RegGetValueW(root, wide.as_ptr(), std::ptr::null(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut size) };
    (r == 0).then(|| String::from_utf16_lossy(&buf[..(size as usize / 2).saturating_sub(1)]))
}

/// Hands something to the app: it starts when it is not running, otherwise the running one gets it.
fn hand(what: &str) -> Result<()> {
    #[cfg(feature = "devtest")]
    if let Some(log) = std::env::var_os("COMPETENT_TEST_HAND") {
        use std::io::Write;
        writeln!(std::fs::File::options().create(true).append(true).open(log)?, "{what}")?;
        return Ok(());
    }
    match program() {
        Some(exe) => {
            let mut c = std::process::Command::new(&exe);
            c.arg(what);
            if let Some(d) = exe.parent() { c.current_dir(d); }
            c.spawn().with_context(|| format!("{} could not be started", exe.display()))?;
            Ok(())
        }
        None if what.starts_with("modrinth:") => open::that_detached(what).context("The Modrinth App was not found. Install it from modrinth.com/app"),
        None => bail!("The Modrinth App was not found. Install it from modrinth.com/app, or pick it in Settings > Game"),
    }
}

/// Starts an instance, and when asked goes straight to a world or server.
pub fn play(id: &str, world: Option<&str>, server: Option<&str>) -> Result<()> {
    // the query is written as in a form, the id as in an address
    let id: String = id.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect();
    let mut link = format!("modrinth://launch/instance/{id}");
    let query = |k: &str, v: &str| url::form_urlencoded::Serializer::new(String::new()).append_pair(k, v).finish();
    if let Some(s) = server { link += &format!("?{}", query("server", s)) } else if let Some(w) = world { link += &format!("?{}", query("singleplayer_world", w)) }
    if settings::flag("modrinthHidden", true) { if let Some(exe) = program() { background::before(&exe) } }
    hand(&link).inspect_err(|_| background::give_back())
}

pub fn open_pack(file: &Path) -> Result<()> { hand(&file.to_string_lossy()) }

pub fn show() -> Result<()> {
    match program() {
        // a hidden one doesn't show itself when it is started again
        Some(exe) if background::show(&exe) => Ok(()),
        Some(exe) => { std::process::Command::new(&exe).spawn()?; Ok(()) }
        None => bail!("The Modrinth App was not found. Install it from modrinth.com/app"),
    }
}

/// The game's own jar for a version, when the app has downloaded it.
pub fn game_jar(mc: &str) -> Option<PathBuf> {
    let dir = data().join("meta").join("versions");
    let plain = dir.join(mc).join(format!("{mc}.jar"));
    if plain.is_file() { return Some(plain) }
    // with a loader the folder is called <version>-<loader version>
    util::subfolders(&dir).into_iter().filter(|n| n.starts_with(&format!("{mc}-"))).map(|n| dir.join(&n).join(format!("{n}.jar"))).find(|p| p.is_file())
}
