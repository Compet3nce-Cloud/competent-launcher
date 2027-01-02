//! Versions of Minecraft that are in no list, out of a jar of one's own: old ones, test versions, changed ones.
//!
//! The Modrinth App only starts versions it knows. So such an instance is one of the listed version that is closest to the jar
//! ("based on"), and the app is told to start the game through this program (a wrapper, as in the app's own settings). It
//! gets the whole command from the app, puts the jar in the place of the listed version's, and starts Java with it. The command
//! also holds the sign-in for the game: it is passed on as it is, and never written anywhere.
//!
//! In the game folder: custom-version/client.jar, client.json (when the jar came with a description), start.json (what to change).
use crate::{modrinth, modrinth_app, net::{self, Check}, paths, task::{self, Task}, util};
use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

pub const FOLDER: &str = "custom-version";
pub const FLAG: &str = "--start-version";

/// Kept in instance.json.
#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default, rename_all = "camelCase")]
pub struct Custom {
    pub id: String,
    /// The listed version the Modrinth App takes it for.
    pub base: String,
    pub loader: String,
    pub loader_version: String,
}

// ---------- what is in the jar ----------

pub struct Seen {
    pub jar: PathBuf,
    /// The description of the version, as the Minecraft Launcher keeps it beside the jar.
    pub about: Option<Value>,
    /// What it may be called in the lists, the best name first.
    names: Vec<String>,
    time: Option<String>,
    /// From before 1.6, when the game was still an applet.
    old: bool,
    /// Its names were not scrambled: 26.1 and later.
    open: bool,
    java: u32,
    sha1: String,
}

const MAIN: &str = "net/minecraft/client/main/Main.class";
const OLD: [&str; 6] = ["net/minecraft/client/Minecraft.class", "net/minecraft/client/MinecraftApplet.class", "com/mojang/minecraft/Minecraft.class", "com/mojang/minecraft/MinecraftApplet.class", "com/mojang/minecraft/RubyDung.class", "com/mojang/rubydung/RubyDung.class"];

type Zip = zip::ZipArchive<std::io::BufReader<fs::File>>;

fn open(p: &Path) -> Result<Zip> {
    let f = fs::File::open(p).with_context(|| format!("{} can't be opened", p.display()))?;
    zip::ZipArchive::new(std::io::BufReader::new(f)).context("This is not a jar, or it is damaged")
}

fn bytes(z: &mut Zip, name: &str, most: u64) -> Option<Vec<u8>> {
    let mut b = vec![];
    z.by_name(name).ok()?.take(most).read_to_end(&mut b).ok()?;
    Some(b)
}

fn game(z: &Zip) -> bool { std::iter::once(&MAIN).chain(&OLD).any(|n| z.index_for_name(n).is_some()) }

/// The jar behind what was picked: itself, the one in a zip, or the one in a folder of .minecraft/versions.
fn jar_of(p: &Path) -> Result<(PathBuf, Option<Value>)> {
    if p.is_dir() {
        let name = p.file_name().unwrap_or_default().to_string_lossy().to_string();
        let own = p.join(format!("{name}.jar"));
        let jars: Vec<PathBuf> = fs::read_dir(p)?.flatten().map(|e| e.path()).filter(|f| f.extension().is_some_and(|x| x.eq_ignore_ascii_case("jar"))).collect();
        let jar = if own.is_file() { own } else { match &jars[..] { [one] => one.clone(), [] => bail!("There is no jar in this folder"), _ => bail!("There is more than one jar in this folder. Pick the right one") } };
        return jar_of(&jar);
    }
    let mut z = open(p)?;
    if !game(&z) {
        let names: Vec<String> = z.file_names().map(str::to_string).collect();
        let jars: Vec<&String> = names.iter().filter(|n| n.to_lowercase().ends_with(".jar") && !n.contains("__MACOSX")).collect();
        let zipped = p.extension().is_some_and(|x| x.eq_ignore_ascii_case("zip"));
        if let (true, [jar]) = (zipped, &jars[..]) {
            let stem = Path::new(jar.as_str()).file_stem().unwrap_or_default().to_string_lossy().to_string();
            if !paths::plain(&stem) { bail!("The jar in this zip has a name that can't be used") }
            let d = paths::cache().join("versions").join(&util::sha1(format!("{}|{}", p.display(), util::mtime(p)).as_bytes())[..16]);
            fs::create_dir_all(&d)?;
            let to = d.join(format!("{stem}.jar"));
            let mut e = z.by_name(jar)?.take(300 << 20);
            std::io::copy(&mut e, &mut fs::File::create(&to)?)?;
            drop(e);
            let about = names.iter().filter(|n| n.to_lowercase().ends_with(".json")).find_map(|n| serde_json::from_slice::<Value>(&bytes(&mut z, n, 4 << 20)?).ok().filter(|v| v["mainClass"].is_string()));
            return Ok((to, about));
        }
        return Ok((p.to_path_buf(), None));
    }
    Ok((p.to_path_buf(), util::load_json::<Value>(&p.with_file_name(format!("{}.json", p.file_stem().unwrap_or_default().to_string_lossy()))).ok().filter(|v| v["mainClass"].is_string())))
}

fn description(b: &[u8]) -> Option<Value> { serde_json::from_slice::<Value>(b.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(b)).ok().filter(|v| v["mainClass"].is_string() && v["downloads"]["client"]["url"].is_string()) }

