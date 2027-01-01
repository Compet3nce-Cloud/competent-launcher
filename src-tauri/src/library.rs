//! The wardrobe and the themes: one folder each, exactly as the client keeps them in config/competentclient. The launcher has the
//! main copy in library/; sync.rs brings them into the instances and back.
use crate::{media, paths, props, sync, task, util};
use anyhow::{anyhow, bail, Context, Result};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

/// Folder names, here and in the client. A wallpaper is the picture on the client's phone.
pub const KINDS: [&str; 5] = ["capes", "shields", "skins", "themes", "wallpapers"];

pub fn known(kind: &str) -> Result<&'static str> { KINDS.iter().find(|k| **k == kind).copied().ok_or_else(|| anyhow!("Unknown kind {kind}")) }

/// theme.json, cape.json...
pub fn json_name(kind: &str) -> String { format!("{}.json", &kind[..kind.len() - 1]) }

pub fn dir(kind: &str) -> PathBuf { paths::library().join(kind) }

pub fn good_id(id: &str) -> bool { paths::plain(id) && !id.starts_with('.') }

/// The ids in a folder of this kind: in the library, or in an instance.
pub fn ids(base: &Path, kind: &str) -> Vec<String> {
    let j = json_name(kind);
    util::subfolders(&base.join(kind)).into_iter().filter(|id| good_id(id) && base.join(kind).join(id).join(&j).is_file()).collect()
}

/// A file directly in this folder, as the json names it.
fn inside(d: &Path, v: &Value) -> Option<PathBuf> { v.as_str().filter(|n| paths::plain(n)).map(|n| d.join(n)).filter(|p| p.is_file()) }

pub fn item(kind: &str, id: &str) -> Result<Value> {
    if !good_id(id) { bail!("Unknown {}", &kind[..kind.len() - 1]) }
    if kind == "themes" && id == "black_hole" { return black_hole().ok_or_else(|| anyhow!("The Black Hole theme is not on this computer")) }
    read(kind, id, &dir(kind).join(id))
}

fn read(kind: &str, id: &str, d: &Path) -> Result<Value> {
    let f = d.join(json_name(kind));
    let j: Value = util::load_json(&f)?;
    let time = util::mtime(&f);
    let name = j["name"].as_str().map(str::trim).filter(|s| !s.is_empty()).unwrap_or(id).to_string();
    if kind == "skins" {
        let png = d.join("skin.png");
        if !png.is_file() { bail!("{name} has no picture") }
        return Ok(json!({"kind": kind, "id": id, "name": name, "slim": j["slim"] == true, "source": png, "video": false, "time": time.max(util::mtime(&png))}));
    }
    let source = inside(d, &j["source"]).ok_or_else(|| anyhow!("{name} has no picture"))?;
    let video = j["type"].as_str().is_some_and(|t| !t.eq_ignore_ascii_case("image"));
    let audio = if video && j["sound"] == true { inside(d, &j["audio"]) } else { None };
    let c = &j["crop"];
    let n = |k: &str| c[k].as_f64().unwrap_or(-1.0);
    let crop_ok = c.is_object() && n("x") >= 0.0 && n("y") >= 0.0 && n("width") >= 0.01 && n("height") >= 0.01 && n("x") + n("width") <= 1.001 && n("y") + n("height") <= 1.001;
    Ok(json!({
        "kind": kind, "id": id, "name": name, "type": j["type"].as_str().unwrap_or("image"), "video": video, "source": source, "audio": audio,
        "sound": j["sound"] == true, "crop": if crop_ok { c.clone() } else { Value::Null }, "url": j["url"], "original": j["original"],
        "trimStart": j["trimStart"], "trimEnd": j["trimEnd"], "time": time, "size": util::size_of(d),
        "preview": video.then(|| media::preview_file(kind, id, &source)).filter(|p| p.is_file()),
    }))
}

