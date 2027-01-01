//! What a game folder holds besides mods: worlds, servers, screenshots, replays, logs.
use crate::{nbt::{self, Tag}, paths, util};
use anyhow::{bail, Context, Result};
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

fn named(dir: PathBuf, name: &str) -> Result<PathBuf> {
    if !paths::plain(name) { bail!("This is not a file of the instance") }
    let p = dir.join(name);
    if !p.exists() { bail!("{name} is not there any more") }
    Ok(p)
}

// ---------- worlds ----------

pub fn worlds(game: &Path) -> Vec<Value> {
    let dir = game.join("saves");
    let mut out: Vec<Value> = util::subfolders(&dir).into_iter().filter_map(|folder| {
        let w = dir.join(&folder);
        let level = w.join("level.dat");
        if !level.is_file() { return None }
        let t = fs::read(&level).ok().and_then(|b| nbt::read(&b).ok());
        let d = t.as_ref().and_then(|t| t.get("Data"));
        let mode = d.and_then(|d| d.number("GameType")).map(|m| ["Survival", "Creative", "Adventure", "Spectator"].get(m as usize).copied().unwrap_or("")).unwrap_or("");
        let hard = d.and_then(|d| d.number("hardcore").or(d.get("difficulty_settings").and_then(|x| x.number("hardcore")))) == Some(1);
        let icon = w.join("icon.png");
        Some(json!({
            "folder": folder,
            "name": d.and_then(|d| d.text("LevelName")).filter(|s| !s.is_empty()).unwrap_or(&folder),
            "played": d.and_then(|d| d.number("LastPlayed")).unwrap_or_else(|| util::mtime(&level)),
            "mode": if hard { "Hardcore" } else { mode },
            "version": d.and_then(|d| d.get("Version")).and_then(|v| v.text("Name")).unwrap_or(""),
            "icon": icon.is_file().then_some(icon),
        }))
    }).collect();
    out.sort_by_key(|w| -w["played"].as_i64().unwrap_or(0));
    out
}

pub fn world_delete(game: &Path, world: &str) -> Result<()> { util::bin(&named(game.join("saves"), world)?) }

pub fn world_backup(game: &Path, world: &str) -> Result<PathBuf> {
    let from = named(game.join("saves"), world)?;
    let to = game.join("backups");
    fs::create_dir_all(&to)?;
    // the name Minecraft gives its own backups
    let mut file = to.join(format!("{}_{world}.zip", stamp()));
    let mut i = 2;
    while file.exists() { file = to.join(format!("{}_{world}-{i}.zip", stamp())); i += 1 }
    zip_folder(&from, &file, world)?;
    Ok(file)
}

fn zip_folder(from: &Path, to: &Path, top: &str) -> Result<()> {
    let part = to.with_extension("zip.part");
    let r = (|| -> Result<()> {
        let mut z = zip::ZipWriter::new(std::io::BufWriter::new(fs::File::create(&part)?));
        let how = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).compression_level(Some(3)).large_file(true);
        for (p, rel) in util::walk(from) {
            if rel == "session.lock" { continue }
            z.start_file(format!("{top}/{rel}"), how)?;
            std::io::copy(&mut fs::File::open(&p)?, &mut z)?;
        }
        z.finish()?.flush()?;
        Ok(())
    })();
    if r.is_err() { let _ = fs::remove_file(&part); return r }
    fs::rename(&part, to)?;
    Ok(())
}

/// 2027-01-31_18-05-09, in UTC.
pub fn stamp() -> String {
    let (y, m, d, s) = date(util::now() / 1000);
    format!("{y:04}-{m:02}-{d:02}_{:02}-{:02}-{:02}", s / 3600, s / 60 % 60, s % 60)
}

fn date(t: i64) -> (i64, i64, i64, i64) {
    let (days, s) = (t.div_euclid(86400), t.rem_euclid(86400));
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = z.rem_euclid(146097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + (m <= 2) as i64, m, doy - (153 * mp + 2) / 5 + 1, s)
}

// ---------- servers ----------

pub fn servers(game: &Path) -> Result<Vec<Value>> {
    let f = game.join("servers.dat");
    if !f.is_file() { return Ok(vec![]) }
    let t = nbt::read(&fs::read(&f)?)?;
    Ok(t.list("servers").iter().enumerate().filter(|(_, s)| s.number("hidden") != Some(1)).map(|(i, s)| json!({
        "index": i, "name": s.text("name").unwrap_or("Minecraft Server"), "address": s.text("ip").unwrap_or(""),
        "icon": s.text("icon").filter(|x| !x.is_empty()).map(|x| format!("data:image/png;base64,{}", x.replace(['\n', '\r'], ""))),
    })).collect())
}