/// The description in something that has no jar: Mojang's own test versions are zips with only that, and it says where the jar is.
fn only_described(p: &Path) -> Option<Value> {
    if p.is_dir() {
        let l: Vec<PathBuf> = fs::read_dir(p).ok()?.flatten().map(|e| e.path()).collect();
        let is = |f: &PathBuf, x: &str| f.extension().is_some_and(|e| e.eq_ignore_ascii_case(x));
        if l.iter().any(|f| is(f, "jar")) { return None }
        return l.iter().filter(|f| is(f, "json")).find_map(|f| description(&fs::read(f).ok()?));
    }
    if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("json")) { return description(&fs::read(p).ok()?) }
    let mut z = open(p).ok()?;
    let names: Vec<String> = z.file_names().map(str::to_string).collect();
    if game(&z) || names.iter().any(|n| n.to_lowercase().ends_with(".jar")) { return None }
    names.iter().filter(|n| n.to_lowercase().ends_with(".json")).find_map(|n| description(&bytes(&mut z, n, 4 << 20)?))
}

/// What was picked, with the jar fetched when there is only its description.
async fn whole(t: &Task, p: &Path) -> Result<PathBuf> {
    let q = p.to_path_buf();
    let Some(a) = task::blocking(move || Ok(only_described(&q))).await? else {
        if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("json")) { bail!("This file doesn't describe a version of Minecraft") }
        return Ok(p.to_path_buf());
    };
    let c = &a["downloads"]["client"];
    let (Some(url), Some(sha)) = (c["url"].as_str().filter(|u| u.starts_with("https://")), c["sha1"].as_str().filter(|s| s.len() == 40 && s.bytes().all(|b| b.is_ascii_hexdigit()))) else { bail!("The description of this version names no jar that can be downloaded") };
    let name = Some(tidy(a["id"].as_str().unwrap_or(""))).filter(|n| !n.is_empty()).unwrap_or_else(|| "version".into());
    let to = paths::cache().join("versions").join(sha).join(format!("{name}.jar"));
    t.status("Downloading the jar");
    net::download(t, &moved(url), &to, &Check { size: c["size"].as_u64(), sha1: Some(sha.into()), ..Default::default() }, (0.0, 1.0)).await?;
    util::save_json(&to.with_file_name(format!("{name}.json")), &a)?;
    Ok(to)
}

/// A name that can also be a part of a folder's name.
fn tidy(s: &str) -> String {
    let s: String = s.trim().replace(" - ", "-").chars().map(|c| if c.is_ascii_alphanumeric() || "._-+".contains(c) { c } else { '_' }).take(48).collect();
    s.trim_matches(['.', '_']).to_string()
}

pub fn read(p: &Path, called: &str) -> Result<Seen> {
    let (jar, about) = jar_of(p)?;
    let mut z = open(&jar)?;
    let has = |z: &Zip, n: &str| z.index_for_name(n).is_some();
    if !game(&z) {
        if ["fabric.mod.json", "quilt.mod.json", "META-INF/mods.toml", "META-INF/neoforge.mods.toml", "mcmod.info"].iter().any(|n| has(&z, n)) { bail!("This is a mod, not a version of Minecraft. Make an instance first, then add it under Mods") }
        if has(&z, "install_profile.json") { bail!("This is the installer of a mod loader. Pick the loader under Mod loader instead") }
        if z.file_names().any(|n| n.starts_with("net/minecraft/server/") || n.starts_with("net/minecraft/bundler/")) { bail!("This is the jar of a server. The one of the game itself is needed (client.jar)") }
        bail!("There is no Minecraft in this jar");
    }
    if let Some(i) = about.as_ref().and_then(|a| a["inheritsFrom"].as_str()) { bail!("This one is only an addition to Minecraft {i}. Pick {i} from the list, and its mod loader below") }
    let old = !has(&z, MAIN);
    let own: Value = bytes(&mut z, "version.json", 1 << 20).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null);
    let stem = if called.is_empty() { jar.file_stem().unwrap_or_default().to_string_lossy().to_string() } else { called.to_string() };
    let mut names: Vec<String> = vec![];
    for n in [about.as_ref().and_then(|a| a["id"].as_str()), own["id"].as_str().and_then(|s| s.split(" / ").next()), own["name"].as_str(), Some(stem.as_str())].into_iter().flatten() {
        let n = tidy(n);
        if !n.is_empty() && !names.contains(&n) { names.push(n) }
    }
    if names.is_empty() { names.push("custom".into()) }
    let time = own["build_time"].as_str().or(about.as_ref().and_then(|a| a["releaseTime"].as_str())).map(str::to_string);
    // the class file says for which Java it was made: 52 is 8
    let first = if old { OLD.iter().find(|n| has(&z, n)).unwrap() } else { &MAIN };
    let class = bytes(&mut z, first, 8).filter(|b| b.len() == 8).map(|b| u16::from_be_bytes([b[6], b[7]]) as u32).unwrap_or(52);
    let java = class.saturating_sub(44).max(8).max(about.as_ref().and_then(|a| a["javaVersion"]["majorVersion"].as_u64()).unwrap_or(0) as u32);
    Ok(Seen { names, time, old, open: !old && has(&z, "net/minecraft/world/level/Level.class"), java, sha1: util::sha1_file(&jar)?, jar, about })
}

// ---------- which listed version is closest ----------

struct Listed { id: String, kind: String, time: String }

async fn listed() -> Result<Vec<Listed>> {
    let s = |v: &Value| v.as_str().unwrap_or("").to_string();
    Ok(modrinth::manifest().await?["versions"].as_array().into_iter().flatten().map(|v| Listed { id: s(&v["id"]), kind: s(&v["type"]), time: s(&v["releaseTime"]) }).collect())
}