/// The video of the Black Hole theme is not part of the client or the launcher: only who has it on the computer has the theme.
pub fn black_hole() -> Option<Value> {
    let f = paths::home().join(".competentclient").join("black_hole.ccv");
    let time = util::mtime(&f);
    f.is_file().then(|| json!({"kind": "themes", "id": "black_hole", "name": "Black Hole", "type": "video", "video": true, "source": &f, "audio": null, "sound": false, "crop": null,
        "builtIn": true, "time": time, "preview": Some(media::preview_file("themes", "black_hole", &f)).filter(|p| p.is_file())}))
}

pub fn list(kind: &str) -> Result<Vec<Value>> {
    let kind = known(kind)?;
    let mut out: Vec<Value> = ids(&paths::library(), kind).iter().filter_map(|id| read(kind, id, &dir(kind).join(id)).ok()).collect();
    if kind == "themes" { out.extend(black_hole()) }
    out.sort_by_key(|v| v["name"].as_str().unwrap_or("").to_lowercase());
    Ok(out)
}

/// A fresh folder beside the library, so that putting it in is just a move.
pub fn fresh() -> Result<PathBuf> {
    let d = paths::library().join(".new").join(format!("{:016x}", rand::random::<u64>()));
    fs::create_dir_all(&d)?;
    Ok(d)
}

/// What a crash left over from the last time.
pub fn tidy() {
    let _ = fs::remove_dir_all(paths::library().join(".new"));
    // deleted things stay for a month
    for d in util::subfolders(&paths::library().join(".deleted")) {
        let p = paths::library().join(".deleted").join(d);
        if util::now() - util::mtime(&p) > 30 * 86_400_000 { let _ = fs::remove_dir_all(p); }
    }
}

pub fn clean_name(kind: &str, name: &str) -> Result<String> {
    let n: String = name.trim().chars().take(if kind == "skins" { 24 } else { 32 }).collect();
    if n.trim().is_empty() { bail!("Give it a name first") }
    Ok(n.trim().to_string())
}

/// Turns a finished folder into an item of the library.
pub fn publish(kind: &str, folder: &Path, mut info: Value) -> Result<String> {
    let kind = known(kind)?;
    let name = clean_name(kind, info["name"].as_str().unwrap_or(""))?;
    info["name"] = json!(name);
    util::save_json(&folder.join(json_name(kind)), &info)?;
    fs::create_dir_all(dir(kind))?;
    let mut id = paths::free_name(&dir(kind), &name, &kind[..kind.len() - 1]);
    if kind == "themes" && id == "black_hole" { id = "black-hole-theme".into() }
    util::retry(|| fs::rename(folder, dir(kind).join(&id)))?;
    after();
    Ok(id)
}

/// Changes an item: new files come from the folder, a file that is not used any more goes.
pub fn update(kind: &str, id: &str, folder: Option<&Path>, mut info: Value) -> Result<()> {
    let kind = known(kind)?;
    let d = dir(kind).join(id);
    let f = d.join(json_name(kind));
    if !good_id(id) || !f.is_file() { bail!("It is not there any more") }
    let old: Value = util::load_json(&f)?;
    info["name"] = json!(clean_name(kind, info["name"].as_str().unwrap_or(""))?);
    if let Some(from) = folder {
        for k in ["source", "audio"] {
            let Some(n) = info[k].as_str().map(str::to_string) else { continue };
            let (stem, end) = n.rsplit_once('.').unwrap_or((&n, ""));
            // a name of its own: the old one may still be playing in a game
            let to = format!("{stem}-{:x}.{end}", util::now());
            util::retry(|| fs::rename(from.join(&n), d.join(&to)))?;
            info[k] = json!(to);
        }
    }
    util::save_json(&f, &info)?;
    for k in ["source", "audio"] {
        if old[k] != info[k] && old[k] != info["source"] && old[k] != info["audio"] {
            if let Some(p) = inside(&d, &old[k]) { let _ = fs::remove_file(p); }
        }
    }
    after();
    Ok(())
}

pub fn info(kind: &str, id: &str) -> Result<Value> { util::load_json(&dir(known(kind)?).join(id).join(json_name(kind))) }

