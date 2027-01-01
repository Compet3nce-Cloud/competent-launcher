//! Pictures, videos and YouTube for themes and the wardrobe, in exactly the files the client makes itself: a video becomes a
//! "frame pack" (.ccv: a table, then jpgs) with its sound beside it (.ogg). ffmpeg and yt-dlp do the work; copies that are on the
//! computer already (also the client's own) are used.
use crate::{library, modrinth_app, net::{self, Check}, paths, task::{self, Task}, util};
use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};

/// Longest part of a video that can be used, and the longest YouTube video (seconds).
const MAX_THEME: f64 = 600.0;
const MAX_YOUTUBE: f64 = 3600.0;
/// Largest pictures of a theme's frame pack: what the client decodes in time. The launcher itself shows up to 4K, see `large`.
const MAX_W: u32 = 2560;
const MAX_H: u32 = 1440;
/// Width of the pictures on tiles: sharp on a 4K screen, too.
pub const TILE: u32 = 960;

// ---------- the programs ----------

fn exe(name: &str) -> String { if cfg!(windows) { format!("{name}.exe") } else { name.into() } }

pub fn tool(name: &str) -> Option<PathBuf> {
    let f = exe(name);
    let own = paths::tools().join(&f);
    if own.is_file() { return Some(own) }
    if let Some(p) = std::env::var_os("PATH") {
        if let Some(p) = std::env::split_paths(&p).filter(|d| d.is_absolute()).map(|d| d.join(&f)).find(|p| p.is_file()) { return Some(p) }
    }
    if cfg!(windows) {
        let w = paths::local().join("Microsoft").join("WinGet").join("Packages");
        let mut open: Vec<(PathBuf, u32)> = vec![(w, 0)];
        while let Some((d, deep)) = open.pop() {
            if d.join(&f).is_file() { return Some(d.join(&f)) }
            if deep < 3 { open.extend(util::subfolders(&d).into_iter().map(|s| (d.join(s), deep + 1))) }
        }
    }
    // the client downloaded them for itself
    let p = modrinth_app::profiles();
    util::subfolders(&p).into_iter().map(|i| paths::client_dir(&p.join(i)).join("tools").join(&f)).find(|p| p.is_file())
}

fn need(name: &str) -> Result<PathBuf> { tool(name).ok_or_else(|| anyhow!("{name} is missing")) }

/// What is there, and what a download would bring.
pub fn tools() -> Value {
    let f = tool("ffmpeg").is_some() && tool("ffprobe").is_some();
    let y = tool("yt-dlp").is_some();
    json!({"video": f, "youtube": f && y, "canDownload": cfg!(all(windows, target_arch = "x86_64")),
        "missing": if f { "" } else { "ffmpeg (about 120 MB, gyan.dev)" }, "missingYoutube": if y { "" } else { "yt-dlp (about 24 MB, github.com)" }})
}

const FFMPEG: &str = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip";
const YT_DLP: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/";

pub async fn get_tools(t: &Task, youtube: bool) -> Result<()> {
    fs::create_dir_all(paths::tools())?;
    if tool("ffmpeg").is_none() || tool("ffprobe").is_none() {
        t.status("Downloading ffmpeg");
        let sum = checksum(&text(&format!("{FFMPEG}.sha256")).await?, "")?;
        let zip = paths::tools().join("ffmpeg.zip");
        net::download(t, FFMPEG, &zip, &Check { sha256: Some(sum), ..Default::default() }, (0.0, 1.0)).await?;
        t.status("Unpacking ffmpeg");
        let z2 = zip.clone();
        let r = task::blocking(move || {
            let mut z = zip::ZipArchive::new(fs::File::open(&z2)?)?;
            for i in 0..z.len() {
                let mut f = z.by_index(i)?;
                // only these two, under fixed names
                for e in ["ffmpeg.exe", "ffprobe.exe"] {
                    if f.name().ends_with(&format!("/bin/{e}")) {
                        let part = paths::tools().join(format!("{e}.part"));
                        std::io::copy(&mut f, &mut fs::File::create(&part)?)?;
                        util::retry(|| fs::rename(&part, paths::tools().join(e)))?;
                    }
                }
            }
            Ok(())
        }).await;
        let _ = fs::remove_file(&zip);
        r?;
        if tool("ffmpeg").is_none() { bail!("The download did not contain ffmpeg") }
    }
    if youtube && tool("yt-dlp").is_none() { get_ytdlp(t).await? }
    Ok(())
}

async fn get_ytdlp(t: &Task) -> Result<()> {
    t.status("Downloading yt-dlp");
    let f = exe("yt-dlp");
    let sum = checksum(&text(&format!("{YT_DLP}SHA2-256SUMS")).await?, &f)?;
    net::download(t, &format!("{YT_DLP}{f}"), &paths::tools().join(&f), &Check { sha256: Some(sum), ..Default::default() }, (0.0, 1.0)).await
}

async fn text(url: &str) -> Result<String> { Ok(net::send(net::http().get(url), url).await?.text().await?) }

fn checksum(s: &str, file: &str) -> Result<String> {
    s.lines().filter(|l| file.is_empty() || l.trim().ends_with(&format!(" {file}"))).find_map(|l| l.split_whitespace().find(|w| w.len() == 64 && w.bytes().all(|b| b.is_ascii_hexdigit())))
        .map(str::to_lowercase).ok_or_else(|| anyhow!("There is no published checksum for the download"))
}