/// Not the jokes of the first of April, which are far from the versions around them.
fn usual(v: &Listed) -> bool {
    if v.kind != "snapshot" { return true }
    let b = v.id.as_bytes();
    let week = b.len() == 6 && b[2] == b'w' && [0, 1, 3, 4].iter().all(|&i| b[i].is_ascii_digit()) && b[5].is_ascii_lowercase();
    (week || ["-pre", "-rc", "-snapshot-"].iter().any(|x| v.id.contains(x)) && b[0].is_ascii_digit()) && !v.time[4..].starts_with("-04-01")
}

/// The last one before this moment, among those that start the same way. 1.6 came with another start.
fn near(all: &[Listed], time: &str, old: bool) -> Option<String> {
    let border = all.iter().find(|v| v.id == "1.6").or(all.iter().find(|v| v.id == "1.6.1")).map(|v| v.time.clone()).unwrap_or_else(|| "2013-06-25".into());
    let cut = |s: &str| s.chars().take(19).collect::<String>();
    let mut l: Vec<&Listed> = all.iter().filter(|v| usual(v) && (v.time < border) == old).collect();
    l.sort_by(|a, b| a.time.cmp(&b.time));
    l.iter().rev().find(|v| cut(&v.time) <= cut(time)).or(l.first()).map(|v| v.id.clone())
}

/// A listed version whose name is a part of this one: 1.8.9 in 1.8.9-MyEdit.
fn within(all: &[Listed], name: &str) -> Option<String> {
    let low = name.to_lowercase();
    let edge = |c: Option<char>| c.is_none_or(|c| !c.is_ascii_alphanumeric() && c != '.');
    all.iter().filter(|v| { let id = v.id.to_lowercase(); low.match_indices(&id).any(|(i, _)| edge(low[..i].chars().last()) && edge(low[i + id.len()..].chars().next())) }).max_by_key(|v| v.id.len()).map(|v| v.id.clone())
}

/// For a1.0.1 the one before it among the alphas, and so on: a, b, c, inf, rd.
fn sibling(all: &[Listed], name: &str) -> Option<String> {
    let word = |s: &str| s.to_lowercase().chars().take_while(|c| c.is_ascii_alphabetic()).collect::<String>();
    let w = word(name);
    if !matches!(w.as_str(), "a" | "b" | "c" | "in" | "inf" | "rd") || !name[w.len()..].starts_with(|c: char| c.is_ascii_digit() || c == '-') { return None }
    let mut l: Vec<&Listed> = all.iter().filter(|v| word(&v.id) == w).collect();
    l.sort_by(|a, b| util::mc_cmp(&a.id, &b.id));
    l.iter().rev().find(|v| util::mc_cmp(&v.id, name).is_le()).or(l.first()).map(|v| v.id.clone())
}

fn java_of(v: &Value) -> u32 { v["javaVersion"]["majorVersion"].as_u64().unwrap_or(8) as u32 }
fn old_start(v: &Value) -> bool { v["mainClass"].as_str() != Some("net.minecraft.client.main.Main") }

/// The listed version to take it for, and whether that is known or only a guess.
async fn base(s: &Seen) -> Result<(String, bool)> {
    let all = listed().await?;
    if let Some(v) = s.names.iter().find_map(|n| all.iter().find(|v| v.id == *n)) { return Ok((v.id.clone(), true)) }
    let named = s.names.iter().find_map(|n| within(&all, n).or_else(|| sibling(&all, n).filter(|_| s.old)));
    let (mut b, sure) = match (&s.time, named) {
        (Some(t), _) => (near(&all, t, s.old), true),
        (None, Some(n)) => (Some(n), true),
        _ => (near(&all, if s.old { "2011-07-08" } else { "2017-09-19" }, s.old), false),
    };
    // it also has to come with the right Java, and that is the app's choice
    if let Some(x) = &b {
        if java_of(&modrinth::details(x).await?) < s.java {
            b = None;
            for x in ["1.17.1", "1.20.4", "1.21.11", "26.2"] { if java_of(&modrinth::details(x).await?) >= s.java { b = Some(x.into()); break } }
        }
    }
    b.map(|b| (b, sure)).ok_or_else(|| anyhow!("No version in the list comes with Java {}, which this jar needs", s.java))
}

/// Why it can't be taken for this version, if so.
fn clash(s: &Seen, base: &str, about: &Value) -> Option<String> {
    if old_start(about) != s.old { return Some(format!("This jar starts in another way than Minecraft {base}. Base it on a version {}", if s.old { "before 1.6" } else { "from 1.6 on" })) }
    let j = java_of(about);
    (j < s.java).then(|| format!("This jar needs Java {}, and Minecraft {base} comes with Java {j}. Base it on a newer version", s.java))
}

// ---------- mod loaders ----------

/// Fabric's table of names for a version: which one, and where it is.
async fn names_for(s: &Seen, base: &str) -> Result<Option<(String, String)>> {
    if s.old { return Ok(None) }
    let home = format!("{}/maven/", modrinth::meta());
    for n in &s.names { if modrinth::fabric_knows(n).await? { return Ok(Some((n.clone(), home))) } }
    // where nothing was scrambled the table is empty, and the same for all
    if s.open { if modrinth::fabric_knows(base).await? { return Ok(Some((base.into(), home))) } }
    // Fabric itself knows a few test versions more
    for n in s.names.iter().filter(|n| n.starts_with(|c: char| c.is_ascii_digit())) {
        let u = format!("https://meta.fabricmc.net/v2/versions/intermediary/{n}");
        if let Ok(v) = net::cached(&u, 86400).await { if v.as_array().is_some_and(|a| a.iter().any(|x| x["version"] == **n)) { return Ok(Some((n.clone(), "https://maven.fabricmc.net/".into()))) } }
    }
    Ok(None)
}

