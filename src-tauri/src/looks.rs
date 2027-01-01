//! Pictures on parts of the look (window, buttons...), one folder each as in the client: look/<part>-<time>/look.json with the
//! picture beside it. So a look can go from the launcher to the client and back.
use crate::{media::{self, Crop, Video}, paths, sync, task::Task, util};
use anyhow::{anyhow, bail, Context, Result};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};

fn dir() -> PathBuf { paths::root().join("look") }

/// [a-z_]+-[0-9a-z]+, maybe with an ending: a picture alone.
fn good(name: &str) -> bool {
    let (n, end) = name.split_once('.').unwrap_or((name, "png"));
    let Some((a, b)) = n.split_once('-') else { return false };
    let word = |s: &str, f: fn(&u8) -> bool| !s.is_empty() && s.bytes().all(|c| f(&c));
    word(a, |c| c.is_ascii_lowercase() || *c == b'_') && word(b, |c| c.is_ascii_lowercase() || c.is_ascii_digit()) && (3..=4).contains(&end.len()) && word(end, |c| c.is_ascii_lowercase())
}

/// Whether it is a video. Until that is ready to be played, its first picture shows.
pub fn is_video(name: &str) -> bool { good(name) && util::load_json::<Value>(&dir().join(name).join("look.json")).is_ok_and(|j| j["type"].as_str().is_some_and(|t| !t.eq_ignore_ascii_case("image"))) }

/// The video of a part, as the window can play it. Made once.
pub async fn moving(t: &Task, name: &str) -> Result<PathBuf> {
    let (d, j) = open(name)?;
    let src = source(&d, &j).ok_or_else(|| anyhow!("The video is missing"))?;
    let large = LARGE.contains(&name.split('-').next().unwrap_or(""));
    let to = paths::cache().join("previews").join(format!("look-{name}.{}", if large { "4k.mp4" } else { "webp" }));
    media::part(t, &src, &to, large).await?;
    Ok(to)
}

/// The window and its sidebar: one of each, so that a real video can play there.
const LARGE: [&str; 2] = ["window", "side"];

fn open(name: &str) -> Result<(PathBuf, Value)> {
    if !good(name) { bail!("This is not a picture of the look") }
    let d = dir().join(name);
    let j = util::load_json(&d.join("look.json"))?;
    Ok((d, j))
}
fn source(d: &Path, j: &Value) -> Option<PathBuf> { j["source"].as_str().filter(|n| paths::plain(n)).map(|n| d.join(n)).filter(|p| p.is_file()) }

/// Opens it in the editor again.
pub async fn edit(t: &Task, name: &str) -> Result<Value> {
    if dir().join(name).is_file() && good(name) { return Ok(json!({"info": {}, "image": dir().join(name)})) }
    let (d, j) = open(name)?;
    let src = source(&d, &j).ok_or_else(|| anyhow!("The picture is missing"))?;
    if !is_video(name) {
        let file = j["moving"].as_str().filter(|n| paths::plain(n)).map(|n| d.join(n)).filter(|p| p.is_file()).unwrap_or(src);
        return Ok(json!({"info": j, "image": file}));
    }
    media::reopen(t, &j, &d, &src).await
}

/// What the window shows for it, and how wide that is. A video shows its first picture here; a cut one is made once.
pub fn picture(name: &str) -> Result<(PathBuf, u32)> {
    if !good(name) { bail!("This is not a picture of the look") }
    let d = dir().join(name);
    let (file, crop, video) = if d.is_file() { (d, None, false) } else {
        let j: Value = util::load_json(&d.join("look.json"))?;
        let f = |k: &str| j[k].as_str().filter(|n| paths::plain(n)).map(|n| d.join(n)).filter(|p| p.is_file());
        // one that moves by itself, where it was kept
        if let Some(m) = f("moving") { let w = size(&m)?; return Ok((m, w)) }
        (f("source").ok_or_else(|| anyhow!("The picture is missing"))?, serde_json::from_value::<Crop>(j["crop"].clone()).ok().filter(|c| c.width > 0.0 && !c.fit), j["type"].as_str().is_some_and(|t| !t.eq_ignore_ascii_case("image")))
    };
    if !video && crop.is_none() && size(&file)? <= 3840 { let w = size(&file)?; return Ok((file, w)) }
    let to = paths::cache().join("small").join(format!("look-{name}-4k.png"));
    if !to.is_file() {
        let mut i = if video {
            let mut f = fs::File::open(&file)?;
            let p = media::pack_open(&mut f)?;
            image::load_from_memory(&media::pack_frame(&mut f, &p, 0)?)?
        } else { image::load_from_memory(&fs::read(&file)?)? };
        if let Some(c) = crop.filter(|_| !video) { i = cut(i, &c) }
        if i.width() > 3840 { i = i.resize(3840, 20_000, image::imageops::FilterType::Triangle) }
        let mut b = std::io::Cursor::new(vec![]);
        i.write_to(&mut b, image::ImageFormat::Png)?;
        util::write(&to, b.get_ref())?;
    }
    let w = size(&to)?;
    Ok((to, w))
}

fn size(p: &Path) -> Result<u32> { Ok(image::ImageReader::open(p)?.with_guessed_format()?.into_dimensions()?.0.max(1)) }

