//! Mods, resource packs, shaders and data packs in an instance.
use crate::{modrinth::{self, Version}, net, paths, task::Task, util};
use anyhow::{anyhow, bail, Result};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// The folder a kind of content belongs in. Data packs belong to a world.
pub fn folder(game: &Path, kind: &str, world: Option<&str>) -> Result<PathBuf> {
    Ok(match kind {
        "mod" => game.join("mods"),
        "resourcepack" => game.join("resourcepacks"),
        "shader" => game.join("shaderpacks"),
        "datapack" => match world {
            Some(w) if paths::plain(w) => game.join("saves").join(w).join("datapacks"),
            _ => bail!("Pick a world for the data pack"),
        },
        _ => bail!("Unknown kind of content"),
    })
}

fn ending(kind: &str) -> &'static str { if kind == "mod" { ".jar" } else { ".zip" } }

pub const OFF: &str = ".disabled";

static KNOWN: Mutex<Option<HashMap<String, Value>>> = Mutex::new(None);

/// What is in the folder: [{file, name, version, description, mod, icon, on, size, time, sha1}]
pub fn list(game: &Path, kind: &str, world: Option<&str>) -> Result<Vec<Value>> {
    let dir = folder(game, kind, world)?;
    let Ok(files) = fs::read_dir(&dir) else { return Ok(vec![]) };
    let mut todo = vec![];
    for e in files.flatten() {
        let file = e.file_name().to_string_lossy().to_string();
        let low = file.to_lowercase();
        let on = !low.ends_with(OFF);
        let plain = low.trim_end_matches(OFF);
        let p = e.path();
        let is_dir = p.is_dir();
        if is_dir {
            let marker = if kind == "shader" { "shaders" } else { "pack.mcmeta" };
            if kind == "mod" || !p.join(marker).exists() { continue }
        } else if !plain.ends_with(ending(kind)) || !p.is_file() { continue }
        todo.push((p, file, on, is_dir));
    }
    // the first look into a big pack reads every file: a few at once
    let next = std::sync::atomic::AtomicUsize::new(0);
    let out = Mutex::new(Vec::with_capacity(todo.len()));
    let work = || while let Some((p, file, on, is_dir)) = todo.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
        let v = read(p, file, *on, *is_dir, kind);
        out.lock().unwrap().push(v);
    };
    let n = if todo.len() < 8 { 1 } else { std::thread::available_parallelism().map(|n| n.get() / 2).unwrap_or(2).clamp(2, 6) };
    std::thread::scope(|s| { for _ in 1..n { s.spawn(work); } work() });
    let mut out = out.into_inner().unwrap();
    out.sort_by_key(|v| v["name"].as_str().unwrap_or("").to_lowercase());
    save_known();
    Ok(out)
}

fn known_file() -> PathBuf { paths::cache().join("content.json") }

fn save_known() {
    if let Some(k) = KNOWN.lock().unwrap().as_ref() {
        let f = known_file();
        // only when there is something new in it
        let n = k.len().to_string();
        if fs::read_to_string(f.with_extension("count")).is_ok_and(|s| s == n) { return }
        let _ = util::save_json(&f, k);
        let _ = util::write(&f.with_extension("count"), n.as_bytes());
    }
}

fn read(p: &Path, file: &str, on: bool, is_dir: bool, kind: &str) -> Value {
    let size = if is_dir { util::size_of(p) } else { fs::metadata(p).map(|m| m.len()).unwrap_or(0) };
    let time = util::mtime(p);
    let bare = if on { file } else { &file[..file.len() - OFF.len()] };
    let key = format!("{}|{size}|{time}", p.parent().unwrap_or(p).join(bare).display());
    let known = KNOWN.lock().unwrap().get_or_insert_with(|| util::load_json(&known_file()).unwrap_or_default()).get(&key).cloned();
    let mut v = known.unwrap_or_else(|| {
        let mut v = json!({"name": bare.trim_end_matches(".jar").trim_end_matches(".zip"), "version": "", "description": "", "mod": null, "icon": null, "sha1": null});
        if !is_dir {
            if let Ok(h) = util::sha1_file(p) {
                let _ = inspect(p, kind, &h, &mut v);
                v["sha1"] = json!(h);
            }
        } else if p.join("pack.png").is_file() {
            v["icon"] = json!(p.join("pack.png"));
        }
        KNOWN.lock().unwrap().as_mut().unwrap().insert(key, v.clone());
        v
    });
    v["file"] = json!(file);
    v["on"] = json!(on);
    v["size"] = json!(size);
    v["time"] = json!(time);
    v["folder"] = json!(is_dir);
    v
}