// ---------- running them ----------

/// Runs a program and hands over its lines. Its own words when it fails.
async fn lines(t: &Task, exe: PathBuf, args: &[String], mut line: impl FnMut(&str)) -> Result<()> {
    let mut c = util::command(&exe).args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().with_context(|| format!("{} could not be started", exe.display()))?;
    let mut out = BufReader::new(c.stdout.take().unwrap()).lines();
    let err = tokio::spawn(tail(c.stderr.take().unwrap()));
    loop {
        tokio::select! {
            l = out.next_line() => match l { Ok(Some(l)) => line(&l), _ => break },
            _ = stopped(t) => { let _ = c.kill().await; bail!("Stopped") }
        }
    }
    finish(c, err).await
}

async fn stopped(t: &Task) { while !t.stopped() { tokio::time::sleep(std::time::Duration::from_millis(150)).await } }

async fn tail(mut e: tokio::process::ChildStderr) -> String {
    let mut b = vec![];
    let _ = e.read_to_end(&mut b).await;
    let s = String::from_utf8_lossy(&b).to_string();
    s.lines().filter(|l| !l.trim().is_empty() && !l.starts_with("WARNING")).last().unwrap_or("").trim().trim_start_matches("ERROR: ").chars().take(300).collect()
}

async fn finish(mut c: tokio::process::Child, err: tokio::task::JoinHandle<String>) -> Result<()> {
    let ok = c.wait().await?.success();
    let e = err.await.unwrap_or_default();
    if !ok { if e.is_empty() { bail!("The video could not be converted") } else { bail!("{e}") } }
    Ok(())
}

fn s(a: &[&str]) -> Vec<String> { a.iter().map(|x| x.to_string()).collect() }
fn num(v: f64) -> String { format!("{v:.3}") }

// ---------- opening ----------

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Video {
    pub path: PathBuf,
    pub seconds: f64,
    pub width: u32,
    pub height: u32,
    pub fps: f64,
    pub sound: bool,
    pub title: Option<String>,
    pub url: Option<String>,
}

pub async fn probe(t: &Task, file: &Path) -> Result<Video> {
    let mut json = String::new();
    let mut a = s(&["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,avg_frame_rate:stream_disposition=attached_pic", "-of", "json"]);
    a.push(file.to_string_lossy().to_string());
    lines(t, need("ffprobe")?, &a, |l| json += l).await?;
    let v: Value = serde_json::from_str(&json)?;
    let empty = vec![];
    let st = v["streams"].as_array().unwrap_or(&empty);
    let pic = st.iter().find(|x| x["codec_type"] == "video" && x["disposition"]["attached_pic"] != 1).ok_or_else(|| anyhow!("There is no video in this file"))?;
    let r: Vec<f64> = pic["avg_frame_rate"].as_str().unwrap_or("0/1").split('/').filter_map(|x| x.parse().ok()).collect();
    let fps = if r.len() == 2 && r[1] > 0.0 { r[0] / r[1] } else { r.first().copied().unwrap_or(0.0) };
    let seconds = v["format"]["duration"].as_str().and_then(|x| x.parse().ok()).unwrap_or(0.0);
    if seconds <= 0.0 { bail!("The length of this video can't be read") }
    Ok(Video { path: file.into(), seconds, width: pic["width"].as_u64().unwrap_or(0) as u32, height: pic["height"].as_u64().unwrap_or(0) as u32, fps: if fps > 0.0 { fps } else { 30.0 },
        sound: st.iter().any(|x| x["codec_type"] == "audio"), title: None, url: None })
}

