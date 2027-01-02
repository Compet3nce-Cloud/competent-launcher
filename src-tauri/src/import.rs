//! Bringing things over from another game folder: an instance, the official launcher, Prism, CurseForge or any folder. The other
//! folder is only read.
use crate::{content, instances, library, modrinth::{self, Version}, modrinth_app, net, paths, task::{self, Task}, util};
use anyhow::{bail, Result};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

/// What can be taken.
pub const ALL: [&str; 9] = ["client", "configs", "mods", "resourcepacks", "saves", "screenshots", "servers", "shaderpacks", "vanilla"];

fn wanted(rel: &str, what: &str) -> bool {
    let low = rel.to_lowercase();
    let ours = low.starts_with("config/competentclient");
    match what {
        "client" => ours && !low.starts_with("config/competentclient/tools/"),
        "configs" => low.starts_with("config/") && !ours,
        "mods" => low.starts_with("mods/"),
        "resourcepacks" => low.starts_with("resourcepacks/"),
        "saves" => low.starts_with("saves/") && !low.ends_with("/session.lock"),
        "screenshots" => low.starts_with("screenshots/"),
        "servers" => low == "servers.dat",
        "shaderpacks" => low.starts_with("shaderpacks/"),
        "vanilla" => matches!(low.as_str(), "options.txt" | "optionsof.txt" | "optionsshaders.txt" | "hotbar.nbt" | "command_history.txt"),
        _ => false,
    }
}

/// The files of a game folder that belong to these parts: (path from there, where it is).
pub fn files(from: &Path, take: &[String]) -> Vec<(String, PathBuf)> {
    let mut out = vec![];
    let mut dirs: HashSet<&str> = HashSet::new();
    for t in take {
        match t.as_str() {
            "client" | "configs" => { dirs.insert("config"); }
            d @ ("mods" | "resourcepacks" | "saves" | "screenshots" | "shaderpacks") => { dirs.insert(d); }
            _ => {}
        }
    }
    for d in dirs { out.extend(util::walk(&from.join(d)).into_iter().map(|(p, r)| (format!("{d}/{r}"), p))) }
    if let Ok(l) = fs::read_dir(from) { out.extend(l.flatten().filter(|e| e.path().is_file()).map(|e| (e.file_name().to_string_lossy().to_string(), e.path()))) }
    out.retain(|(r, _)| take.iter().any(|t| wanted(r, t)));
    out.sort();
    out
}

/// How much each part is: {part: {files, size}}, only those that are there.
pub fn sizes(from: &Path) -> Value {
    let mut v = json!({});
    for what in ALL {
        let f = files(from, &[what.to_string()]);
        if !f.is_empty() { v[what] = json!({"files": f.len(), "size": f.iter().filter_map(|x| fs::metadata(&x.1).ok()).map(|m| m.len()).sum::<u64>()}) }
    }
    v
}

/// Copies the parts. What is there already is replaced, except worlds: those get another name.
pub fn take(from: &Path, to: &Path, what: &[String], t: Option<&Task>) -> Result<u64> {
    if !from.is_dir() { bail!("{} is not there any more", from.display()) }
    if from == to { bail!("This is the same instance") }
    let mut list = files(from, what);
    // the game doesn't start with the same mod twice, so what is there already stays
    if what.iter().any(|x| x == "mods") {
        let ids = |d: &Path| -> Result<Vec<(String, String)>> { Ok(content::list(d, "mod", None)?.iter().filter_map(|m| Some((m["file"].as_str()?.to_string(), m["mod"].as_str()?.to_string()))).collect()) };
        let here: HashSet<String> = ids(to)?.into_iter().map(|x| x.1).collect();
        if !here.is_empty() {
            let twice: HashSet<String> = ids(from)?.into_iter().filter(|x| here.contains(&x.1)).map(|x| format!("mods/{}", x.0)).collect();
            list.retain(|(r, _)| !twice.contains(r));
        }
    }
    let mut worlds: std::collections::HashMap<String, String> = Default::default();
    for (r, _) in &list {
        let Some(w) = r.strip_prefix("saves/").and_then(|x| x.split('/').next()) else { continue };
        if worlds.contains_key(w) { continue }
        let mut n = w.to_string();
        let mut k = 2;
        while to.join("saves").join(&n).exists() { n = format!("{w} ({k})"); k += 1 }
        worlds.insert(w.into(), n);
    }
    let all = list.len().max(1) as f32;
    for (i, (r, p)) in list.iter().enumerate() {
        if let Some(t) = t { t.check()?; t.progress(i as f32 / all) }
        let rel = match r.strip_prefix("saves/").and_then(|x| x.split_once('/')) { Some((w, rest)) => format!("saves/{}/{rest}", worlds[w]), None => r.clone() };
        let Some(dest) = paths::inside(to, &rel) else { continue };
        util::copy(p, &dest)?;
    }
    Ok(list.len() as u64)
}