fn text(z: &mut zip::ZipArchive<fs::File>, name: &str) -> Option<String> {
    let f = z.by_name(name).ok()?;
    if f.size() > 1 << 20 { return None }
    let mut b = Vec::new();
    f.take(1 << 20).read_to_end(&mut b).ok()?;
    Some(String::from_utf8_lossy(&b).trim_start_matches('\u{feff}').to_string())
}

/// JSON as some mods write it: with line breaks inside texts.
pub fn loose(s: &str) -> Option<Value> {
    if let Ok(v) = serde_json::from_str(s) { return Some(v) }
    let (mut out, mut inside, mut esc) = (String::new(), false, false);
    for c in s.chars() {
        if inside && !esc && c < ' ' { out.push(' '); continue }
        if c == '"' && !esc { inside = !inside }
        esc = inside && c == '\\' && !esc;
        out.push(c);
    }
    serde_json::from_str(&out).ok()
}

/// One value of a .toml, as far as mods use it: key="text" or '''text''' after [[mods]].
fn toml(s: &str, key: &str) -> Option<String> {
    let at = s.find("[[mods]]")?;
    for (i, l) in s[at..].lines().enumerate() {
        if i > 0 && l.trim_start().starts_with("[[") { break }
        let Some((k, v)) = l.split_once('=') else { continue };
        if k.trim() != key { continue }
        let v = v.trim();
        for q in ["'''", "\"\"\"", "\"", "'"] {
            if let Some(r) = v.strip_prefix(q) { return Some(r.split(q).next().unwrap_or("").trim().to_string()) }
        }
    }
    None
}

fn plain_text(v: &Value) -> String {
    match v {
        Value::String(s) => {
            let mut out = String::new();
            let mut skip = false;
            for c in s.chars() {
                if skip { skip = false } else if c == '§' { skip = true } else { out.push(c) }
            }
            out
        }
        Value::Array(a) => a.iter().map(plain_text).collect(),
        Value::Object(o) => format!("{}{}", o.get("text").or(o.get("fallback")).map(plain_text).unwrap_or_default(), o.get("extra").map(plain_text).unwrap_or_default()),
        _ => String::new(),
    }
}

fn inspect(p: &Path, kind: &str, sha1: &str, v: &mut Value) -> Result<()> {
    let mut z = zip::ZipArchive::new(fs::File::open(p)?)?;
    let mut icon: Option<String> = None;
    if kind == "mod" {
        if let Some(j) = text(&mut z, "fabric.mod.json").or_else(|| text(&mut z, "quilt.mod.json")).and_then(|s| loose(&s)) {
            let q = &j["quilt_loader"];
            let m = if q.is_object() { &q["metadata"] } else { &j };
            let id = if q.is_object() { &q["id"] } else { &j["id"] };
            v["mod"] = id.clone();
            v["version"] = if q.is_object() { q["version"].clone() } else { j["version"].clone() };
            if let Some(n) = m["name"].as_str().or(id.as_str()) { v["name"] = json!(n) }
            v["description"] = json!(m["description"].as_str().unwrap_or(""));
            icon = match &m["icon"] {
                Value::String(s) => Some(s.clone()),
                Value::Object(o) => o.iter().max_by_key(|(k, _)| k.parse::<u32>().unwrap_or(0)).and_then(|(_, x)| x.as_str().map(str::to_string)),
                _ => None,
            };
        } else if let Some(t) = text(&mut z, "META-INF/neoforge.mods.toml").or_else(|| text(&mut z, "META-INF/mods.toml")) {
            v["mod"] = json!(toml(&t, "modId"));
            if let Some(n) = toml(&t, "displayName") { v["name"] = json!(n) }
            let mut ver = toml(&t, "version").unwrap_or_default();
            if ver.contains("${") { ver = text(&mut z, "META-INF/MANIFEST.MF").and_then(|m| m.lines().find_map(|l| l.strip_prefix("Implementation-Version:").map(|x| x.trim().to_string()))).unwrap_or_default() }
            v["version"] = json!(ver);
            v["description"] = json!(toml(&t, "description").unwrap_or_default());
            icon = toml(&t, "logoFile").or_else(|| t.lines().find_map(|l| l.trim().strip_prefix("logoFile").map(|r| r.trim_matches(|c: char| c == '=' || c == '"' || c.is_whitespace()).to_string())));
        }
    } else {
        if let Some(j) = text(&mut z, "pack.mcmeta").and_then(|s| loose(&s)) { v["description"] = json!(plain_text(&j["pack"]["description"])) }
        icon = Some("pack.png".into());
    }
    if let Some(i) = icon {
        let i = i.trim_start_matches("./").trim_start_matches('/').to_string();
        let to = paths::cache().join("icons").join(format!("{sha1}.png"));
        if let Ok(f) = z.by_name(&i) {
            if f.size() < 8 << 20 {
                let mut b = Vec::new();
                f.take(8 << 20).read_to_end(&mut b)?;
                // small, so that long lists stay light
                let small = image::load_from_memory(&b).map(|i| if i.width() > 96 { i.thumbnail(96, 96) } else { i });
                if let Ok(s) = small {
                    let mut png = std::io::Cursor::new(Vec::new());
                    if s.write_to(&mut png, image::ImageFormat::Png).is_ok() && util::write(&to, png.get_ref()).is_ok() { v["icon"] = json!(to) }
                }
            }
        }
    }
    Ok(())
}