/// Adds a server, changes one (index) or removes it (address none). The rest of the file stays as it is.
pub fn server_set(game: &Path, index: Option<usize>, was: &str, name: &str, address: Option<&str>) -> Result<()> {
    let f = game.join("servers.dat");
    let mut t = if f.is_file() { nbt::read(&fs::read(&f)?)? } else { Tag::Map(vec![("servers".into(), Tag::List(10, vec![]))]) };
    let mut list = t.list("servers").to_vec();
    if let Some(i) = index {
        if list.get(i).and_then(|s| s.text("ip")) != Some(was) { bail!("The list of servers changed meanwhile, try again") }
    }
    match (index, address) {
        (Some(i), None) => { list.remove(i); }
        (Some(i), Some(a)) => {
            if list[i].text("ip") != Some(a) { if let Tag::Map(m) = &mut list[i] { m.retain(|x| x.0 != "icon") } }
            list[i].set("name", Tag::Text(name.into()));
            list[i].set("ip", Tag::Text(a.into()));
        }
        (None, Some(a)) => list.push(Tag::Map(vec![("ip".into(), Tag::Text(a.into())), ("name".into(), Tag::Text(name.into())), ("hidden".into(), Tag::Byte(0))])),
        (None, None) => return Ok(()),
    }
    t.set("servers", Tag::List(10, list));
    util::write(&f, &nbt::write(&t))
}

/// Players, version and message of a server, asked as the game's server list does. Address may have a port.
pub async fn ping(address: &str) -> Result<Value> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let (host, port) = match address.rsplit_once(':') {
        Some((h, p)) if !h.contains(':') || h.ends_with(']') => (h.trim_matches(['[', ']']), p.parse::<u16>().context("The port is not a number")?),
        _ => (address, 25565),
    };
    let work = async {
        let mut s = tokio::net::TcpStream::connect((host, port)).await?;
        let t0 = std::time::Instant::now();
        let mut hello = vec![0u8, 0xFF, 0xFF, 0xFF, 0xFF, 0x0F]; // handshake, protocol -1
        var(host.len() as u32, &mut hello);
        hello.extend(host.as_bytes());
        hello.extend(port.to_be_bytes());
        hello.push(1);
        let mut out = vec![];
        var(hello.len() as u32, &mut out);
        out.extend(hello);
        out.extend([1, 0]);
        s.write_all(&out).await?;
        let mut left = 0u32;
        let mut heads = [0u32; 3]; // size of the packet, its id, size of the text
        for h in heads.iter_mut() {
            let mut shift = 0;
            loop {
                let b = s.read_u8().await?;
                *h |= ((b & 0x7F) as u32) << shift;
                shift += 7;
                if b & 0x80 == 0 || shift > 28 { break }
            }
            left = *h;
        }
        if heads[1] != 0 || left > 1 << 20 { bail!("This is not a Minecraft server") }
        let ms = t0.elapsed().as_millis() as u64;
        let mut b = vec![0; left as usize];
        s.read_exact(&mut b).await?;
        let v: Value = serde_json::from_slice(&b)?;
        Ok(json!({"online": v["players"]["online"], "max": v["players"]["max"], "version": v["version"]["name"], "motd": v["description"], "icon": v["favicon"], "ms": ms}))
    };
    match tokio::time::timeout(std::time::Duration::from_secs(5), work).await {
        Ok(r) => r.map_err(|_| anyhow::anyhow!("Not reachable")),
        Err(_) => bail!("Not reachable"),
    }
}

fn var(mut n: u32, out: &mut Vec<u8>) {
    while n > 0x7F { out.push((n & 0x7F | 0x80) as u8); n >>= 7 }
    out.push(n as u8);
}

// ---------- pictures and replays ----------

pub fn screenshots(game: &Path) -> Vec<Value> {
    let Ok(l) = fs::read_dir(game.join("screenshots")) else { return vec![] };
    l.flatten().filter(|e| matches!(e.path().extension().and_then(|x| x.to_str()).map(str::to_lowercase).as_deref(), Some("png" | "jpg" | "jpeg")))
        .map(|e| json!({"file": e.file_name().to_string_lossy(), "path": e.path(), "time": util::mtime(&e.path()), "size": e.metadata().map(|m| m.len()).unwrap_or(0)})).collect()
}

