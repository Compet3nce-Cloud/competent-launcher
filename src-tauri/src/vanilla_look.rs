//! Themes and shields for Minecraft without the client: a resource pack made of them. The theme's picture goes around the title
//! screen, its sound takes the place of the menu music, and the picture of a shield goes on the shield.
use crate::{instances::Instance, library, media, modrinth_app, paths, settings, util};
use anyhow::{anyhow, Result};
use image::{imageops::FilterType, DynamicImage, Rgba, RgbaImage};
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};

const NAME: &str = "Competent Look.zip";

/// Puts the pack into an instance and turns it on, or takes it out when nothing is picked.
pub fn apply(i: &Instance) -> Result<()> {
    let g = i.folder()?;
    let to = g.join("resourcepacks").join(NAME);
    let pack = if i.vanilla_look { make(i.near())? } else { None };
    match &pack {
        Some(p) => if util::mtime(p) != util::mtime(&to) { util::copy(p, &to)? },
        None => { if !to.exists() { return Ok(()) } util::retry(|| fs::remove_file(&to))? }
    }
    turn(&g.join("options.txt"), pack.is_some())
}

fn turn(options: &Path, on: bool) -> Result<()> {
    let s = fs::read_to_string(options).unwrap_or_default();
    let id = format!("file/{NAME}");
    let list = |k: &str| -> Vec<Value> { s.lines().find_map(|l| l.strip_prefix(&format!("{k}:"))).and_then(|v| serde_json::from_str(v).ok()).unwrap_or_default() };
    let mut change = std::collections::BTreeMap::new();
    for k in ["resourcePacks", "incompatibleResourcePacks"] {
        let old = list(k);
        let mut new: Vec<Value> = old.iter().filter(|v| **v != json!(id)).cloned().collect();
        if on {
            if k == "resourcePacks" && new.is_empty() { new.push(json!("vanilla")) }
            new.push(json!(id));
        }
        if new != old { change.insert(k.to_string(), serde_json::to_string(&new)?); }
    }
    if change.is_empty() { return Ok(()) }
    crate::sync::write_options(options, &change, true)
}

/// The pack for what is picked now, made once. None when nothing is picked.
fn make(mc: &str) -> Result<Option<PathBuf>> {
    let theme = library::item("themes", &settings::text("vanilla.theme", "")).ok();
    let shield = library::item("shields", &settings::text("vanilla.shield", "")).ok();
    if theme.is_none() && shield.is_none() { return Ok(None) }
    let music = settings::flag("vanilla.music", true);
    let word = |v: &Option<Value>| v.as_ref().map(|v| format!("{}{}", v["id"], v["time"])).unwrap_or_default();
    // the shield is painted over the one of this version of the game
    let key = format!("3|{}|{}|{music}|{}", word(&theme), word(&shield), if shield.is_some() { mc } else { "" });
    let to = paths::cache().join("packs").join(format!("look-{}.zip", &util::sha1(key.as_bytes())[..16]));
    if to.is_file() { return Ok(Some(to)) }
    fs::create_dir_all(to.parent().unwrap())?;
    let part = to.with_extension("part");
    let mut z = zip::ZipWriter::new(std::io::BufWriter::new(fs::File::create(&part)?));
    let how = zip::write::SimpleFileOptions::default();
    let stored = how.compression_method(zip::CompressionMethod::Stored);
    z.start_file("pack.mcmeta", how)?;
    z.write_all(serde_json::to_string_pretty(&json!({"pack": {"description": "Theme and shield from Competent Launcher", "pack_format": 46, "supported_formats": {"min_inclusive": 1, "max_inclusive": 9999}, "min_format": 1, "max_format": 9999}}))?.as_bytes())?;
    let png = |i: &RgbaImage| -> Result<Vec<u8>> { let mut b = std::io::Cursor::new(vec![]); i.write_to(&mut b, image::ImageFormat::Png)?; Ok(b.into_inner()) };
    if let Some(t) = &theme {
        let pic = cropped(t)?;
        z.start_file("pack.png", stored)?;
        z.write_all(&png(&pic.resize_to_fill(128, 128, FilterType::Triangle).to_rgba8())?)?;
        for (n, face) in faces(&pic.to_rgba8()).iter().enumerate() {
            z.start_file(format!("assets/minecraft/textures/gui/title/background/panorama_{n}.png"), stored)?;
            z.write_all(&png(face)?)?;
        }
        if let Some(a) = t["audio"].as_str().filter(|_| music) {
            z.start_file("assets/competentlauncher/sounds/theme.ogg", stored)?;
            std::io::copy(&mut fs::File::open(a)?, &mut z)?;
            z.start_file("assets/minecraft/sounds.json", how)?;
            z.write_all(json!({"music.menu": {"replace": true, "sounds": [{"name": "competentlauncher:theme", "stream": true}]}}).to_string().as_bytes())?;
        }
    }
    if let Some(s) = &shield {
        for (path, pic) in shields(s, mc)? {
            z.start_file(path, stored)?;
            z.write_all(&png(&pic)?)?;
        }
    }
    z.finish()?.flush()?;
    util::retry(|| fs::rename(&part, &to))?;
    Ok(Some(to))
}