fn cut(i: image::DynamicImage, c: &Crop) -> image::DynamicImage {
    let (w, h) = (i.width() as f64, i.height() as f64);
    let at = |v: f64, n: f64| (v.clamp(0.0, 1.0) * n) as u32;
    i.crop_imm(at(c.x, w), at(c.y, h), at(c.width, w).max(1), at(c.height, h).max(1))
}

/// What the editor sends for a part.
#[derive(serde::Deserialize, Debug, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Save {
    pub part: String,
    /// Width : height of the part.
    pub ratio: f64,
    pub image: Option<PathBuf>,
    pub video: Option<Video>,
    pub start: f64,
    pub end: f64,
    pub crop: Option<Crop>,
    pub offset: f64,
    pub piece: bool,
    /// The one that is changed: where a saved piece came from.
    pub old: Option<String>,
}

/// A picture or video for a part, as the client keeps them. A gif goes on moving in the launcher. Returns its name.
pub async fn save(t: &Task, r: Save) -> Result<String> {
    if !good(&format!("{}-0", r.part)) { bail!("Unknown part") }
    let crop = r.crop.clone().filter(|c| c.fit || c.width >= 0.01 && c.height >= 0.01);
    let name = format!("{}-{}", r.part, base36(util::now() as u64));
    let d = dir().join(&name);
    fs::create_dir_all(&d)?;
    let done = async {
        let j = if let Some(from) = &r.image {
            let (from, to) = (from.clone(), d.clone());
            let (source, gif) = crate::task::blocking(move || {
                let size = fs::metadata(&from).with_context(|| format!("{} can't be read", from.display()))?.len();
                if size > 60 << 20 { bail!("This picture is too large") }
                let b = fs::read(&from)?;
                let gif = image::guess_format(&b).ok() == Some(image::ImageFormat::Gif);
                if gif { util::write(&to.join("moving.gif"), &b)? }
                Ok((media::picture(&from, &to)?, gif))
            }).await?;
            let mut j = json!({"name": "", "type": "image", "source": source, "sound": false, "trimStart": 0.0, "trimEnd": 0.0});
            if let Some(c) = &crop { j["crop"] = json!(c) }
            if gif { j["moving"] = json!("moving.gif") }
            j
        } else if let Some(v) = &r.video {
            let most = match r.part.as_str() { "window" => (2560.0, 1440.0), "side" => (960.0, 1440.0), _ => (800.0, 400.0) };
            let width = media::look(t, v, r.start, r.end, crop.as_ref(), if r.ratio > 0.0 { r.ratio } else { 1.6 }, most, &d).await?;
            let old = r.old.as_deref().filter(|_| r.piece).and_then(|n| open(n).ok()).map(|x| x.1).unwrap_or(Value::Null);
            let mut j = json!({"name": "", "type": if v.url.is_some() { "youtube" } else { "video" }, "source": "video.ccv", "sound": false, "width": width, "url": v.url,
                "original": if r.piece { old["original"].clone() } else if v.url.is_some() { Value::Null } else { json!(v.path) },
                "trimStart": r.offset + r.start, "trimEnd": r.offset + r.end, "crop": if r.piece { old["crop"].clone() } else { json!(crop) }});
            j.as_object_mut().unwrap().retain(|_, v| !v.is_null());
            j
        } else { bail!("Pick a picture or video first") };
        t.check()?;
        util::save_json(&d.join("look.json"), &j)
    }.await;
    if let Err(e) = done { let _ = fs::remove_dir_all(&d); return Err(e) }
    Ok(name)
}

fn base36(mut n: u64) -> String {
    let mut s = vec![];
    while n > 0 { s.push(b"0123456789abcdefghijklmnopqrstuvwxyz"[(n % 36) as usize]); n /= 36 }
    s.reverse();
    String::from_utf8(s).unwrap()
}

fn bring(from: &Path, to: &Path, names: &[String]) -> Result<()> {
    for n in names {
        let (a, b) = (from.join(n), to.join(n));
        if !good(n) || b.exists() { continue }
        if a.is_dir() { util::copy_tree(&a, &b, false)?; } else if a.is_file() { util::copy(&a, &b)? }
    }
    Ok(())
}

/// The pictures of the client's look, which the launcher is about to use.
pub fn take(names: &[String]) -> Result<()> { bring(&sync::client_saved().join("look"), &dir(), names) }

/// The pictures of the launcher's look, for the client. They come into the instances with the next sync.
pub fn send(names: &[String]) -> Result<()> {
    bring(&dir(), &sync::client_saved().join("look"), names)?;
    sync::soon();
    Ok(())
}

/// Pictures that neither the look nor one of the kept looks uses go.
pub fn tidy() {
    let all = crate::settings::all().to_string();
    for n in util::subfolders(&dir()) {
        if good(&n) && !all.contains(&n) && util::now() - util::mtime(&dir().join(&n)) > 86_400_000 {
            let _ = fs::remove_dir_all(dir().join(&n));
            for e in ["mp4", "4k.mp4", "webp"] { let _ = fs::remove_file(paths::cache().join("previews").join(format!("look-{n}.{e}"))); }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn names() {
        assert!(good("window-mbx3k2") && good("switch_on-1a.png"));
        for b in ["..", "window", "window-../x", "Window-1", "window-1.PNGX", "-1", "a-"] { assert!(!good(b), "{b}") }
        assert_eq!(base36(36 * 36 + 35), "10z");
    }
}