/// A small copy of a picture, made once.
pub fn small(path: &Path, width: u32) -> Result<PathBuf> {
    let to = paths::cache().join("small").join(format!("{}.jpg", util::sha1(format!("{}|{}|{width}|2", path.display(), util::mtime(path)).as_bytes())));
    if !to.is_file() {
        let i = image::open(path).with_context(|| format!("{} can't be read", path.display()))?;
        let i = if i.width() > width { i.thumbnail(width, width * 4) } else { i };
        let mut b = std::io::Cursor::new(vec![]);
        // a jpg has no see-through parts: they become black, whatever colour is under them
        let i = if i.color().has_alpha() {
            let a = i.to_rgba8();
            image::DynamicImage::ImageRgb8(image::RgbImage::from_fn(a.width(), a.height(), |x, y| { let p = a.get_pixel(x, y).0; image::Rgb([0, 1, 2].map(|c| (p[c] as u16 * p[3] as u16 / 255) as u8)) }))
        } else { i };
        i.to_rgb8().write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(&mut b, 84))?;
        util::write(&to, b.get_ref())?;
    }
    Ok(to)
}

pub fn replays(game: &Path) -> Vec<Value> {
    let Ok(l) = fs::read_dir(paths::client_dir(game).join("replays")) else { return vec![] };
    l.flatten().filter(|e| e.file_name().to_string_lossy().ends_with(".ccreplay")).filter_map(|e| {
        let (head, ticks) = replay(&e.path()).ok()?;
        let file = e.file_name().to_string_lossy().to_string();
        Some(json!({"file": file, "name": file.trim_end_matches(".ccreplay"), "path": e.path(), "where": head["where"], "server": head["server"], "minecraft": head["minecraft"],
            "time": head["date"].as_i64().unwrap_or_else(|| util::mtime(&e.path())), "seconds": ticks / 20, "size": e.metadata().map(|m| m.len()).unwrap_or(0)}))
    }).collect()
}

/// The head of a replay and how long it is, without reading what is in it.
fn replay(p: &Path) -> Result<(Value, i64)> {
    let mut f = std::io::BufReader::new(fs::File::open(p)?);
    let size = fs::metadata(p)?.len();
    fn int(f: &mut impl Read) -> Result<i32> { let mut b = [0; 4]; f.read_exact(&mut b)?; Ok(i32::from_be_bytes(b)) }
    if int(&mut f)? != 0x43435250 { bail!("This is not a replay") }
    int(&mut f)?;
    let n = int(&mut f)?;
    if n < 0 || n as u64 > size.min(1 << 20) { bail!("This replay is damaged") }
    let mut h = vec![0; n as usize];
    f.read_exact(&mut h)?;
    let c = int(&mut f)?;
    f.seek(SeekFrom::Current(c as i64))?;
    let mut ticks = 0i64;
    while int(&mut f).is_ok_and(|x| x == 0x50415254) {
        let (Ok(start), Ok(len), Ok(a), Ok(b)) = (int(&mut f), int(&mut f), int(&mut f), int(&mut f)) else { break };
        if a < 0 || b < 0 || len <= 0 || f.stream_position()? + a as u64 + b as u64 > size { break }
        ticks = start as i64 + len as i64;
        f.seek(SeekFrom::Current(a as i64 + b as i64))?;
    }
    Ok((serde_json::from_slice(&h)?, ticks))
}

/// A screenshot or replay of this instance.
pub fn media(game: &Path, kind: &str, file: &str) -> Result<PathBuf> {
    named(match kind { "screenshots" => game.join("screenshots"), "replays" => paths::client_dir(game).join("replays"), _ => bail!("Unknown kind") }, file)
}

// ---------- logs ----------

pub fn logs(game: &Path) -> Vec<Value> {
    let mut out = vec![];
    for (dir, crash) in [("logs", false), ("crash-reports", true)] {
        let Ok(l) = fs::read_dir(game.join(dir)) else { continue };
        for e in l.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            if n.ends_with(".log") || n.ends_with(".log.gz") || n.ends_with(".txt") { out.push(json!({"file": format!("{dir}/{n}"), "name": n, "crash": crash, "time": util::mtime(&e.path()), "size": e.metadata().map(|m| m.len()).unwrap_or(0)})) }
        }
    }
    out.sort_by_key(|v| -v["time"].as_i64().unwrap_or(0));
    out.truncate(60);
    out
}