/// For the window: what this jar is, and what goes with it.
pub async fn look(p: &Path, on: &str) -> Result<Value> {
    let q = whole(&task::silent(), p).await?;
    let s = task::blocking(move || read(&q, "")).await?;
    let (b, sure) = if on.is_empty() { base(&s).await? } else { (on.to_string(), true) };
    let about = modrinth::details(&b).await?;
    // nothing was changed in it: then it is simply the listed version, with every loader
    if about["downloads"]["client"]["sha1"].as_str() == Some(&s.sha1) { return Ok(json!({"same": b})) }
    let fabric = names_for(&s, &b).await?.is_some();
    let patch = |n: &str| json!({"ok": false, "why": format!("{n} rebuilds the original jar of a listed version, so it can't take another one.")});
    Ok(json!({
        "id": s.names[0], "file": p.file_name().map(|n| n.to_string_lossy().to_string()), "base": b, "sure": sure, "problem": clash(&s, &b, &about), "java": s.java, "described": s.about.is_some() && !s.old,
        "loaders": {
            "fabric": {"ok": fabric, "why": if fabric { "" } else if s.old { "Fabric exists from Minecraft 1.14 on." } else { "Fabric doesn't know this version." }},
            "forge": patch("Forge"), "neoforge": patch("NeoForge"),
            "quilt": {"ok": false, "why": "Quilt only knows listed versions."}, "vanilla": {"ok": true, "why": ""},
        },
    }))
}

// ---------- getting it ready ----------

/// What this program changes in the command of the Modrinth App.
#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default, rename_all = "camelCase")]
pub struct Start {
    pub id: String,
    pub base: String,
    pub loader: String,
    pub loader_version: String,
    /// The class to start, when it is another one.
    pub main: Option<String>,
    pub jvm: Vec<String>,
    /// Libraries in front of the others.
    pub add: Vec<PathBuf>,
    /// All the libraries, when it has its own.
    pub libraries: Option<Vec<PathBuf>>,
    pub natives: Option<PathBuf>,
    pub assets: Option<(PathBuf, String)>,
}

fn here() -> (&'static str, &'static str) { if cfg!(windows) { ("windows", ";") } else if cfg!(target_os = "macos") { ("osx", ":") } else { ("linux", ":") } }

fn rules(l: &Value, os: &str) -> bool {
    let Some(r) = l["rules"].as_array() else { return true };
    let mut yes = false;
    for r in r {
        if !r["features"].is_null() || r["os"]["name"].as_str().is_some_and(|n| n != os) || r["os"]["arch"].as_str().is_some_and(|a| a != "x86_64") || !r["os"]["version"].is_null() && os == "windows" { continue }
        yes = r["action"] == "allow";
    }
    yes
}

/// group:name:version[:classifier] as a path in a maven folder.
fn maven(name: &str) -> Option<String> {
    let p: Vec<&str> = name.split(':').collect();
    if p.len() < 3 { return None }
    Some(format!("{}/{}/{}/{}-{}{}.jar", p[0].replace('.', "/"), p[1], p[2], p[1], p[2], p.get(3).map(|c| format!("-{c}")).unwrap_or_default()))
}

/// Mojang's files moved; old descriptions still name the old places.
fn moved(url: &str) -> String { url.replacen("https://launcher.mojang.com/", "https://piston-data.mojang.com/", 1).replacen("https://launchermeta.mojang.com/", "https://piston-meta.mojang.com/", 1) }

struct Get { url: String, to: PathBuf, check: Check }

fn file(v: &Value, rel: &str) -> Result<Get> {
    let url = v["url"].as_str().filter(|u| u.starts_with("https://")).ok_or_else(|| anyhow!("{rel} can't be downloaded: the description of this version names no address for it"))?;
    let to = paths::inside(&paths::root().join("libraries"), rel).ok_or_else(|| anyhow!("The description of this version names a path that can't be used"))?;
    Ok(Get { url: moved(url), to, check: Check { size: v["size"].as_u64(), sha1: v["sha1"].as_str().map(str::to_string), ..Default::default() } })
}

/// The libraries a description asks for: those to start with, and those with native files to unpack.
fn libraries(about: &Value, os: &str) -> Result<(Vec<Get>, Vec<Get>)> {
    let (mut on, mut natives) = (vec![], vec![]);
    for l in about["libraries"].as_array().into_iter().flatten().filter(|l| rules(l, os)) {
        let name = l["name"].as_str().unwrap_or("");
        let d = &l["downloads"];
        if let Some(c) = l["natives"][os].as_str() {
            let c = c.replace("${arch}", "64");
            let v = &d["classifiers"][&c];
            if !v.is_null() { natives.push(file(v, v["path"].as_str().unwrap_or(""))?) }
        }
        if !d["artifact"].is_null() { on.push(file(&d["artifact"], &d["artifact"]["path"].as_str().map(str::to_string).or(maven(name)).unwrap_or_default())?) }
        else if d.is_null() && l["natives"].is_null() {
            let rel = maven(name).ok_or_else(|| anyhow!("The description of this version names a library that can't be read: {name}"))?;
            on.push(file(&json!({"url": format!("{}/{rel}", l["url"].as_str().unwrap_or("https://libraries.minecraft.net").trim_end_matches('/'))}), &rel)?);
        }
    }
    Ok((on, natives))
}

