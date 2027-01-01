//! The launcher updates itself the way the client does: GitHub's newest release, which only counts with its maker's signature.
//! It looks at once when it starts: the page shows a newer version coming in and starts again with it. Later ones are downloaded in
//! the background and put in when the launcher closes, or at once when asked.
use crate::{client, net::{self, Check}, paths, settings, task, util};
use anyhow::{bail, Result};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::Mutex;

const REPO: &str = "competent-launcher";

static NEW: Mutex<Option<Value>> = Mutex::new(None);

/// {version, changes, ready, progress, tries} of a newer version, or null. tries: how often its setup was started already.
pub fn state() -> Value { NEW.lock().unwrap().clone().unwrap_or(Value::Null) }

fn file_of(v: &Value) -> Result<PathBuf> {
    let ver = v["version"].as_str().unwrap_or("");
    let file = v["file"].as_str().unwrap_or("");
    let sum = v["sha256"].as_str().unwrap_or("");
    if v["app"] != REPO || util::numbers(ver).is_none() || file != format!("Competent-Launcher-{ver}-setup.exe") || sum.len() != 64 || !(1..=300_000_000).contains(&v["size"].as_u64().unwrap_or(0)) { bail!("The update's description is broken") }
    Ok(paths::updates().join(file))
}

fn check_of(v: &Value) -> Check { Check { size: v["size"].as_u64(), sha256: v["sha256"].as_str().map(str::to_string), ..Default::default() } }

fn tries(ver: &str) -> u64 { settings::text("updateTried", "").strip_prefix(&format!("{ver} ")).and_then(|n| n.parse().ok()).unwrap_or(0) }

/// The download goes on: a few times each second the page is told.
fn heard(p: f32) {
    static LAST: Mutex<i64> = Mutex::new(0);
    let mut l = LAST.lock().unwrap();
    if util::now() - *l < 100 { return }
    *l = util::now();
    let s = NEW.lock().unwrap().as_mut().map(|v| { v["progress"] = json!(p); v.clone() });
    if let Some(s) = s { task::emit("update", s) }
}

static LOOKING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Looks for a newer version and, when wanted, downloads it. Returns what state() does.
pub async fn look(get: bool) -> Result<Value> {
    // one at a time: the button may be pressed while it looks by itself
    let _one = LOOKING.lock().await;
    let Some(v) = client::newest(REPO).await? else { return Ok(Value::Null) };
    let ver = v["version"].as_str().unwrap_or("").to_string();
    let to = file_of(&v)?;
    if !util::newer(&ver, net::VERSION) {
        let _ = std::fs::remove_dir_all(paths::updates());
        return Ok(Value::Null);
    }
    let changes: Vec<&Value> = v["changes"].as_array().into_iter().flatten().filter(|c| util::newer(c["version"].as_str().unwrap_or(""), net::VERSION)).collect();
    let mut s = json!({"version": ver, "changes": changes, "ready": to.is_file() && paths::updates().join("update.json").is_file() && net::good(&to, &check_of(&v)), "tries": tries(&ver)});
    *NEW.lock().unwrap() = Some(s.clone());
    if get && s["ready"] != true {
        let url = format!("{}/download/v{ver}/{}", client::releases(REPO), v["file"].as_str().unwrap_or(""));
        task::emit("update", s.clone());
        util::log(&format!("update: getting {ver}"));
        let _ = std::fs::remove_dir_all(paths::updates());
        net::download(&task::with_ear(Some(heard)), &url, &to, &check_of(&v), (0.0, 1.0)).await?;
        util::save_json(&paths::updates().join("update.json"), &v)?;
        s["ready"] = json!(true);
        *NEW.lock().unwrap() = Some(s.clone());
    }
    task::emit("update", s.clone());
    Ok(s)
}

/// Starts the downloaded setup, which waits for nobody: the launcher has to end right after. False when there is none.
pub fn install(again: bool) -> bool {
    let f = paths::updates().join("update.json");
    let Ok(v) = util::load_json::<Value>(&f) else { return false };
    let Ok(exe) = file_of(&v) else { return false };
    if !util::newer(v["version"].as_str().unwrap_or(""), net::VERSION) || !net::good(&exe, &check_of(&v)) { return false }
    // one try for each download: a setup that fails must not come back every time
    let _ = std::fs::remove_file(&f);
    let ver = v["version"].as_str().unwrap_or("");
    let n = tries(ver) + 1;
    let _ = settings::set("updateTried", json!(format!("{ver} {n}")));
    let mut c = std::process::Command::new(&exe);
    c.args(["/S", "/UPDATE"]);
    if again { c.arg("/R"); }
    let r = c.spawn();
    util::log(&format!("update: setup of {ver}, try {n}: {}", r.as_ref().map(|_| "started".to_string()).unwrap_or_else(|e| e.to_string())));
    r.is_ok()
}

/// At once, and then every half an hour while the launcher is open.
pub fn start() {
    if !cfg!(windows) && !cfg!(feature = "devtest") { return }
    tauri::async_runtime::spawn(async {
        let mut failed = 0;
        loop {
            let mut next = 1800;
            if settings::flag("launcherUpdates", true) {
                match look(true).await {
                    Ok(_) => failed = 0,
                    // the connection may only be coming up
                    Err(e) => { util::log(&format!("update: {}", task::text(&e))); failed += 1; if failed < 5 { next = 20 * failed } }
                }
            }
            tokio::time::sleep(std::time::Duration::from_secs(next)).await;
        }
    });
}