/// The same mods for another version of the game. Returns the names of those that have none.
pub async fn mods(t: &Task, from: &Path, to: &Path, mc: &str, loader: &str) -> Result<Vec<String>> {
    t.status("Looking for your mods in this version");
    let f = from.to_path_buf();
    let list: Vec<Value> = task::blocking(move || content::list(&f, "mod", None)).await?.into_iter().filter(|m| m["on"] == true && !m["file"].as_str().unwrap_or("").to_lowercase().starts_with("competent-client")).collect();
    let hashes: Vec<String> = list.iter().filter_map(|m| m["sha1"].as_str().map(str::to_string)).collect();
    let now = modrinth::identify(&hashes).await?;
    let new = modrinth::updates(&hashes, mc, &modrinth::runs(loader)).await?;
    let mut missing = vec![];
    let mut get: Vec<Version> = vec![];
    for m in &list {
        let h = m["sha1"].as_str().unwrap_or("");
        match serde_json::from_value::<Version>(new[h].clone()) {
            Ok(v) if v.game_versions.iter().any(|g| g == mc) => if !get.iter().any(|x| x.project_id == v.project_id) { get.push(v) },
            _ => if !now[h].is_null() || new[h].is_null() { missing.push(m["name"].as_str().unwrap_or("").to_string()) },
        }
    }
    // what they need may have changed between the versions
    let t2 = to.to_path_buf();
    let here = task::blocking(move || content::list(&t2, "mod", None)).await?;
    let mut have: HashSet<String> = content::projects_in(&here).await.into_keys().collect();
    let n = get.len().max(1) as f32;
    for (i, v) in get.into_iter().enumerate() {
        if have.contains(&v.project_id) { continue }
        for v in content::with_needed(t, v, mc, loader, &have).await? {
            let f = v.file()?;
            t.status(format!("Downloading {}", v.name));
            net::download(t, &f.url, &to.join("mods").join(&f.filename), &f.check(), (i as f32 / n, 1.0 / n)).await?;
            have.insert(v.project_id.clone());
        }
    }
    if !missing.is_empty() { task::emit("note", json!({"text": format!("Not available for Minecraft {mc}: {}", missing.join(", ")), "bad": true})) }
    Ok(missing)
}

/// Version and loader of a game folder: (mc, loader, loader version).
pub fn detect(dir: &Path) -> Option<(String, String, String)> {
    // what the launcher it belongs to says
    let up = dir.parent().unwrap_or(dir);
    if let Ok(v) = util::load_json::<Value>(&up.join("mmc-pack.json")) {
        let of = |uid: &str| v["components"].as_array()?.iter().find(|c| c["uid"] == uid)?["version"].as_str().map(str::to_string);
        if let Some(mc) = of("net.minecraft") {
            for (uid, l) in [("net.fabricmc.fabric-loader", "fabric"), ("org.quiltmc.quilt-loader", "quilt"), ("net.neoforged", "neoforge"), ("net.minecraftforge", "forge")] { if let Some(x) = of(uid) { return Some((mc, l.into(), x)) } }
            return Some((mc, "vanilla".into(), String::new()));
        }
    }
    if let Ok(v) = util::load_json::<Value>(&dir.join("minecraftinstance.json")) {
        if let Some(mc) = v["gameVersion"].as_str().or(v["baseModLoader"]["minecraftVersion"].as_str()) {
            let n = v["baseModLoader"]["name"].as_str().unwrap_or("").to_lowercase();
            for l in ["neoforge", "fabric", "quilt", "forge"] { if let Some(r) = n.strip_prefix(&format!("{l}-")) { return Some((mc.into(), l.into(), r.trim_end_matches(&format!("-{mc}")).into())) } }
            return Some((mc.into(), "vanilla".into(), String::new()));
        }
    }
    if let Some(x) = crate::custom::of(dir) { return Some(x) }
    if let Ok((d, l)) = modrinth_app::list() { if let Some(e) = l.into_iter().find(|e| d.join(&e.path) == dir) { return Some((e.mc, e.loader, e.loader_version)) } }
    // what the game wrote the last time
    let log = fs::read(dir.join("logs").join("latest.log")).ok()?;
    from_log(&String::from_utf8_lossy(&log[..log.len().min(200_000)]))
}

fn from_log(s: &str) -> Option<(String, String, String)> {
    let word = |s: &str| s.split(|c: char| c.is_whitespace() || c == ',').next().unwrap_or("").to_string();
    for l in s.lines() {
        if let Some((a, b)) = l.split_once("Loading Minecraft ").and_then(|x| x.1.split_once(" with ")) {
            if let Some(v) = b.strip_prefix("Fabric Loader ") { return Some((a.into(), "fabric".into(), word(v))) }
            if let Some(v) = b.strip_prefix("Quilt Loader ") { return Some((a.into(), "quilt".into(), word(v))) }
        }
        if let (Some(mc), true) = (l.split_once("--fml.mcVersion, ").or(l.split_once("fml.mcVersion=")), l.contains("fml")) {
            let of = |k: &str| l.split_once(&format!("--fml.{k}, ")).map(|x| word(x.1));
            if let Some(v) = of("neoForgeVersion") { return Some((word(mc.1), "neoforge".into(), v)) }
            if let Some(v) = of("forgeVersion") { return Some((word(mc.1), "forge".into(), v)) }
        }
    }
    None
}