pub fn rename(kind: &str, id: &str, name: &str) -> Result<()> {
    let mut j = info(kind, id)?;
    j["name"] = json!(name);
    update(kind, id, None, j)
}

pub fn delete(kind: &str, id: &str) -> Result<()> {
    let kind = known(kind)?;
    if !good_id(id) { bail!("It is not there any more") }
    drop_item(&paths::library(), kind, id)?;
    after();
    Ok(())
}

/// Out of the library, or out of an instance. From the library it can be brought back for a month.
pub fn drop_item(base: &Path, kind: &str, id: &str) -> Result<()> {
    let d = base.join(kind).join(id);
    if !d.exists() { return Ok(()) }
    if base == paths::library() {
        let to = base.join(".deleted").join(format!("{}-{kind}-{id}", util::now()));
        fs::create_dir_all(to.parent().unwrap())?;
        util::retry(|| fs::rename(&d, &to))?;
        let _ = fs::File::open(&to).and_then(|f| f.set_modified(std::time::SystemTime::now()));
    } else {
        // the json first: without it the client does not see it any more, whatever happens to the rest
        let _ = fs::remove_file(d.join(json_name(kind)));
        util::retry(|| fs::remove_dir_all(&d))?;
    }
    Ok(())
}

pub fn save_skin(id: Option<&str>, name: &str, slim: bool, png: Option<&Path>) -> Result<String> {
    let bytes = png.map(check_skin).transpose()?;
    let name = clean_name("skins", name)?;
    let id = match id {
        Some(i) if good_id(i) && dir("skins").join(i).is_dir() => i.to_string(),
        Some(_) => bail!("This skin is not there any more"),
        None => {
            if bytes.is_none() { bail!("Pick a picture first") }
            paths::free_name(&dir("skins"), &name, "skin")
        }
    };
    let d = dir("skins").join(&id);
    if let Some(b) = bytes { util::write(&d.join("skin.png"), &b)? }
    util::save_json(&d.join("skin.json"), &json!({"name": name, "slim": slim}))?;
    after();
    Ok(id)
}

/// The file as it is, when it is a skin.
fn check_skin(p: &Path) -> Result<Vec<u8>> {
    let b = fs::read(p).with_context(|| format!("{} can't be read", p.display()))?;
    let i = image::load_from_memory_with_format(&b, image::ImageFormat::Png).map_err(|_| anyhow!("A skin has to be a .png picture"))?;
    if i.width() != 64 || !(i.height() == 64 || i.height() == 32) { bail!("A skin has to be 64 x 64 pixels, this one is {} x {}", i.width(), i.height()) }
    Ok(b)
}

/// Whether the arms of a skin are 3 pixels wide: then a column beside them is empty.
pub fn looks_slim(p: &Path) -> Result<bool> {
    let i = image::open(p)?.to_rgba8();
    Ok(i.width() == 64 && i.height() == 64 && (20..32).all(|y| i.get_pixel(54, y)[3] == 0 && i.get_pixel(55, y)[3] == 0))
}

fn after() {
    task::changed("library");
    sync::soon();
}

// ---------- what is worn ----------

/// The client's settings that say which cape, shield, skin, theme and wallpaper are on.
pub const PICKS: [(&str, &str, &str); 5] = [("capes", "capeChoice", "custom/"), ("shields", "shields.shield", "custom/"), ("skins", "wardrobe.skin", ""), ("themes", "menuTheme", ""), ("wallpapers", "phone.picture", "custom/")];

/// When an item had to get another id, what is worn has to follow it.
pub fn follow(p: &mut props::Props, kind: &str, from: &str, to: &str) -> bool {
    let Some((_, key, pre)) = PICKS.iter().find(|x| x.0 == kind) else { return false };
    match p.get_mut(*key) {
        Some(v) if *v == format!("{pre}{from}") => { *v = format!("{pre}{to}"); true }
        _ => false,
    }
}