/// The end of a log, at most this many bytes. Access tokens that got into it are left out.
pub fn log(game: &Path, file: &str, most: u64) -> Result<String> {
    let (dir, name) = file.split_once('/').unwrap_or(("logs", file));
    if !matches!(dir, "logs" | "crash-reports") { bail!("This is not a log") }
    let p = named(game.join(dir), name)?;
    let mut b = vec![];
    if name.ends_with(".gz") {
        flate2::read::GzDecoder::new(fs::File::open(&p)?).take(32 << 20).read_to_end(&mut b)?;
        if b.len() as u64 > most { b.drain(..b.len() - most as usize); }
    } else {
        let mut f = fs::File::open(&p)?;
        let n = f.metadata()?.len();
        if n > most { f.seek(SeekFrom::Start(n - most))?; }
        f.take(most).read_to_end(&mut b)?;
    }
    let s = String::from_utf8_lossy(&b);
    let mut s = s.trim_start_matches('\u{fffd}').to_string();
    for k in ["--accessToken", "accessToken=", "Session ID is"] {
        let mut from = 0;
        while let Some(i) = s[from..].find(k) {
            let a = from + i + k.len();
            let a = a + s[a..].len() - s[a..].trim_start_matches([' ', ',', '=', ':']).len();
            let b = s[a..].find([' ', ',', '\n', '\r', ']', ')']).map(|x| a + x).unwrap_or(s.len());
            s.replace_range(a..b, "***");
            from = a + 3;
        }
    }
    Ok(s)
}

/// The newest crash report after this moment, and the line that says what happened.
pub fn crash_since(game: &Path, t: i64) -> Option<Value> {
    let c = logs(game).into_iter().filter(|l| l["crash"] == true && l["time"].as_i64().unwrap_or(0) >= t).max_by_key(|l| l["time"].as_i64())?;
    let s = log(game, c["file"].as_str()?, 1 << 20).ok()?;
    let why = s.lines().find_map(|l| l.strip_prefix("Description: ")).unwrap_or("").to_string();
    let first = s.lines().skip_while(|l| !l.starts_with("Description: ")).skip(1).find(|l| !l.trim().is_empty()).unwrap_or("").to_string();
    Some(json!({"file": c["file"], "why": why, "error": first}))
}

/// A picture for an instance, from any picture file: square and not larger than needed.
pub fn icon(from: &Path, to: &Path) -> Result<()> {
    let i = image::open(from).context("This picture can't be read")?;
    let n = i.width().min(i.height());
    let i = i.crop_imm((i.width() - n) / 2, (i.height() - n) / 2, n, n);
    let i = if n > 256 { i.resize_exact(256, 256, image::imageops::FilterType::Triangle) } else { i };
    let mut b = std::io::Cursor::new(vec![]);
    i.write_to(&mut b, image::ImageFormat::Png)?;
    util::write(to, b.get_ref())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dates() {
        assert_eq!(date(0), (1970, 1, 1, 0));
        assert_eq!(date(1798761600), (2027, 1, 1, 0));
        assert_eq!(date(1709251199), (2024, 2, 29, 86399));
    }
    #[test]
    fn server_list() {
        let d = std::env::temp_dir().join(format!("cl-{:x}", rand::random::<u32>()));
        fs::create_dir_all(&d).unwrap();
        server_set(&d, None, "", "One", Some("a.example")).unwrap();
        server_set(&d, None, "", "Two", Some("b.example:1")).unwrap();
        assert!(server_set(&d, Some(0), "wrong", "x", None).is_err());
        server_set(&d, Some(0), "a.example", "x", None).unwrap();
        let s = servers(&d).unwrap();
        assert_eq!((s.len(), s[0]["name"].as_str()), (1, Some("Two")));
        fs::create_dir_all(d.join("logs")).unwrap();
        fs::write(d.join("logs/latest.log"), "x --accessToken, abc.def, y\n(Session ID is token:1:2)\nz").unwrap();
        let l = log(&d, "logs/latest.log", 1000).unwrap();
        assert!(!l.contains("abc") && !l.contains(":1:2") && l.ends_with("z"), "{l}");
        assert!(log(&d, "logs/../x", 10).is_err());
        fs::remove_dir_all(d).unwrap();
    }
}
