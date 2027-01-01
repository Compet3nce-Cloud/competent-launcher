//! Pictures on parts of the look (window, buttons...), one folder each as in the client: look/<part>-<time>/look.json with the
//! picture beside it. So a look can go from the launcher to the client and back.
use crate::{media::{self, Crop}, paths, sync, util};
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

/// What the window shows for it, and how wide that is. A video of the client shows its first picture; a cut one is made once.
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
    if !video && crop.is_none() && size(&file)? <= 2560 { let w = size(&file)?; return Ok((file, w)) }
    let to = paths::cache().join("small").join(format!("look-{name}.png"));
    if !to.is_file() {
        let mut i = if video {
            let mut f = fs::File::open(&file)?;
            let p = media::pack_open(&mut f)?;
            image::load_from_memory(&media::pack_frame(&mut f, &p, 0)?)?
        } else { image::load_from_memory(&fs::read(&file)?)? };
        if let Some(c) = crop.filter(|_| !video) { i = cut(i, &c) }
        if i.width() > 2560 { i = i.resize(2560, 20_000, image::imageops::FilterType::Triangle) }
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

/// A picture for a part; the client gets a png or jpg of it. A gif goes on moving in the launcher. Returns its name.
pub fn save(part: &str, from: &Path, crop: Option<Crop>) -> Result<String> {
    if !good(&format!("{part}-0")) { bail!("Unknown part") }
    let b = fs::read(from).with_context(|| format!("{} can't be read", from.display()))?;
    if b.len() > 60 << 20 { bail!("This picture is too large") }
    let kind = image::guess_format(&b).map_err(|_| anyhow!("This is not a picture the launcher can read"))?;
    let mut i = image::load_from_memory(&b).map_err(|_| anyhow!("This picture can't be read"))?;
    let gif = kind == image::ImageFormat::Gif;
    if let Some(c) = crop.filter(|c| !c.fit && c.width >= 0.01 && c.height >= 0.01 && !gif) { i = cut(i, &c) }
    if i.width() > 2560 || i.height() > 2560 { i = i.resize(2560, 2560, image::imageops::FilterType::Triangle) }
    let name = format!("{part}-{}", base36(util::now() as u64));
    let d = dir().join(&name);
    fs::create_dir_all(&d)?;
    let done = (|| -> Result<()> {
        i.save_with_format(d.join("picture.png"), image::ImageFormat::Png)?;
        let mut j = json!({"name": "", "type": "image", "source": "picture.png", "sound": false, "trimStart": 0.0, "trimEnd": 0.0});
        if gif { util::write(&d.join("moving.gif"), &b)?; j["moving"] = json!("moving.gif") }
        util::save_json(&d.join("look.json"), &j)
    })();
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
        if good(&n) && !all.contains(&n) && util::now() - util::mtime(&dir().join(&n)) > 86_400_000 { let _ = fs::remove_dir_all(dir().join(n)); }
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