/// The plain address for anything that looks like a YouTube video, or none.
pub fn youtube_url(typed: &str) -> Option<String> {
    let mut x = typed.trim();
    for p in ["https://", "http://", "www.", "m.", "music."] { x = x.strip_prefix(p).unwrap_or(x) }
    let id = if let Some(r) = x.strip_prefix("youtu.be/") { r } else {
        let r = x.strip_prefix("youtube.com/")?;
        if let Some(q) = r.strip_prefix("watch?") { q.split('#').next()?.split('&').find_map(|p| p.strip_prefix("v="))? } else { ["shorts/", "embed/", "live/"].iter().find_map(|p| r.strip_prefix(p))? }
    };
    let id = id.split(['?', '&', '#', '/']).next()?;
    (id.len() == 11 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')).then(|| format!("https://www.youtube.com/watch?v={id}"))
}

fn work() -> Result<PathBuf> {
    let d = paths::cache().join("work").join(format!("{:016x}", rand::random::<u64>()));
    fs::create_dir_all(&d)?;
    Ok(d)
}

/// Throws away downloads and pieces of editors that are closed.
pub fn tidy() { let _ = fs::remove_dir_all(paths::cache().join("work")); }

pub async fn youtube(t: &Task, url: &str) -> Result<Video> {
    match try_youtube(t, url).await {
        Err(e) if !t.stopped() => {
            // YouTube changes often: try once more with a newer yt-dlp, when ours is an older one
            let own = paths::tools().join(exe("yt-dlp"));
            if tool("yt-dlp").as_ref() != Some(&own) || util::now() - util::mtime(&own) < 7 * 86_400_000 { return Err(e) }
            get_ytdlp(t).await?;
            try_youtube(t, url).await
        }
        r => r,
    }
}

async fn try_youtube(t: &Task, url: &str) -> Result<Video> {
    let yt = need("yt-dlp")?;
    let mut base = s(&["--ignore-config", "--no-playlist", "--encoding", "utf-8", "--ffmpeg-location"]);
    base.push(need("ffmpeg")?.parent().unwrap_or(Path::new(".")).to_string_lossy().to_string());
    if let Some(d) = tool("deno") { base.extend(["--js-runtimes".into(), format!("deno:{}", d.display())]) }
    t.status("Looking up the video");
    let mut ask = base.clone();
    ask.extend(s(&["--simulate", "--print", "%(duration)s", "--print", "%(is_live)s", "--print", "%(title)s", "--", url]));
    let mut info: Vec<String> = vec![];
    lines(t, yt.clone(), &ask, |l| info.push(l.to_string())).await?;
    if info.len() < 3 { bail!("YouTube gave no details for this video") }
    if info[1] == "True" { bail!("Live streams can't be used") }
    let seconds: f64 = info[0].parse().map_err(|_| anyhow!("The length of this video can't be read"))?;
    if seconds > MAX_YOUTUBE { bail!("This video is longer than an hour") }
    t.status("Downloading the video");
    let d = work()?;
    let mut get = base;
    get.extend(s(&["-f", "bv*[height<=2160][protocol^=http]+ba[protocol^=http]/b[protocol^=http]/bv*+ba/b", "-S", "res:2160,fps", "--merge-output-format", "mkv", "--newline", "--progress", "--no-part",
        "--progress-template", "download:CCP %(progress._percent_str)s", "-o", "source.%(ext)s", "-P"]));
    get.extend([d.to_string_lossy().to_string(), "--".into(), url.into()]);
    lines(t, yt, &get, |l| if let Some(p) = l.strip_prefix("CCP ").and_then(|p| p.trim().trim_end_matches('%').trim().parse::<f32>().ok()) { t.progress(p / 100.0) }).await?;
    t.status("Opening the video");
    let f = fs::read_dir(&d)?.flatten().map(|e| e.path()).find(|p| p.file_stem().is_some_and(|s| s == "source")).ok_or_else(|| anyhow!("YouTube sent no video"))?;
    let mut v = probe(t, &f).await?;
    v.title = Some(info[2].trim().into());
    v.url = Some(url.into());
    Ok(v)
}

/// A video the window can play, when it can't play the file itself: smaller and quick to make.
pub async fn playable(t: &Task, v: &Video) -> Result<PathBuf> {
    t.status("Preparing the preview");
    let out = work()?.join("play.mp4");
    let mut a = s(&["-nostdin", "-v", "error", "-y", "-progress", "pipe:1", "-i"]);
    a.push(v.path.to_string_lossy().to_string());
    a.extend(s(&["-sn", "-vf", "scale=iw*sar:ih,scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24", "-pix_fmt", "yuv420p", "-g", "30", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart"]));
    a.push(out.to_string_lossy().to_string());
    lines(t, need("ffmpeg")?, &a, |l| if let Some(us) = l.strip_prefix("out_time_us=").and_then(|x| x.parse::<f64>().ok()) { t.progress((us / 1e6 / v.seconds) as f32) }).await?;
    Ok(out)
}

// ---------- frame packs ----------

#[derive(Debug, Clone)]
pub struct Pack { pub width: u32, pub height: u32, pub fps: u32, pub count: u32, at: Vec<(u64, u32)> }

pub fn pack_open(f: &mut fs::File) -> Result<Pack> {
    let bad = || anyhow!("The saved video is damaged");
    f.seek(SeekFrom::Start(0))?;
    let mut h = [0u8; 20];
    f.read_exact(&mut h).map_err(|_| bad())?;
    let n = |i: usize| u32::from_le_bytes(h[i..i + 4].try_into().unwrap());
    let p = Pack { width: n(4), height: n(8), fps: n(12), count: n(16), at: vec![] };
    if n(0) != 0x31564343 || p.width == 0 || p.height == 0 || p.fps == 0 || p.count == 0 || p.count > 100_000 || p.width > 20_000 || p.height > 20_000 { return Err(bad()) }
    let mut b = vec![0u8; 12 * (p.count as usize + 1)];
    f.read_exact(&mut b).map_err(|_| bad())?;
    let size = f.metadata()?.len();
    let at: Vec<(u64, u32)> = b.chunks(12).map(|c| (u64::from_le_bytes(c[..8].try_into().unwrap()), u32::from_le_bytes(c[8..].try_into().unwrap()))).collect();
    if at.iter().any(|(a, n)| a.saturating_add(*n as u64) > size || *n > 64 << 20) { return Err(bad()) }
    Ok(Pack { at, ..p })
}

/// One jpg of a pack; the one after the last is its small square picture.
pub fn pack_frame(f: &mut fs::File, p: &Pack, i: u32) -> Result<Vec<u8>> {
    let (at, n) = *p.at.get(i as usize).ok_or_else(|| anyhow!("The saved video is damaged"))?;
    f.seek(SeekFrom::Start(at))?;
    let mut b = vec![0; n as usize];
    f.read_exact(&mut b)?;
    Ok(b)
}

/// The picture for the card of an item, made once. Videos show their middle.
pub fn thumb(kind: &str, id: &str) -> Result<PathBuf> {
    let it = library::item(kind, id)?;
    let src = PathBuf::from(it["source"].as_str().unwrap_or(""));
    if it["video"] != true { return crate::game::small(&src, TILE) }
    let to = paths::cache().join("small").join(format!("{kind}-{id}-{}-{TILE}.jpg", it["time"]));
    if !to.is_file() {
        let mut f = fs::File::open(&src)?;
        let p = pack_open(&mut f)?;
        let i = image::load_from_memory(&pack_frame(&mut f, &p, p.count / 2)?)?;
        let i = if i.width() > TILE { i.thumbnail(TILE, TILE * 4) } else { i };
        let mut b = std::io::Cursor::new(vec![]);
        i.to_rgb8().write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(&mut b, 84))?;
        util::write(&to, b.get_ref())?;
    }
    Ok(to)
}

/// The first picture in full size: shown until the video plays, or instead of it.
pub fn still(kind: &str, id: &str) -> Result<PathBuf> {
    let it = library::item(kind, id)?;
    let src = PathBuf::from(it["source"].as_str().unwrap_or(""));
    if it["video"] != true { return Ok(src) }
    let to = paths::cache().join("small").join(format!("{kind}-{id}-{}-still.jpg", it["time"]));
    if !to.is_file() {
        let mut f = fs::File::open(&src)?;
        let p = pack_open(&mut f)?;
        util::write(&to, &pack_frame(&mut f, &p, 0)?)?;
    }
    Ok(to)
}

/// Named after its pack, so that a new name or crop of the item does not make it again.
pub fn preview_file(kind: &str, id: &str, pack: &Path) -> PathBuf {
    let size = fs::metadata(pack).map(|m| m.len()).unwrap_or(0);
    paths::cache().join("previews").join(format!("{kind}-{id}-v{}x{size}.mp4", util::mtime(pack)))
}

/// Older ones of the same item.
fn drop_previews(kind: &str, id: &str, but: &Path) {
    for e in fs::read_dir(paths::cache().join("previews")).into_iter().flatten().flatten() {
        let n = e.file_name().to_string_lossy().to_string();
        let own = n.strip_prefix(&format!("{kind}-{id}-")).and_then(|r| r.strip_suffix(".mp4")).is_some_and(|r| r.trim_start_matches('v').bytes().all(|b| b.is_ascii_digit() || b == b'x'));
        if own && e.path() != but { let _ = fs::remove_file(e.path()); }
    }
}

/// A theme's video for the launcher in up to 4K, straight from the original: its frame pack is smaller than that.
async fn large(t: &Task, v: &Video, start: f64, length: f64, fps: u32) -> Result<PathBuf> {
    t.status("Preparing the video in 4K");
    let dir = paths::cache().join("previews");
    fs::create_dir_all(&dir)?;
    let to = dir.join(format!("new-{:016x}.part.mp4", rand::random::<u64>()));
    let mut a = s(&["-nostdin", "-v", "error", "-y", "-progress", "pipe:1", "-ss", &num(start), "-t", &num(length), "-i"]);
    a.push(v.path.to_string_lossy().to_string());
    a.extend(s(&["-an", "-sn"]));
    a.extend(s(MP4).into_iter().map(|x| if x.starts_with("scale=") { format!("fps={fps},scale=iw*sar:ih,{x}") } else { x }));
    a.push(to.to_string_lossy().to_string());
    let r = lines(t, need("ffmpeg")?, &a, |l| if let Some(us) = l.strip_prefix("out_time_us=").and_then(|x| x.parse::<f64>().ok()) { t.progress((us / 1e6 / length) as f32) }).await;
    if r.is_err() { let _ = fs::remove_file(&to); }
    r.map(|_| to)
}

/// The pack as a normal video, which the window plays with the graphics card and hardly any work.
pub async fn preview(t: &Task, kind: &str, id: &str) -> Result<PathBuf> {
    let it = library::item(kind, id)?;
    let src = PathBuf::from(it["source"].as_str().unwrap_or(""));
    let to = preview_file(kind, id, &src);
    if to.is_file() { return Ok(to) }
    t.status("Preparing the video");
    let dir = to.parent().unwrap().to_path_buf();
    fs::create_dir_all(&dir)?;
    drop_previews(kind, id, &to);
    unpack(t, &src, &to, f64::MAX, &s(MP4)).await?;
    Ok(to)
}

const MP4: &[&str] = &["-vf", "scale=w='min(3840,iw)':h='min(2160,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:out_range=tv,setsar=1", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart"];
/// A picture that moves: every button can show it, where a video for each would be far too much.
const WEBP: &[&str] = &["-vf", "fps=fps='min(20,source_fps)',scale=w='min(560,iw)':h=-1,setsar=1", "-c:v", "libwebp_anim", "-quality", "70", "-compression_level", "2", "-loop", "0"];

/// What the window plays for a video on a part of the look: a video for the two large parts, a moving picture for the small ones,
/// of which there are many (their first minute).
pub async fn part(t: &Task, src: &Path, to: &Path, large: bool) -> Result<()> {
    if to.is_file() { return Ok(()) }
    t.status("Preparing the video");
    if large { unpack(t, src, to, f64::MAX, &s(MP4)).await } else { unpack(t, src, to, 60.0, &s(WEBP)).await }
}

/// Makes a normal file of a pack, or of its first seconds.
async fn unpack(t: &Task, src: &Path, to: &Path, most: f64, how: &[String]) -> Result<()> {
    let mut f = fs::File::open(src)?;
    let p = pack_open(&mut f)?;
    let count = p.count.min((most * p.fps as f64).min(1e9) as u32).max(1);
    fs::create_dir_all(to.parent().unwrap())?;
    let part = to.with_extension(format!("part.{}", to.extension().and_then(|e| e.to_str()).unwrap_or("mp4")));
    let mut a = s(&["-nostdin", "-v", "error", "-y", "-f", "mjpeg", "-framerate"]);
    a.push(p.fps.to_string());
    a.extend(s(&["-i", "pipe:0", "-an"]));
    a.extend_from_slice(how);
    a.push(part.to_string_lossy().to_string());
    // (-nostdin only stops it from listening to keys)
    let mut c = util::command(need("ffmpeg")?).args(&a).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn()?;
    let err = tokio::spawn(tail(c.stderr.take().unwrap()));
    let mut pipe = c.stdin.take().unwrap();
    for i in 0..count {
        if t.stopped() { let _ = c.kill().await; let _ = fs::remove_file(&part); bail!("Stopped") }
        let b = pack_frame(&mut f, &p, i)?;
        if pipe.write_all(&b).await.is_err() { break }
        t.progress(i as f32 / count as f32);
    }
    drop(pipe);
    let r = finish(c, err).await;
    if r.is_err() { let _ = fs::remove_file(&part); }
    r?;
    // a sharper one came meanwhile
    if to.is_file() { let _ = fs::remove_file(&part); return Ok(()) }
    util::retry(|| fs::rename(&part, to))?;
    Ok(())
}

// ---------- converting ----------

#[derive(Deserialize, Clone, Debug, Default, Serialize)]
#[serde(default)]
pub struct Crop { pub x: f64, pub y: f64, pub width: f64, pub height: f64, pub fit: bool }

impl Crop {
    fn valid(&self) -> bool { self.x >= 0.0 && self.y >= 0.0 && self.width >= 0.01 && self.height >= 0.01 && self.x + self.width <= 1.001 && self.y + self.height <= 1.001 }
}

/// What the editor sends.
#[derive(Deserialize, Debug, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Save {
    pub kind: String,
    /// The item that is changed; none = a new one.
    pub id: Option<String>,
    pub name: String,
    /// A picture, or the video the editor has open; none keeps what the item has.
    pub image: Option<PathBuf>,
    pub video: Option<Video>,
    /// Seconds in the open video.
    pub start: f64,
    pub end: f64,
    pub sound: bool,
    pub crop: Option<Crop>,
    /// Where the open video begins in the original (a saved piece that is edited again).
    pub offset: f64,
    pub piece: bool,
}

/// The size of the part of you (or of the phone) a kind is on, in pixels of the game's model.
fn part_size(kind: &str) -> Option<(u32, u32)> { match kind { "capes" => Some((10, 16)), "shields" => Some((10, 20)), "wallpapers" => Some((30, 56)), _ => None } }

pub async fn save(t: &Task, r: Save) -> Result<String> {
    let kind = library::known(&r.kind)?;
    library::clean_name(kind, &r.name)?;
    let crop = r.crop.clone().filter(Crop::valid);
    let old = match &r.id { Some(id) => Some(library::info(kind, id)?), None => None };
    let mut info = old.clone().unwrap_or_else(|| json!({}));
    info["name"] = json!(r.name);
    if !r.piece { info["crop"] = json!(crop) }
    let folder = library::fresh()?;
    let mut sharp = None;
    let done = async {
        if let Some(p) = &r.image {
            info = json!({"name": r.name, "type": "image", "source": picture(p, &folder)?, "sound": false, "trimStart": 0.0, "trimEnd": 0.0, "crop": crop});
        } else if let Some(v) = &r.video {
            let (start, end) = (r.start.max(0.0), r.end.min(v.seconds));
            if end - start < 0.1 { bail!("The part is too short") }
            if end - start > MAX_THEME + 0.5 { bail!("The part may be 10 minutes long at most") }
            let sound = r.sound && v.sound;
            if sound { audio(t, v, start, end - start, &folder).await? }
            let mut width = 0;
            if let Some((w, h)) = part_size(kind) {
                let (pw, ph) = pack_size(kind, v, crop.as_ref(), w, h);
                width = pw;
                let f = cape_filter(crop.as_ref(), pw, ph);
                pack(t, v, start, end - start, (v.fps.round() as u32).clamp(1, 60), &f, &f, &folder).await?;
            } else {
                let fps = theme_fps(v, end - start);
                pack(t, v, start, end - start, fps, "scale=iw*sar:ih,crop='min(iw,ih)':'min(iw,ih)',scale=128:128:out_range=full,format=yuvj420p",
                    &format!("scale=iw*sar:ih,scale=w='min({MAX_W},iw)':h='min({MAX_H},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2:out_range=full,format=yuvj420p"), &folder).await?;
                // without it the launcher shows the pack
                if v.width > MAX_W || v.height > MAX_H { sharp = large(t, v, start, end - start, fps).await.ok(); }
            }
            let keep = |k: &str| old.as_ref().map(|o| o[k].clone()).unwrap_or(Value::Null);
            info = json!({"name": r.name, "type": if v.url.is_some() { "youtube" } else { "video" }, "source": "video.ccv", "audio": sound.then_some("sound.ogg"), "url": v.url,
                "original": if r.piece { keep("original") } else if v.url.is_some() { Value::Null } else { json!(v.path) }, "sound": sound,
                "trimStart": r.offset + start, "trimEnd": r.offset + end, "crop": if r.piece && part_size(kind).is_some() { keep("crop") } else { json!(crop) }});
            if width > 0 { info["width"] = json!(width) }
        } else if old.is_none() { bail!("Pick a picture or video first") } else if info["type"] != "image" && info["audio"].is_string() { info["sound"] = json!(r.sound) }
        t.check()?;
        let fresh = r.image.is_some() || r.video.is_some();
        // what is not set is left out, as the client does
        if let Some(o) = info.as_object_mut() { o.retain(|_, v| !v.is_null()) }
        match &r.id {
            Some(id) => library::update(kind, id, fresh.then_some(folder.as_path()), info.clone()).map(|_| id.clone()),
            None => library::publish(kind, &folder, info.clone()),
        }
    }.await;
    let _ = fs::remove_dir_all(&folder);
    if let Some(from) = sharp {
        let to = done.as_ref().ok().and_then(|id| library::item(kind, id).ok().map(|it| preview_file(kind, id, Path::new(it["source"].as_str().unwrap_or("")))));
        if to.as_ref().is_none_or(|to| util::retry(|| fs::rename(&from, to)).is_err()) { let _ = fs::remove_file(&from); }
        if let (Ok(id), Some(to)) = (&done, &to) { drop_previews(kind, id, to) }
        task::changed("library");
    }
    done
}

/// A video for a part of the look, in the size the client gives it. Returns its width.
pub async fn look(t: &Task, v: &Video, start: f64, end: f64, crop: Option<&Crop>, ratio: f64, most: (f64, f64), folder: &Path) -> Result<u32> {
    let (start, end) = (start.max(0.0), end.min(v.seconds));
    if end - start < 0.1 { bail!("The part is too short") }
    if end - start > MAX_THEME + 0.5 { bail!("The part may be 10 minutes long at most") }
    let crop = crop.filter(|c| c.valid() || c.fit);
    let whole = Crop { x: 0.0, y: 0.0, width: 1.0, height: 1.0, fit: false };
    let (w, h) = (v.width as f64, v.height as f64);
    let (w, h) = match crop {
        Some(c) if c.fit => (w, h),
        Some(c) => (w * c.width, h * c.height),
        None => (w.min(h * ratio), h.min(w / ratio)),
    };
    let k = (most.0 / w).min(most.1 / h).min(1.0);
    let even = |x: f64| ((x * k / 2.0).round() as u32).max(1) * 2;
    let f = cape_filter(crop.map(|c| if c.fit { &whole } else { c }), even(w), even(h));
    pack(t, v, start, end - start, (v.fps.round() as u32).clamp(1, 60), &f, &f, folder).await?;
    Ok(even(w))
}

/// The picture as the client can read it (png, jpg or bmp); others become png.
pub fn picture(p: &Path, folder: &Path) -> Result<String> {
    let b = fs::read(p).with_context(|| format!("{} can't be read", p.display()))?;
    let f = image::guess_format(&b).map_err(|_| anyhow!("This is not a picture the launcher can read"))?;
    let end = match f { image::ImageFormat::Png => "png", image::ImageFormat::Jpeg => "jpg", image::ImageFormat::Bmp => "bmp", _ => "" };
    let i = image::load_from_memory(&b).map_err(|_| anyhow!("This picture can't be read"))?;
    if !end.is_empty() && b.len() < 60 << 20 {
        fs::write(folder.join(format!("picture.{end}")), b)?;
        return Ok(format!("picture.{end}"));
    }
    i.save_with_format(folder.join("picture.png"), image::ImageFormat::Png)?;
    Ok("picture.png".into())
}

fn theme_fps(v: &Video, length: f64) -> u32 {
    let big = v.width.min(v.height) > 1080;
    (v.fps.round() as u32).min(if big || length > 60.0 { 30 } else { 60 }).max(1)
}

/// Pixels of a cape's pack: what the picture has to show, in whole multiples of the cape.
fn pack_size(kind: &str, v: &Video, crop: Option<&Crop>, w: u32, h: u32) -> (u32, u32) {
    let (vw, vh) = (v.width as f64, v.height as f64);
    let fit = crop.is_some_and(|c| c.fit);
    if kind == "wallpapers" {
        let ratio = w as f64 / h as f64;
        let mut x = vw;
        if let Some(c) = crop { if !c.fit { x *= c.width } } else { x *= (ratio * vh / vw).min(1.0) }
        if fit { x = x.max(vh * ratio) }
        let pw = ((x.min(600.0) / w as f64).round() as u32).max(1) * w;
        return (pw, pw / w * h);
    }
    let (cw, ch) = crop.map(|c| (c.width, c.height)).unwrap_or((1.0, 1.0));
    let (x, y) = (cw * vw / w as f64, ch * vh / h as f64);
    let k = (if fit { x.max(y) } else { x.min(y) }).round().clamp(12.0, 67.0) as u32;
    (w * k, h * k)
}

fn cape_filter(crop: Option<&Crop>, w: u32, h: u32) -> String {
    let size = format!("{w}:{h}");
    let mut f = String::from("scale=iw*sar:ih,setsar=1,");
    match crop {
        None => f += &format!("scale={size}:force_original_aspect_ratio=increase,crop={size}"),
        Some(c) if c.fit => f += &format!("scale={size}:force_original_aspect_ratio=decrease,pad={size}:-1:-1:black"),
        Some(c) => f += &format!("crop=w='max(2,iw*{:.5})':h='max(2,ih*{:.5})':x='iw*{:.5}':y='ih*{:.5}',scale={size}", c.width, c.height, c.x, c.y),
    }
    f + &format!(",setsar=1,scale={size}:out_range=full,format={}", if h < 400 { "yuvj444p" } else { "yuvj420p" })
}

async fn audio(t: &Task, v: &Video, start: f64, length: f64, folder: &Path) -> Result<()> {
    t.status("Saving the sound");
    let mut a = s(&["-nostdin", "-v", "error", "-y", "-ss", &num(start), "-t", &num(length), "-i"]);
    a.push(v.path.to_string_lossy().to_string());
    a.extend(s(&["-map", "0:a:0", "-vn", "-sn", "-map_metadata", "-1", "-ac", "2", "-ar", "44100", "-c:a", "libvorbis", "-q:a", "5"]));
    a.push(folder.join("sound.ogg").to_string_lossy().to_string());
    lines(t, need("ffmpeg")?, &a, |_| {}).await
}

#[allow(clippy::too_many_arguments)]
async fn pack(t: &Task, v: &Video, start: f64, length: f64, fps: u32, thumb: &str, filter: &str, folder: &Path) -> Result<()> {
    let ff = need("ffmpeg")?;
    let path = v.path.to_string_lossy().to_string();
    let mut a = s(&["-nostdin", "-v", "error", "-ss", &num(start + length / 2.0), "-i", &path, "-an", "-sn", "-frames:v", "1", "-vf", thumb, "-c:v", "mjpeg", "-q:v", "3", "-f", "image2pipe", "pipe:1"]);
    let small = util::command(&ff).args(&a).stdin(Stdio::null()).stderr(Stdio::null()).output().await?.stdout;
    if small.is_empty() { bail!("This video can't be read at {} s", num(start + length / 2.0)) }
    t.status("Converting the video");
    let most = (length * fps as f64).ceil() as u32 + 1;
    a = s(&["-nostdin", "-v", "error", "-ss", &num(start), "-t", &num(length), "-i", &path, "-an", "-sn", "-vf", &format!("fps={fps},{filter}"), "-frames:v", &most.to_string(), "-c:v", "mjpeg", "-q:v", "3", "-f", "image2pipe", "pipe:1"]);
    let mut c = util::command(&ff).args(&a).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()?;
    let err = tokio::spawn(tail(c.stderr.take().unwrap()));
    let mut input = c.stdout.take().unwrap();
    // room for the table comes first and is filled in at the end
    let mut out = tokio::io::BufWriter::with_capacity(1 << 20, tokio::fs::File::create(folder.join("video.ccv")).await?);
    let head = 20 + 12 * (most as usize + 1);
    out.write_all(&vec![0u8; head]).await?;
    let mut table: Vec<u8> = Vec::with_capacity(head);
    let (mut at, mut count, mut size) = (head as u64, 0u32, (0u32, 0u32));
    let mut split = Split::default();
    let mut buf = vec![0u8; 1 << 18];
    loop {
        let n = tokio::select! {
            n = input.read(&mut buf) => n?,
            _ = stopped(t) => { let _ = c.kill().await; bail!("Stopped") }
        };
        if n == 0 { break }
        split.push(&buf[..n]);
        while let Some((f, wh)) = split.next()? {
            if count == most { break }
            size = wh;
            table.extend(at.to_le_bytes());
            table.extend((f.len() as u32).to_le_bytes());
            out.write_all(&f).await?;
            at += f.len() as u64;
            count += 1;
            t.progress(count as f32 / most as f32);
        }
    }
    finish(c, err).await?;
    if count == 0 { bail!("There is no video in this part") }
    table.extend(at.to_le_bytes());
    table.extend((small.len() as u32).to_le_bytes());
    out.write_all(&small).await?;
    out.flush().await?;
    let mut f = out.into_inner().into_std().await;
    f.seek(SeekFrom::Start(0))?;
    let mut h: Vec<u8> = vec![];
    for x in [0x31564343, size.0, size.1, fps, count] { h.extend(x.to_le_bytes()) }
    h.extend(table);
    std::io::Write::write_all(&mut f, &h)?;
    f.sync_data()?;
    Ok(())
}

/// Takes ffmpeg's stream of jpgs apart by walking their markers.
#[derive(Default)]
struct Split { b: Vec<u8>, from: usize, at: usize, data: bool, size: (u32, u32) }

impl Split {
    fn push(&mut self, more: &[u8]) {
        if self.from > 0 { self.b.drain(..self.from); self.at -= self.from; self.from = 0 }
        self.b.extend_from_slice(more);
    }
    /// The next whole jpg and its size, or none until more comes.
    #[allow(clippy::type_complexity)]
    fn next(&mut self) -> Result<Option<(Vec<u8>, (u32, u32))>> {
        let b = &self.b;
        if self.at == self.from {
            if b.len() < self.from + 2 { return Ok(None) }
            if b[self.from..self.from + 2] != [0xFF, 0xD8] { bail!("Unexpected data from ffmpeg") }
            self.at += 2;
            self.data = false;
        }
        loop {
            if self.data {
                // picture data runs until an FF that is not stuffing (00) or a restart marker (D0-D7)
                let Some(i) = b[self.at..].iter().position(|x| *x == 0xFF).map(|i| self.at + i) else { self.at = b.len(); return Ok(None) };
                self.at = i;
                let Some(m) = b.get(i + 1) else { return Ok(None) };
                if *m == 0 || (0xD0..=0xD7).contains(m) { self.at = i + 2; continue }
                self.data = false;
            }
            if b.len() < self.at + 2 { return Ok(None) }
            if b[self.at] != 0xFF { bail!("Unexpected data from ffmpeg") }
            match b[self.at + 1] {
                0xFF => { self.at += 1; continue }
                0xD9 => {
                    let f = b[self.from..self.at + 2].to_vec();
                    self.at += 2;
                    self.from = self.at;
                    return Ok(Some((f, self.size)));
                }
                m => {
                    if b.len() < self.at + 10 { return Ok(None) }
                    let n = u16::from_be_bytes([b[self.at + 2], b[self.at + 3]]) as usize;
                    if b.len() < self.at + 2 + n { return Ok(None) }
                    if (0xC0..=0xC2).contains(&m) { self.size = (u16::from_be_bytes([b[self.at + 7], b[self.at + 8]]) as u32, u16::from_be_bytes([b[self.at + 5], b[self.at + 6]]) as u32) }
                    self.at += 2 + n;
                    self.data = m == 0xDA;
                }
            }
        }
    }
}

/// Opens an item in the editor again: from the original video when that is still there, otherwise from what was saved.
pub async fn edit(t: &Task, kind: &str, id: &str) -> Result<Value> {
    let it = library::item(kind, id)?;
    let info = library::info(kind, id)?;
    if it["video"] != true { return Ok(json!({"item": it, "info": info, "image": it["source"]})) }
    let mut v = reopen(t, &info, &library::dir(kind).join(id), Path::new(it["source"].as_str().unwrap_or(""))).await?;
    v["item"] = it;
    Ok(v)
}

/// The video of a saved folder (an item, or a part of the look), ready to be changed.
pub async fn reopen(t: &Task, info: &Value, folder: &Path, src: &Path) -> Result<Value> {
    let n = |k: &str| info[k].as_f64().unwrap_or(0.0);
    if let Some(o) = info["original"].as_str().map(PathBuf::from).filter(|p| p.is_file()) {
        if let Ok(v) = probe(t, &o).await {
            if v.seconds + 0.5 >= n("trimEnd") { return Ok(json!({"info": info, "video": v, "start": n("trimStart"), "end": n("trimEnd").min(v.seconds), "offset": 0, "piece": false})) }
        }
    }
    t.status("Opening the saved video");
    let d = work()?;
    let raw = d.join("frames.mjpeg");
    let src = src.to_path_buf();
    let r2 = raw.clone();
    let p = task::blocking(move || {
        let mut f = fs::File::open(&src)?;
        let p = pack_open(&mut f)?;
        let mut o = std::io::BufWriter::new(fs::File::create(&r2)?);
        for i in 0..p.count { std::io::Write::write_all(&mut o, &pack_frame(&mut f, &p, i)?)? }
        std::io::Write::flush(&mut o)?;
        Ok(p)
    }).await?;
    let out = d.join("piece.mkv");
    let mut a = s(&["-nostdin", "-v", "error", "-y", "-f", "mjpeg", "-framerate", &p.fps.to_string(), "-i"]);
    a.push(raw.to_string_lossy().to_string());
    // a sound that is there but turned off comes along
    let sound = info["audio"].as_str().filter(|x| paths::plain(x)).map(|x| folder.join(x)).filter(|p| p.is_file());
    if let Some(x) = &sound { a.extend(["-i".into(), x.to_string_lossy().to_string(), "-map".into(), "0:v:0".into(), "-map".into(), "1:a:0".into()]) }
    a.extend(s(&["-c", "copy"]));
    a.push(out.to_string_lossy().to_string());
    lines(t, need("ffmpeg")?, &a, |_| {}).await?;
    let _ = fs::remove_file(raw);
    let seconds = p.count as f64 / p.fps as f64;
    let v = Video { path: out, seconds, width: p.width, height: p.height, fps: p.fps as f64, sound: sound.is_some(), title: None, url: info["url"].as_str().map(str::to_string) };
    Ok(json!({"info": info, "video": v, "start": 0.0, "end": seconds, "offset": n("trimStart"), "piece": true}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn addresses() {
        for u in ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "youtu.be/dQw4w9WgXcQ?t=3", "https://m.youtube.com/watch?list=x&v=dQw4w9WgXcQ&t=1", "youtube.com/shorts/dQw4w9WgXcQ"] { assert_eq!(youtube_url(u).as_deref(), Some("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "{u}") }
        for u in ["https://example.com/watch?v=dQw4w9WgXcQ", "youtube.com/watch?v=short", "--exec", ""] { assert_eq!(youtube_url(u), None, "{u}") }
    }
    #[test]
    fn sums() {
        let h = "a".repeat(64);
        assert_eq!(checksum(&format!("{h}  yt-dlp.exe\n"), "yt-dlp.exe").unwrap(), h);
        assert!(checksum(&format!("{h}  yt-dlp_x86.exe"), "yt-dlp.exe").is_err());
    }
}