/// The picture of an item, only the part that is shown.
fn cropped(it: &Value) -> Result<DynamicImage> {
    let p = if it["video"] == true {
        // the middle of a video says more than its first moment, which is often black
        let mut f = fs::File::open(it["source"].as_str().unwrap_or(""))?;
        let k = media::pack_open(&mut f)?;
        image::load_from_memory(&media::pack_frame(&mut f, &k, k.count / 2)?)?
    } else { image::open(it["source"].as_str().unwrap_or(""))? };
    let c = &it["crop"];
    // the pack of a cape or shield is cut already
    if c.is_null() || c["fit"] == true || (it["video"] == true && it["kind"] != "themes") { return Ok(p) }
    let (w, h) = (p.width() as f64, p.height() as f64);
    let n = |k: &str| c[k].as_f64().unwrap_or(0.0);
    Ok(p.crop_imm((n("x") * w) as u32, (n("y") * h) as u32, ((n("width") * w) as u32).max(1), ((n("height") * h) as u32).max(1)))
}

/// The six sides of the title screen's cube. The picture is in front (90 degrees wide), mirrored to the sides so that no seam shows.
fn faces(pic: &RgbaImage) -> Vec<RgbaImage> {
    const N: u32 = 1024;
    // a picture smaller than the cube's side first gets its size: smooth and quick
    let (w, h) = (pic.width() as f32, pic.height() as f32);
    let fold = |x: f32| { let t = x.rem_euclid(2.0); if t > 1.0 { 2.0 - t } else { t } };
    let take = |u: f32, v: f32| -> Rgba<u8> {
        let (x, y) = ((u * w - 0.5).clamp(0.0, w - 1.0), (v * h - 0.5).clamp(0.0, h - 1.0));
        let (x0, y0) = (x as u32, y as u32);
        let (x1, y1) = ((x0 + 1).min(pic.width() - 1), (y0 + 1).min(pic.height() - 1));
        let (fx, fy) = (x - x0 as f32, y - y0 as f32);
        let p = [pic.get_pixel(x0, y0), pic.get_pixel(x1, y0), pic.get_pixel(x0, y1), pic.get_pixel(x1, y1)];
        let mut o = [255u8; 4];
        for (c, x) in o.iter_mut().enumerate().take(3) { *x = ((p[0][c] as f32 * (1.0 - fx) + p[1][c] as f32 * fx) * (1.0 - fy) + (p[2][c] as f32 * (1.0 - fx) + p[3][c] as f32 * fx) * fy) as u8 }
        Rgba(o)
    };
    // how much of the way up and down the picture covers, when a quarter turn shows it once in its width
    let tall = (h / w).max(0.5);
    (0..6).map(|side| RgbaImage::from_fn(N, N, |px, py| {
        let (a, b) = ((px as f32 + 0.5) / N as f32 * 2.0 - 1.0, (py as f32 + 0.5) / N as f32 * 2.0 - 1.0);
        // sides 0..3 follow each other to the right, 4 is above and 5 below
        let (x, y, z) = match side { 0 => (a, -b, 1.0), 1 => (1.0, -b, -a), 2 => (-a, -b, -1.0), 3 => (-1.0, -b, a), 4 => (a, 1.0, b), _ => (a, -1.0, -b) };
        let turn = x.atan2(z) / std::f32::consts::FRAC_PI_2; // -2..2, one per side
        let up = y.atan2((x * x + z * z).sqrt()) / std::f32::consts::FRAC_PI_2; // -1..1
        take(fold(turn + 0.5), (0.5 - up / tall * 1.15).clamp(0.0, 1.0))
    })).collect()
}