fn at(game: &Path, kind: &str, world: Option<&str>, file: &str) -> Result<PathBuf> {
    if !paths::plain(file) { bail!("This is not a file of the instance") }
    let p = folder(game, kind, world)?.join(file);
    if !p.exists() { bail!("{file} is not there any more") }
    Ok(p)
}

/// Turns something on or off. Returns its new file name.
pub fn toggle(game: &Path, kind: &str, world: Option<&str>, file: &str, on: bool) -> Result<String> {
    let p = at(game, kind, world, file)?;
    let is_on = !file.to_lowercase().ends_with(OFF);
    if on == is_on { return Ok(file.into()) }
    let name = if on { file[..file.len() - OFF.len()].to_string() } else { format!("{file}{OFF}") };
    let to = p.with_file_name(&name);
    if to.exists() { bail!("{name} is there already") }
    util::retry(|| fs::rename(&p, &to)).map_err(|e| anyhow!("{file} is in use: {e}"))?;
    Ok(name)
}

pub fn remove(game: &Path, kind: &str, world: Option<&str>, file: &str) -> Result<()> { util::bin(&at(game, kind, world, file)?) }

/// Files from the computer.
pub fn add(game: &Path, kind: &str, world: Option<&str>, files: &[PathBuf]) -> Result<usize> {
    let dir = folder(game, kind, world)?;
    let mut n = 0;
    for f in files {
        let name = f.file_name().unwrap_or_default().to_string_lossy().to_string();
        if !name.to_lowercase().ends_with(ending(kind)) || !f.is_file() { bail!("{name} is not a {} file", ending(kind)) }
        util::copy(f, &dir.join(&name))?;
        n += 1;
    }
    Ok(n)
}

/// A version and what it can't do without, as far as it is not there yet. Each project once.
pub async fn with_needed(t: &Task, first: Version, mc: &str, loader: &str, have: &HashSet<String>) -> Result<Vec<Version>> {
    let mut done: BTreeMap<String, Version> = BTreeMap::new();
    let mut order = vec![first.project_id.clone()];
    let mut open = first.dependencies.clone();
    done.insert(first.project_id.clone(), first);
    while let Some(d) = open.pop() {
        t.check()?;
        if d.dependency_type != "required" { continue }
        let v = match (&d.version_id, &d.project_id) {
            (Some(id), _) => match modrinth::version(id).await {
                Ok(v) => v,
                Err(e) if e.is::<net::Missing>() => continue,
                Err(e) => return Err(e),
            },
            (None, Some(p)) => {
                if done.contains_key(p) || have.contains(p) { continue }
                let list = modrinth::versions(p, mc, &modrinth::runs(loader)).await?;
                match modrinth::best(&list) {
                    Some(v) => v.clone(),
                    None => bail!("Something it needs ({p}) has no version for Minecraft {mc}"),
                }
            }
            _ => continue,
        };
        if done.contains_key(&v.project_id) || have.contains(&v.project_id) { continue }
        order.push(v.project_id.clone());
        open.extend(v.dependencies.clone());
        done.insert(v.project_id.clone(), v);
    }
    Ok(order.into_iter().filter_map(|p| done.remove(&p)).collect())
}