async fn fetch(t: &Task, what: &str, l: Vec<Get>) -> Result<()> {
    use futures_util::{StreamExt, TryStreamExt};
    let (all, done) = (l.len().max(1) as f32, std::sync::atomic::AtomicUsize::new(0));
    if !l.is_empty() { t.status(what) }
    let done = &done;
    futures_util::stream::iter(l).map(|g| async move {
        let there = if g.check.sha1.is_some() { net::good(&g.to, &g.check) } else { g.to.is_file() };
        if !there { net::download(t, &g.url, &g.to, &g.check, (done.load(std::sync::atomic::Ordering::Relaxed) as f32 / all, 0.0)).await? }
        t.progress((done.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1) as f32 / all);
        anyhow::Ok(())
    }).buffer_unordered(12).try_collect::<Vec<()>>().await?;
    Ok(())
}

/// Sounds and languages. What the Modrinth App has already is taken from there.
async fn assets(t: &Task, a: &Value) -> Result<(PathBuf, String)> {
    let dir = paths::root().join("assets");
    let id = a["id"].as_str().filter(|i| paths::plain(i)).ok_or_else(|| anyhow!("The description of this version names no sounds"))?;
    // the same name may stand for other files in another version
    let name = format!("{id}-{}", a["sha1"].as_str().filter(|s| paths::plain(s)).unwrap_or("x").chars().take(8).collect::<String>());
    let f = dir.join("indexes").join(format!("{name}.json"));
    let mut g = file(a, "x")?;
    g.to = f.clone();
    fetch(t, "Downloading the sounds", vec![g]).await?;
    let v: Value = util::load_json(&f)?;
    let theirs = modrinth_app::data().join("meta").join("assets").join("objects");
    let mut l = vec![];
    for o in v["objects"].as_object().into_iter().flatten().map(|x| x.1) {
        let (Some(h), Some(size)) = (o["hash"].as_str().filter(|h| h.len() == 40 && h.bytes().all(|b| b.is_ascii_hexdigit())), o["size"].as_u64()) else { bail!("The list of sounds is damaged") };
        let rel = Path::new(&h[..2]).join(h);
        let to = dir.join("objects").join(&rel);
        let right = |p: &Path| fs::metadata(p).is_ok_and(|m| m.len() == size);
        if right(&to) { continue }
        let c = Check { size: Some(size), sha1: Some(h.into()), ..Default::default() };
        if right(&theirs.join(&rel)) && util::copy(&theirs.join(&rel), &to).is_ok() && net::good(&to, &c) { continue }
        l.push(Get { url: format!("https://resources.download.minecraft.net/{}/{h}", &h[..2]), to, check: c });
    }
    fetch(t, "Downloading the sounds", l).await?;
    Ok((dir, name))
}

fn unpack(from: &[Get], to: &Path) -> Result<()> {
    fs::create_dir_all(to)?;
    for g in from {
        let mut z = open(&g.to)?;
        for i in 0..z.len() {
            let mut e = z.by_index(i)?;
            let n = e.name().to_string();
            if n.ends_with('/') || n.starts_with("META-INF") { continue }
            let Some(p) = paths::inside(to, &n) else { continue };
            if let Some(d) = p.parent() { fs::create_dir_all(d)? }
            if !p.is_file() { std::io::copy(&mut e, &mut fs::File::create(&p)?)?; }
        }
    }
    Ok(())
}

/// What is known about a jar before its instance is made, so that one that can't work never gets a folder.
pub struct Ready { pub seen: Seen, pub custom: Custom }

pub async fn check(t: &Task, p: &Path, called: &str, on: &str, loader: &str, loader_version: &str) -> Result<Ready> {
    let (q, n) = (whole(t, p).await?, called.to_string());
    let seen = task::blocking(move || read(&q, &n)).await?;
    let b = if on.is_empty() { base(&seen).await?.0 } else { on.to_string() };
    if let Some(w) = clash(&seen, &b, &modrinth::details(&b).await?) { bail!("{w}") }
    if !matches!(loader, "vanilla" | "fabric") { bail!("{} doesn't work with a jar of your own", modrinth::name(loader)) }
    let mut version = loader_version.to_string();
    if loader == "fabric" {
        if names_for(&seen, &b).await?.is_none() { bail!("Fabric doesn't know this version. Take Vanilla") }
        if version.is_empty() { version = modrinth::newest_loader("fabric", &b).await? }
    } else { version.clear() }
    Ok(Ready { custom: Custom { id: seen.names[0].clone(), base: b, loader: loader.into(), loader_version: version }, seen })
}