/// The shield's picture on the game's own shield, which keeps its rim: front and back are 10 x 20 inside of 12 x 22.
fn shields(s: &Value, mc: &str) -> Result<Vec<(String, RgbaImage)>> {
    let jar = modrinth_app::game_jar(mc).ok_or_else(|| anyhow!("Start Minecraft {mc} once, then the shield can be made"))?;
    let mut z = zip::ZipArchive::new(fs::File::open(jar)?)?;
    let pic = cropped(s)?;
    let mut out = vec![];
    for n in ["entity/shield_base_nopattern", "entity/shield/shield_base_nopattern", "entity/shield/base_nopattern"] {
        let path = format!("assets/minecraft/textures/{n}.png");
        let Ok(mut f) = z.by_name(&path) else { continue };
        let mut b = vec![];
        f.read_to_end(&mut b)?;
        let base = image::load_from_memory(&b)?.to_rgba8();
        const K: u32 = 16;
        let k = K * 64 / base.width();
        let mut big = image::imageops::resize(&base, base.width() * k, base.height() * k, FilterType::Nearest);
        let face = if s["crop"]["fit"] == true {
            let small = pic.resize(10 * K, 20 * K, FilterType::Lanczos3).to_rgba8();
            let mut back = RgbaImage::from_pixel(10 * K, 20 * K, Rgba([0, 0, 0, 255]));
            image::imageops::overlay(&mut back, &small, (10 * K as i64 - small.width() as i64) / 2, (20 * K as i64 - small.height() as i64) / 2);
            back
        } else { pic.resize_to_fill(10 * K, 20 * K, FilterType::Lanczos3).to_rgba8() };
        // the plate starts at 1,1 (front) and 14,1 (back), each with a rim of 1
        for x in [2, 15] { image::imageops::overlay(&mut big, &face, (x * K) as i64, (2 * K) as i64); }
        out.push((path, big));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pack_is_turned_on_and_off() {
        let f = std::env::temp_dir().join(format!("cl-{:x}.txt", rand::random::<u32>()));
        fs::write(&f, "version:4440\nresourcePacks:[\"vanilla\",\"file/a.zip\"]\n").unwrap();
        turn(&f, true).unwrap();
        turn(&f, true).unwrap();
        let s = fs::read_to_string(&f).unwrap();
        assert!(s.contains("resourcePacks:[\"vanilla\",\"file/a.zip\",\"file/Competent Look.zip\"]\n"), "{s}");
        assert!(s.contains("incompatibleResourcePacks:[\"file/Competent Look.zip\"]"));
        turn(&f, false).unwrap();
        assert!(!fs::read_to_string(&f).unwrap().contains("Competent"));
        fs::remove_file(f).unwrap();
    }
    #[test]
    fn cube_has_no_seams() {
        let p = RgbaImage::from_fn(200, 100, |x, y| Rgba([x as u8, y as u8, 0, 255]));
        let f = faces(&p);
        let near = |a: &Rgba<u8>, b: &Rgba<u8>| (0..3).all(|i| a[i].abs_diff(b[i]) < 6);
        for s in 0..4 { for y in [10, 500, 1000] { assert!(near(f[s].get_pixel(1023, y), f[(s + 1) % 4].get_pixel(0, y)), "side {s}") } }
        for x in [5, 500, 1000] { assert!(near(f[0].get_pixel(x, 0), f[4].get_pixel(x, 1023)) && near(f[0].get_pixel(x, 1023), f[5].get_pixel(x, 0))) }
    }
}
