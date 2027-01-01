//! Competent Client itself: for which versions of Minecraft there is one, and its jar in an instance. Every version has a
//! repository of its own. A release only counts with the signature its maker put on it, as in the client's own updater.
use crate::{content, net::{self, Check}, task::Task, util};
use anyhow::{anyhow, bail, Result};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Ed25519, X.509. The other half never leaves the computer that makes the releases.
const KEY: &str = "MCowBQYDK2VwAyEAGmb6m8pXD+7XdnbFLtzypQ82pxA4r9Z9rHidsJJ5rXw=";
pub const OWNER: &str = "Compet3nce-Cloud";

/// GitHub, or a test server.
pub fn releases(repo: &str) -> String {
    #[cfg(feature = "devtest")]
    if let Ok(s) = std::env::var("COMPETENT_TEST_RELEASES") { return format!("{s}/{repo}/releases") }
    format!("https://github.com/{OWNER}/{repo}/releases")
}

fn key() -> String {
    #[cfg(feature = "devtest")]
    if let Ok(s) = std::env::var("COMPETENT_TEST_KEY") { return s }
    KEY.into()
}

/// X.509 is a fixed head of 12 bytes, then the key.
fn public(x: &str) -> Option<VerifyingKey> {
    let b = B64.decode(x).ok()?;
    let raw = b.strip_prefix(&[0x30, 0x2A, 0x30, 5, 6, 3, 0x2B, 0x65, 0x70, 3, 0x21, 0][..])?;
    VerifyingKey::from_bytes(raw.try_into().ok()?).ok()
}

/// What a release says about itself, when its signature is right.
pub fn verify(json: &[u8], sig: &[u8]) -> Result<Value> {
    let broken = || anyhow!("The signature of the update can't be checked");
    let k = public(&key()).ok_or_else(broken)?;
    let s = Signature::from_slice(&B64.decode(std::str::from_utf8(sig)?.trim()).map_err(|_| broken())?).map_err(|_| broken())?;
    k.verify(json, &s).map_err(|_| anyhow!("The update is not signed by the client's maker"))?;
    Ok(serde_json::from_slice(json)?)
}

/// Small files of a repository's newest release; None when there is none.
pub async fn newest(repo: &str) -> Result<Option<Value>> {
    let base = format!("{}/latest/download", releases(repo));
    let get = |f: &'static str| { let u = format!("{base}/{f}"); async move { let r = net::send(net::http().get(&u), &u).await?; anyhow::Ok(r.bytes().await?) } };
    let (j, s) = match tokio::try_join!(get("update.json"), get("update.json.sig")) {
        Ok(x) => x,
        Err(e) if e.is::<net::Missing>() => return Ok(None),
        Err(e) => return Err(e),
    };
    if j.len() > 256 << 10 { bail!("The update's description is broken") }
    Ok(Some(verify(&j, &s)?))
}

static KNOWN: Mutex<Option<HashMap<String, (i64, Option<Value>)>>> = Mutex::new(None);

fn version_word(mc: &str) -> bool { !mc.is_empty() && mc.len() < 20 && mc.bytes().all(|b| b.is_ascii_digit() || b == b'.') }

/// The newest client for a version of Minecraft, or none. Asked at most every ten minutes.
pub async fn release(mc: &str) -> Result<Option<Value>> {
    if !version_word(mc) { return Ok(None) }
    if let Some((t, v)) = KNOWN.lock().unwrap().get_or_insert_with(HashMap::new).get(mc) { if util::now() - t < 600_000 { return Ok(v.clone()) } }
    let v = match newest(&format!("competent-client-{mc}")).await? {
        Some(v) => {
            let (ver, file) = (v["version"].as_str().unwrap_or(""), v["file"].as_str().unwrap_or(""));
            let sum = v["sha256"].as_str().unwrap_or("");
            if v["minecraft"] != mc || util::numbers(ver).is_none() || !(file == format!("competent-client-{ver}.jar") || file == format!("competent-client-{ver}-mc{mc}.jar"))
                || !(1..=200_000_000).contains(&v["size"].as_u64().unwrap_or(0)) || sum.len() != 64 { bail!("The client's release is broken") }
            Some(v)
        }
        None => None,
    };
    KNOWN.lock().unwrap().as_mut().unwrap().insert(mc.into(), (util::now(), v.clone()));
    Ok(v)
}