/// The Modrinth projects that are in the folder already, with their files.
pub async fn projects_in(list: &[Value]) -> HashMap<String, Vec<String>> {
    let hashes: Vec<String> = list.iter().filter_map(|v| v["sha1"].as_str().map(str::to_string)).collect();
    let found = modrinth::identify(&hashes).await.unwrap_or(json!({}));
    let mut out: HashMap<String, Vec<String>> = HashMap::new();
    for v in list {
        if let Some(p) = v["sha1"].as_str().and_then(|h| found[h]["project_id"].as_str()) { out.entry(p.into()).or_default().push(v["file"].as_str().unwrap_or("").into()) }
    }
    out
}

/// Downloads a version with everything it needs into an instance, in place of older files of the same projects.
pub async fn install(t: &Task, game: &Path, kind: &str, world: Option<&str>, version: Version, mc: &str, loader: &str) -> Result<Vec<String>> {
    let dir = folder(game, kind, world)?;
    t.status(format!("Looking up {}", version.name));
    let (g, k, w) = (game.to_path_buf(), kind.to_string(), world.map(str::to_string));
    let here = crate::task::blocking(move || list(&g, &k, w.as_deref())).await?;
    let have = projects_in(&here).await;
    let all = if kind == "mod" { with_needed(t, version, mc, loader, &have.keys().cloned().collect()).await? } else { vec![version] };
    let n = all.len() as f32;
    let mut names = vec![];
    for (i, v) in all.iter().enumerate() {
        let f = v.file()?;
        t.status(format!("Downloading {}", v.name));
        net::download(t, &f.url, &dir.join(&f.filename), &f.check(), (i as f32 / n, 1.0 / n)).await?;
        for old in have.get(&v.project_id).into_iter().flatten() {
            if !old.trim_end_matches(OFF).eq_ignore_ascii_case(&f.filename) { util::bin(&dir.join(old))? }
        }
        names.push(f.filename.clone());
    }
    Ok(names)
}

/// Which of these have a newer version: [{file, name, from, version}]
pub async fn updates(list: &[Value], mc: &str, loader: &str, kind: &str) -> Result<Vec<Value>> {
    let hashes: Vec<String> = list.iter().filter_map(|v| v["sha1"].as_str().map(str::to_string)).collect();
    let loaders: Vec<&str> = match kind { "mod" => modrinth::runs(loader), "resourcepack" => vec!["minecraft"], "datapack" => vec!["datapack"], _ => vec!["iris", "optifine", "canvas", "vanilla"] };
    let (now, new) = (modrinth::identify(&hashes).await?, modrinth::updates(&hashes, mc, &loaders).await?);
    Ok(list.iter().filter_map(|v| {
        let h = v["sha1"].as_str()?;
        let (a, b) = (&now[h], &new[h]);
        let same = b["files"].as_array()?.iter().any(|f| f["hashes"]["sha1"] == h);
        // nothing for those who picked a newer beta themselves
        if b["id"].is_null() || a["id"] == b["id"] || same || b["date_published"].as_str()? <= a["date_published"].as_str().unwrap_or("") { return None }
        Some(json!({"file": v["file"], "name": v["name"], "from": a["version_number"], "to": b["version_number"], "version": b}))
    }).collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn toml_values() {
        let t = "modLoader=\"javafml\"\n[[mods]]\nmodId=\"abc\" #x\n version = '1.2'\ndisplayName=\"A B\"\ndescription='''Line'''\n[[dependencies.abc]]\nmodId=\"forge\"";
        assert_eq!(toml(t, "modId").unwrap(), "abc");
        assert_eq!(toml(t, "version").unwrap(), "1.2");
        assert_eq!(toml(t, "displayName").unwrap(), "A B");
        assert_eq!(toml(t, "description").unwrap(), "Line");
    }
    #[test]
    fn loose_json() { assert_eq!(loose("{\"a\":\"x\ny\",\"b\":\"q\\\"z\"}").unwrap()["b"], "q\"z"); }
}