/// Puts the jar into the game folder with everything it needs to start.
pub async fn prepare(t: &Task, game: &Path, r: &Ready) -> Result<()> {
    let (c, s) = (&r.custom, &r.seen);
    let d = game.join(FOLDER);
    t.status("Getting the version ready");
    let (from, to, about) = (s.jar.clone(), d.join("client.jar"), s.about.clone());
    task::blocking(move || {
        if from != to { util::copy(&from, &to)? }
        if let Some(a) = about { util::save_json(&to.with_extension("json"), &a)? }
        Ok(())
    }).await?;
    let os = here().0;
    let mut st = Start { id: c.id.clone(), base: c.base.clone(), loader: c.loader.clone(), loader_version: c.loader_version.clone(), ..Default::default() };
    // versions from before 1.6 all start with the same libraries and sounds
    if let Some(a) = s.about.as_ref().filter(|_| !s.old) {
        let listed = modrinth::details(&c.base).await?;
        if a["libraries"].is_array() {
            let (on, natives) = libraries(a, os)?;
            st.libraries = Some(on.iter().map(|g| g.to.clone()).collect());
            fetch(t, "Downloading the libraries", on).await?;
            if !natives.is_empty() {
                let n = d.join("natives");
                fetch(t, "Downloading the libraries", natives.iter().map(|g| Get { url: g.url.clone(), to: g.to.clone(), check: g.check.clone() }).collect()).await?;
                let m = n.clone();
                task::blocking(move || unpack(&natives, &m)).await?;
                st.natives = Some(n);
            }
        }
        st.main = a["mainClass"].as_str().filter(|m| listed["mainClass"] != **m).map(str::to_string);
        let i = &a["assetIndex"];
        if i["url"].is_string() && i["sha1"] != listed["assetIndex"]["sha1"] && !matches!(i["id"].as_str(), Some("legacy" | "pre-1.6")) { st.assets = Some(assets(t, i).await?) }
    }
    if c.loader == "fabric" {
        let (names, home) = names_for(s, &c.base).await?.ok_or_else(|| anyhow!("Fabric doesn't know this version. Take Vanilla"))?;
        let v = modrinth::fabric_profile(&c.loader_version).await?;
        let mut l = vec![];
        for x in v["libraries"].as_array().into_iter().flatten().filter(|x| x["include_in_classpath"] != false) {
            let name = x["name"].as_str().unwrap_or("").replace("${modrinth.gameVersion}", &names);
            let rel = maven(&name).ok_or_else(|| anyhow!("Fabric {} can't be read", c.loader_version))?;
            let root = if name.starts_with("net.fabricmc:intermediary:") { home.as_str() } else { x["url"].as_str().unwrap_or("https://maven.fabricmc.net/") };
            let to = paths::inside(&paths::root().join("libraries"), &rel).ok_or_else(|| anyhow!("Fabric {} can't be read", c.loader_version))?;
            l.push(Get { url: format!("{}/{rel}", root.trim_end_matches('/')), to, check: Check::default() });
        }
        st.add = l.iter().map(|g| g.to.clone()).collect();
        fetch(t, "Downloading Fabric", l).await?;
        st.main = Some(v["mainClass"].as_str().ok_or_else(|| anyhow!("Fabric {} can't be read", c.loader_version))?.into());
        st.jvm = v["arguments"]["jvm"].as_array().into_iter().flatten().filter_map(Value::as_str).map(|a| a.replace(' ', "")).collect();
    }
    util::save_json(&d.join("start.json"), &st)
}

/// The version in a game folder, when it is one of one's own: its name, loader and the loader's version.
pub fn of(game: &Path) -> Option<(String, String, String)> { util::load_json::<Start>(&game.join(FOLDER).join("start.json")).ok().map(|s| (s.id, s.loader, s.loader_version)) }

/// Before a start: what was deleted meanwhile is fetched again, and the app is told where this program is now.
pub async fn again(t: &Task, game: &Path, app_id: &str, c: &Custom) -> Result<()> {
    let d = game.join(FOLDER);
    let whole = util::load_json::<Start>(&d.join("start.json")).is_ok_and(|s| d.join("client.jar").is_file() && s.add.iter().chain(s.libraries.iter().flatten()).chain(&s.natives).all(|p| p.exists()) && s.assets.as_ref().is_none_or(|a| a.0.join("indexes").join(format!("{}.json", a.1)).is_file()));
    if !whole {
        if !d.join("client.jar").is_file() { bail!("The jar of this version is not there any more ({})", d.join("client.jar").display()) }
        let r = check(t, &d.join("client.jar"), &c.id, &c.base, &c.loader, &c.loader_version).await?;
        prepare(t, game, &r).await?;
    }
    let (id, w) = (app_id.to_string(), wrapper()?);
    task::blocking(move || modrinth_app::set_wrapper(&id, &w)).await
}

// ---------- starting it ----------

/// The command the Modrinth App puts in front of Java. It is read the way a shell reads it.
pub fn wrapper() -> Result<String> {
    let exe = std::env::current_exe()?;
    Ok(format!("'{}' {FLAG}", exe.to_string_lossy().replace('\'', "'\\''")))
}

const THEIR_MAIN: &str = "com.modrinth.theseus.MinecraftLaunch";

/// The command of the app with the own version in it. `a` is Java and everything after it.
fn arrange(mut a: Vec<String>, s: &Start, jar: &Path, sep: &str) -> Result<Vec<String>> {
    let new = || anyhow!("This version of the Modrinth App starts the game in a way the launcher doesn't know yet");
    let text = |p: &Path| p.to_string_lossy().to_string();
    let at = a.iter().position(|x| x == "-cp").filter(|i| i + 1 < a.len()).ok_or_else(new)?;
    let name = |p: &str| p.rsplit(['/', '\\']).next().unwrap_or("").to_string();
    let theirs: Vec<String> = a[at + 1].split(sep).map(str::to_string).collect();
    let mine = theirs.iter().position(|p| name(p) == format!("{}.jar", s.base)).ok_or_else(new)?;
    // in front of the game's jar is what the app itself needs
    let mut cp: Vec<String> = theirs[..mine].to_vec();
    cp.extend(s.add.iter().map(|p| text(p)));
    cp.push(text(jar));
    match &s.libraries { Some(l) => cp.extend(l.iter().map(|p| text(p))), None => cp.extend(theirs[mine + 1..].iter().cloned()) }
    let mut have = std::collections::HashSet::new();
    cp.retain(|p| have.insert(p.clone()));
    a[at + 1] = cp.join(sep);
    let m = a.iter().skip(at).position(|x| x == THEIR_MAIN).map(|i| i + at).filter(|i| i + 1 < a.len()).ok_or_else(new)?;
    if let Some(c) = &s.main { a[m + 1] = c.clone() }
    let mut set = |k: &str, v: String| if let Some(i) = a.iter().skip(m).position(|x| x == k).map(|i| i + m + 1) { if i < a.len() { a[i] = v } };
    set("--version", s.id.clone());
    if let Some((d, i)) = &s.assets { set("--assetsDir", text(d)); set("--assetIndex", i.clone()) }
    if let Some(n) = &s.natives { for x in &mut a[..at] { if let Some(p) = x.strip_prefix("-Djava.library.path=") { *x = format!("-Djava.library.path={}{sep}{p}", text(n)) } } }
    for (i, j) in s.jvm.iter().enumerate() { a.insert(at + i, j.clone()) }
    Ok(a)
}