/// The versions of Minecraft there is a client for.
pub async fn versions() -> Vec<String> {
    let known = || vec!["26.2".to_string(), "1.21.11".to_string()];
    #[cfg(feature = "devtest")]
    if std::env::var("COMPETENT_TEST_RELEASES").is_ok() { return known() }
    let mut v: Vec<String> = match net::cached(&format!("https://api.github.com/users/{OWNER}/repos?per_page=100"), 3600).await {
        Ok(v) => v.as_array().into_iter().flatten().filter_map(|r| r["name"].as_str()?.strip_prefix("competent-client-").filter(|x| version_word(x)).map(str::to_string)).collect(),
        Err(_) => vec![],
    };
    if v.is_empty() { v = known() }
    v.sort_by(|a, b| util::mc_cmp(b, a));
    v
}

/// The client's jar in an instance: {file, version, on}.
pub fn installed(game: &Path) -> Option<Value> {
    let l = fs::read_dir(game.join("mods")).ok()?;
    l.flatten().filter_map(|e| {
        let f = e.file_name().to_string_lossy().to_string();
        let rest = f.to_lowercase().strip_prefix("competent-client-")?.to_string();
        let on = !rest.ends_with(content::OFF);
        let v = rest.trim_end_matches(content::OFF).strip_suffix(".jar")?.split('-').next()?.to_string();
        util::numbers(&v)?;
        Some(json!({"file": f, "version": v, "on": on}))
    }).max_by(|a, b| util::numbers(a["version"].as_str().unwrap()).cmp(&util::numbers(b["version"].as_str().unwrap())))
}

/// Puts the newest client into an instance, in place of an older one. Returns its version.
pub async fn install(t: &Task, game: &Path, mc: &str) -> Result<String> {
    t.status("Looking up Competent Client");
    let r = release(mc).await?.ok_or_else(|| anyhow!("There is no Competent Client for Minecraft {mc} yet"))?;
    let (ver, file) = (r["version"].as_str().unwrap(), r["file"].as_str().unwrap());
    t.status(format!("Downloading Competent Client {ver}"));
    let to = game.join("mods").join(file);
    net::download(t, &format!("{}/download/v{ver}/{file}", releases(&format!("competent-client-{mc}"))), &to,
        &Check { size: r["size"].as_u64(), sha256: r["sha256"].as_str().map(str::to_string), ..Default::default() }, (0.0, 1.0)).await?;
    for p in others(game, file) { util::retry(|| fs::remove_file(&p))? }
    Ok(ver.into())
}

fn others(game: &Path, file: &str) -> Vec<PathBuf> {
    fs::read_dir(game.join("mods")).map(|l| l.flatten().filter(|e| {
        let n = e.file_name().to_string_lossy().to_lowercase();
        n != file.to_lowercase() && n.strip_prefix("competent-client-").is_some_and(|r| r.starts_with(|c: char| c.is_ascii_digit()) && (r.ends_with(".jar") || r.ends_with(".jar.disabled")))
    }).map(|e| e.path()).collect()).unwrap_or_default()
}

pub fn remove(game: &Path) -> Result<()> {
    for p in others(game, "") { util::bin(&p)? }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn jars() {
        let d = std::env::temp_dir().join(format!("cl-{:x}", rand::random::<u32>()));
        fs::create_dir_all(d.join("mods")).unwrap();
        for f in ["competent-client-1.13.2.jar", "competent-client-1.13.11-mc1.21.11.jar.disabled", "competent-client-extra.jar", "sodium.jar"] { fs::write(d.join("mods").join(f), "x").unwrap() }
        let i = installed(&d).unwrap();
        assert_eq!((i["version"].as_str(), i["on"].as_bool()), (Some("1.13.11"), Some(false)));
        assert_eq!(others(&d, "competent-client-1.13.2.jar").len(), 1);
        fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn signatures() { assert!(verify(b"{}", b"AAAA").is_err()); assert!(public(KEY).is_some()) }
}
