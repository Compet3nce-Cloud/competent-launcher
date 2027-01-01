//! How the player looks to everybody: the skin and cape of the account. The launcher doesn't know the account; the game writes its
//! name into the log, and Mojang tells everybody what a player of that name wears.
use crate::{instances, library, net::{self, Check}, paths, task, util};
use anyhow::{anyhow, Result};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use serde_json::{json, Value};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

fn valid(n: &str) -> bool { (1..=25).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') }

/// The line is at the start of the log: "[Render thread/INFO]: Setting user: Name".
fn name_in(log: &Path) -> Option<String> {
    let mut b = vec![];
    fs::File::open(log).ok()?.take(1 << 20).read_to_end(&mut b).ok()?;
    let s = String::from_utf8_lossy(&b);
    let n = s.lines().find_map(|l| l.split_once("Setting user: "))?.1.trim().to_string();
    valid(&n).then_some(n)
}

/// Who played last, in any instance.
fn name() -> Option<String> {
    let mut l: Vec<PathBuf> = instances::list().ok()?.iter().filter_map(|i| i.game()).map(|g| g.join("logs").join("latest.log")).filter(|p| p.is_file()).collect();
    l.sort_by_key(|p| -util::mtime(p));
    l.iter().find_map(|p| name_in(p))
}

fn mojang(host: &str) -> String {
    #[cfg(feature = "devtest")]
    if let Ok(s) = std::env::var("COMPETENT_TEST_API") { return s }
    format!("https://{host}")
}

/// A texture of Mojang's. They say http, and give the same by https.
async fn texture(v: &Value) -> Result<Option<PathBuf>> {
    let Some(u) = v["url"].as_str() else { return Ok(None) };
    let id = u.rsplit('/').next().unwrap_or("");
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric()) { return Err(anyhow!("Unexpected answer of Mojang")) }
    let to = paths::cache().join("account").join(format!("{id}.png"));
    if !to.is_file() {
        net::download(&task::silent(), &format!("{}/texture/{id}", mojang("textures.minecraft.net")), &to, &Check::default(), (0.0, 0.0)).await?;
        if image::open(&to).is_err() { let _ = fs::remove_file(&to); return Err(anyhow!("The skin can't be read")) }
    }
    Ok(Some(to))
}

/// {name, skin, slim, cape}; null when nobody has played yet.
pub async fn look() -> Result<Value> {
    let Some(name) = task::blocking(|| Ok(name())).await? else { return Ok(Value::Null) };
    let id = net::cached(&format!("{}/minecraft/profile/lookup/name/{name}", mojang("api.minecraftservices.com")), 7 * 86_400).await?;
    let id = id["id"].as_str().filter(|i| i.len() == 32 && i.bytes().all(|b| b.is_ascii_hexdigit())).ok_or_else(|| anyhow!("Unexpected answer of Mojang"))?.to_string();
    // Mojang answers about the same player once a minute
    let p = net::cached(&format!("{}/session/minecraft/profile/{id}", mojang("sessionserver.mojang.com")), 120).await?;
    let t = p["properties"].as_array().and_then(|l| l.iter().find(|x| x["name"] == "textures")).and_then(|x| x["value"].as_str()).ok_or_else(|| anyhow!("Unexpected answer of Mojang"))?;
    let t: Value = serde_json::from_slice(&B64.decode(t)?)?;
    let t = &t["textures"];
    let skin = texture(&t["SKIN"]).await?;
    let slim = match &skin { Some(s) => t["SKIN"]["metadata"]["model"] == "slim" || t["SKIN"]["metadata"].is_null() && library::looks_slim(s).unwrap_or(false), None => false };
    Ok(json!({"name": name, "skin": skin, "slim": slim, "cape": texture(&t["CAPE"]).await.unwrap_or(None)}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names() {
        let f = std::env::temp_dir().join(format!("cl-{:x}.log", rand::random::<u32>()));
        fs::write(&f, "[1] [main/INFO]: Loading\n[2] [Render thread/INFO]: Setting user: Some_One1\r\n[3] chat: Setting user: Other\n").unwrap();
        assert_eq!(name_in(&f).as_deref(), Some("Some_One1"));
        fs::write(&f, "Setting user: ../x\n").unwrap();
        assert_eq!(name_in(&f), None);
        fs::remove_file(f).unwrap();
    }
}