/// The game folder inside what somebody picked.
pub fn game_folder(p: &Path) -> PathBuf {
    for s in [".minecraft", "minecraft"] { if p.join(s).is_dir() && !p.join("options.txt").is_file() { return p.join(s) } }
    p.to_path_buf()
}

fn source(kind: &str, name: String, path: PathBuf, icon: Option<PathBuf>) -> Option<Value> {
    if !path.is_dir() { return None }
    let d = detect(&path);
    Some(json!({"kind": kind, "name": name, "path": path, "mc": d.as_ref().map(|x| &x.0), "loader": d.as_ref().map(|x| &x.1), "loaderVersion": d.as_ref().map(|x| &x.2), "icon": icon.filter(|p| p.is_file())}))
}

/// Game folders on this computer.
pub fn sources() -> Vec<Value> {
    let mut out: Vec<Value> = vec![];
    if let Ok(l) = instances::list() {
        out.extend(l.into_iter().filter(|i| i.ready()).filter_map(|i| {
            let v = i.view();
            Some(json!({"kind": if i.made { "Competent Launcher" } else { "Modrinth App" }, "name": i.name, "path": i.game()?, "mc": i.mc, "loader": i.loader, "loaderVersion": i.loader_version, "icon": v["icon"]}))
        }));
    }
    let r = paths::roaming();
    for (kind, dir) in [("Prism Launcher", r.join("PrismLauncher")), ("MultiMC", r.join("MultiMC"))] {
        let own = fs::read_to_string(dir.join("prismlauncher.cfg")).ok().and_then(|s| s.lines().find_map(|l| l.strip_prefix("InstanceDir=").map(|x| PathBuf::from(x.trim())))).filter(|p| p.is_absolute());
        let d = own.unwrap_or_else(|| dir.join("instances"));
        for n in util::subfolders(&d) {
            let p = d.join(&n);
            if !p.join("instance.cfg").is_file() { continue }
            let name = fs::read_to_string(p.join("instance.cfg")).ok().and_then(|s| s.lines().find_map(|l| l.strip_prefix("name=").map(str::to_string))).unwrap_or(n);
            out.extend(source(kind, name, game_folder(&p), None));
        }
    }
    let c = paths::home().join("curseforge").join("minecraft").join("Instances");
    for n in util::subfolders(&c) { out.extend(source("CurseForge", n.clone(), c.join(&n), None)) }
    let m = paths::dot_minecraft();
    if m.join("options.txt").is_file() || m.join("saves").is_dir() { out.extend(source("Minecraft Launcher", ".minecraft".into(), m, None)) }
    out.sort_by_key(|v| (v["kind"].as_str().unwrap_or("").to_string(), v["name"].as_str().unwrap_or("").to_lowercase()));
    out
}

/// Themes, capes, shields, skins and wallpapers of a game folder into the library, without the instance taking part in anything.
/// What is there already (the same id) is left alone. Returns how many came.
pub fn cosmetics(from: &Path) -> Result<u64> {
    let c = paths::client_dir(from);
    let mut n = 0;
    for kind in library::KINDS {
        for id in library::ids(&c, kind) {
            let to = library::dir(kind).join(&id);
            if to.exists() { continue }
            let f = library::fresh()?;
            util::copy_tree(&c.join(kind).join(&id), &f, false)?;
            fs::create_dir_all(library::dir(kind))?;
            util::retry(|| fs::rename(&f, &to))?;
            n += 1;
        }
    }
    if n > 0 { task::changed("library"); crate::sync::soon() }
    Ok(n)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn logs() {
        assert_eq!(from_log("[12:00:00] [main/INFO]: Loading Minecraft 1.21.11 with Fabric Loader 0.18.4\n"), Some(("1.21.11".into(), "fabric".into(), "0.18.4".into())));
        assert_eq!(from_log("ModLauncher running: args [--launchTarget, neoforgeclient, --fml.neoForgeVersion, 21.1.90, --fml.mcVersion, 1.21.1, --x]"), Some(("1.21.1".into(), "neoforge".into(), "21.1.90".into())));
        assert_eq!(from_log("nothing"), None);
    }
    #[test]
    fn parts() {
        assert!(wanted("config/competentclient/settings.properties", "client") && !wanted("config/competentclient/settings.properties", "configs"));
        assert!(!wanted("config/competentclient/tools/ffmpeg.exe", "client") && wanted("config/sodium-options.json", "configs") && !wanted("options.txt", "configs"));
    }
}