/// This program in front of Java: `competent-launcher --start-version <java> <everything else>`. Returns the game's exit code.
pub fn run(a: Vec<String>) -> i32 {
    let go = || -> Result<i32> {
        let game = std::env::var_os("INST_MC_DIR").map(PathBuf::from).or(std::env::current_dir().ok()).ok_or_else(|| anyhow!("no game folder"))?;
        let d = game.join(FOLDER);
        let s: Start = util::load_json(&d.join("start.json"))?;
        let a = arrange(a, &s, &d.join("client.jar"), here().1)?;
        let (java, rest) = a.split_first().ok_or_else(|| anyhow!("no Java"))?;
        let mut c = std::process::Command::new(java);
        c.args(rest);
        #[cfg(unix)]
        { use std::os::unix::process::CommandExt; Err(c.exec())? }
        #[cfg(windows)]
        {
            let mut p = c.spawn().with_context(|| format!("{java} could not be started"))?;
            let _job = together(&p);
            Ok(p.wait()?.code().unwrap_or(1))
        }
    };
    match go() {
        Ok(c) => c,
        Err(e) => {
            let w = task::text(&e);
            util::log(&format!("own version: {w}"));
            eprintln!("Competent Launcher: {w}");
            1
        }
    }
}

/// The app ends this program to stop the game: then the game ends, too. What the game itself opened, such as a browser, stays.
#[cfg(windows)]
fn together(p: &std::process::Child) -> Option<std::os::windows::io::OwnedHandle> {
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use windows_sys::Win32::System::JobObjects::*;
    unsafe {
        let j = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if j.is_null() { return None }
        let j = OwnedHandle::from_raw_handle(j.cast());
        let mut i: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        i.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK;
        SetInformationJobObject(j.as_raw_handle().cast(), JobObjectExtendedLimitInformation, std::ptr::from_ref(&i).cast(), size_of_val(&i) as u32);
        AssignProcessToJobObject(j.as_raw_handle().cast(), p.as_raw_handle().cast());
        Some(j)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    fn v(l: &[&str]) -> Vec<String> { l.iter().map(|x| x.to_string()).collect() }
    fn jar(name: &str, files: &[(&str, &[u8])]) -> PathBuf {
        let d = std::env::temp_dir().join(format!("cl-{:x}", rand::random::<u32>()));
        fs::create_dir_all(&d).unwrap();
        let p = d.join(name);
        let mut z = zip::ZipWriter::new(fs::File::create(&p).unwrap());
        for (n, b) in files { z.start_file(*n, zip::write::SimpleFileOptions::default()).unwrap(); z.write_all(b).unwrap(); }
        z.finish().unwrap();
        p
    }
    const J8: &[u8] = &[0xCA, 0xFE, 0xBA, 0xBE, 0, 0, 0, 52];
    fn all() -> Vec<Listed> {
        [("26.4", "release", "2026-12-08T10:00:00Z"), ("24w14potato", "snapshot", "2024-04-01T11:07:19Z"), ("24w14a", "snapshot", "2024-04-03T10:00:00Z"), ("1.16.3", "release", "2020-09-10T13:42:37Z"), ("1.16.2", "release", "2020-08-11T10:13:46Z"), ("1.16", "release", "2020-06-23T16:20:52Z"), ("1.8.9", "release", "2015-12-03T09:24:39Z"), ("1.6.1", "release", "2013-07-01T13:08:42Z"), ("1.5.2", "release", "2013-04-25T15:45:00Z"), ("b1.7.3", "old_beta", "2011-07-07T22:00:00Z")]
            .into_iter().map(|(i, k, t)| Listed { id: i.into(), kind: k.into(), time: t.into() }).collect()
    }
    #[test]
    fn closest() {
        let a = all();
        let n = |t, old| near(&a, t, old).unwrap();
        assert_eq!(n("2020-08-26T08:00:00+00:00", false), "1.16.2");
        assert_eq!(n("2024-04-02T00:00:00+00:00", false), "1.16.3"); // never a joke
        assert_eq!(n("2027-01-02T00:00:00+00:00", false), "26.4");
        assert_eq!(n("2027-01-02T00:00:00+00:00", true), "1.5.2");
        assert_eq!(n("2009-01-01", true), "b1.7.3");
        assert_eq!(within(&a, "1.8.9-MyEdit").as_deref(), Some("1.8.9"));
        assert_eq!(within(&a, "minecraft_b1.7.3").as_deref(), Some("b1.7.3"));
        assert_eq!(within(&a, "1.16.20"), None);
        assert_eq!(within(&a, "11.16"), None);
        assert_eq!(sibling(&a, "b1.0").as_deref(), Some("b1.7.3"));
        assert_eq!(sibling(&a, "backup"), None);
    }
    #[test]
    fn jars() {
        let p = jar("1_16_combat-6.jar", &[(MAIN, J8), ("version.json", br#"{"id":"1.16_combat-6 / abc","name":"Combat Test 8c","build_time":"2020-08-26T08:00:00+00:00"}"#)]);
        let s = read(&p, "").unwrap();
        assert_eq!((s.names.clone(), s.java, s.old, s.open), (v(&["1.16_combat-6", "Combat_Test_8c", "1_16_combat-6"]), 8, false, false));
        let s = read(&jar("c.jar", &[(OLD[0], J8)]), "a1.0.1").unwrap();
        assert!(s.old && s.names == ["a1.0.1"]);
        for (f, word) in [("fabric.mod.json", "a mod"), ("install_profile.json", "installer"), ("net/minecraft/server/Main.class", "server"), ("x", "no Minecraft")] { assert!(read(&jar("x.jar", &[(f, b"{}")]), "").err().unwrap().to_string().contains(word), "{f}") }
        // packed in a zip with its description
        let z = jar("test.zip", &[("x/one.jar", &fs::read(&p).unwrap()), ("x/one.json", br#"{"id":"one","mainClass":"net.minecraft.client.main.Main","javaVersion":{"majorVersion":17}}"#)]);
        let s = read(&z, "").unwrap();
        assert!(s.about.is_some() && s.java == 17);
        assert!(only_described(&z).is_none() && only_described(&p).is_none());
        // Mojang's own test versions: a zip with nothing but the description
        let z = jar("1_14_combat.zip", &[("x/", b""), ("x/one.json", br#"{"id":"one","mainClass":"M","downloads":{"client":{"url":"https://x.example/c.jar"}}}"#)]);
        assert_eq!(only_described(&z).unwrap()["id"], "one");
    }
    #[test]
    fn command() {
        let a = v(&["javaw.exe", "-Xmx2G", "-Djava.library.path=C:\\n", "-javaagent:C:\\t\\theseus-1.jar", "-cp", "C:\\t\\theseus-1.jar;C:\\v\\1.16.2\\1.16.2.jar;C:\\l\\a.jar", THEIR_MAIN, "net.minecraft.client.main.Main", "--username", "--version", "--version", "1.16.2", "--accessToken", "secret", "--assetsDir", "C:\\a", "--assetIndex", "1.16"]);
        let mut s = Start { id: "combat".into(), base: "1.16.2".into(), ..Default::default() };
        let r = arrange(a.clone(), &s, Path::new("C:\\g\\client.jar"), ";").unwrap();
        assert_eq!(r[5], "C:\\t\\theseus-1.jar;C:\\g\\client.jar;C:\\l\\a.jar");
        assert_eq!((r[7].as_str(), r[13].as_str(), r.len()), ("net.minecraft.client.main.Main", "secret", a.len()));
        s.main = Some("Knot".into());
        s.jvm = v(&["-DA=1", "-DB=2"]);
        s.add = vec!["C:\\f\\loader.jar".into()];
        s.libraries = Some(vec!["C:\\o\\b.jar".into()]);
        s.natives = Some("C:\\own".into());
        s.assets = Some(("C:\\as".into(), "17-ab".into()));
        let r = arrange(a.clone(), &s, Path::new("C:\\g\\client.jar"), ";").unwrap();
        assert_eq!(&r[2..10], v(&["-Djava.library.path=C:\\own;C:\\n", "-javaagent:C:\\t\\theseus-1.jar", "-DA=1", "-DB=2", "-cp", "C:\\t\\theseus-1.jar;C:\\f\\loader.jar;C:\\g\\client.jar;C:\\o\\b.jar", THEIR_MAIN, "Knot"]));
        assert_eq!(&r[16..], v(&["--assetsDir", "C:\\as", "--assetIndex", "17-ab"]));
        s.base = "1.0".into();
        assert!(arrange(a, &s, Path::new("x"), ";").is_err());
    }
    #[test]
    fn described() {
        let f = |p: &str| json!({"path": p, "url": "https://x.example/a", "sha1": "00", "size": 1});
        let a = json!({"libraries": [
            {"name": "a:b:1", "downloads": {"artifact": f("a/b.jar")}},
            {"name": "a:mac:1", "downloads": {"artifact": f("a/mac.jar")}, "rules": [{"action": "allow", "os": {"name": "osx"}}]},
            {"name": "a:notmac:1", "downloads": {"artifact": f("a/notmac.jar")}, "rules": [{"action": "allow"}, {"action": "disallow", "os": {"name": "osx"}}]},
            {"name": "org.x:lib:2:natives", "url": "https://m.example/"},
            {"name": "a:n:1", "natives": {"windows": "natives-windows-${arch}"}, "downloads": {"classifiers": {"natives-windows-64": f("a/n.jar")}}}]});
        let (on, n) = libraries(&a, "windows").unwrap();
        let rel = |l: &[Get]| l.iter().map(|g| g.to.strip_prefix(paths::root().join("libraries")).unwrap().to_string_lossy().replace('\\', "/")).collect::<Vec<_>>();
        assert_eq!(rel(&on), ["a/b.jar", "a/notmac.jar", "org/x/lib/2/lib-2-natives.jar"]);
        assert_eq!(rel(&n), ["a/n.jar"]);
        assert!(libraries(&json!({"libraries": [{"name": "a:b:1", "downloads": {"artifact": f("../../x.jar")}}]}), "linux").is_err());
    }
}
