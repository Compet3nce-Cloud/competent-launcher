//! Instances. The Modrinth App makes them and starts them, in its own folders; here is what this launcher adds: making them out of
//! a version or a modpack with one click, the client, what they share, names, groups, notes, icons.
use crate::{client, content, custom::{self, Custom}, fix, game, import, modrinth::{self, Version}, modrinth_app::{self, Entry}, net, paths, settings, sync::{self, Share}, task::{self, Task}, util, vanilla_look};
use anyhow::{anyhow, bail, Context, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;

/// instance.json.
#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default, rename_all = "camelCase")]
pub struct Instance {
    pub id: String,
    /// Name shown here; empty = the one in the Modrinth App.
    pub own_name: String,
    /// The folder in the Modrinth App's profiles; empty until it is made.
    pub path: String,
    /// Made by this launcher.
    pub made: bool,
    pub share: Share,
    /// When nothing was shared yet: what is saved wins over what the instance has.
    pub saved_first: bool,
    /// The vanilla theme and shield of the launcher, as a resource pack.
    pub vanilla_look: bool,
    pub group: String,
    pub notes: String,
    pub favorite: bool,
    pub icon: bool,
    pub hidden: bool,
    pub backup: bool,
    pub launches: u32,
    pub played_ms: i64,
    pub last_played: i64,
    pub waiting: Option<Waiting>,
    // known from the Modrinth App, or from the plan while it is made
    pub mc: String,
    pub loader: String,
    pub loader_version: String,
    /// A version out of a jar of one's own.
    pub custom: Option<Custom>,
    #[serde(skip)]
    pub name: String,
    #[serde(skip)]
    pub entry: Option<Entry>,
    #[serde(skip)]
    pub dir: PathBuf,
}

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default, rename_all = "camelCase")]
pub struct Waiting {
    pub since: i64,
    /// Instances that were there already.
    pub before: Vec<String>,
    /// The name the Modrinth App will give it.
    pub name: String,
    pub pack: PathBuf,
    /// Made here, in this folder of profiles/; empty = the Modrinth App makes it.
    pub folder: String,
    /// The modpack on Modrinth: project and version.
    pub of: Option<(String, String)>,
    pub plan: Plan,
}

/// What is left to do once the instance is there.
#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(default, rename_all = "camelCase")]
pub struct Plan {
    pub client: bool,
    pub from: Option<PathBuf>,
    pub take: Vec<String>,
    /// The mods of the other folder are for another version: the same ones are looked up for this one.
    pub mods: bool,
}

impl Instance {
    pub fn ready(&self) -> bool { self.waiting.is_none() && self.entry.is_some() && !self.hidden }
    pub fn game(&self) -> Option<PathBuf> { self.entry.as_ref().map(|e| self.dir.join(&e.path)) }
    /// The listed version it is or comes closest to.
    pub fn near(&self) -> &str { self.custom.as_ref().map(|c| c.base.as_str()).unwrap_or(&self.mc) }
    /// The version as the app has it; for the app, one of one's own is the listed one it is based on.
    fn version_of(&mut self, e: &Entry) {
        let (mc, l, v) = match &self.custom { Some(c) => (&c.id, &c.loader, &c.loader_version), None => (&e.mc, &e.loader, &e.loader_version) };
        (self.mc, self.loader, self.loader_version) = (mc.clone(), l.clone(), v.clone());
    }
    pub fn folder(&self) -> Result<PathBuf> {
        let g = self.game().ok_or_else(|| anyhow!("{} is not finished yet", self.name))?;
        if !g.is_dir() { bail!("The folder of {} is not there any more", self.name) }
        Ok(g)
    }
    fn save(&self) -> Result<()> { util::save_json(&paths::instance(&self.id).join("instance.json"), self) }
    pub fn view(&self) -> Value {
        let e = self.entry.as_ref();
        let g = self.game();
        let own = paths::instance(&self.id).join("icon.png");
        let icon = if self.icon && own.is_file() { Some(own) } else { e.and_then(|e| e.icon.clone()).map(PathBuf::from).filter(|p| p.is_file()) };
        json!({
            "id": self.id, "name": self.name, "ownName": self.own_name, "path": g, "made": self.made, "mc": self.mc, "loader": self.loader, "loaderVersion": self.loader_version, "base": self.custom.as_ref().map(|c| &c.base),
            "icon": icon, "iconTime": icon.as_deref().map(util::mtime), "group": self.group, "notes": self.notes, "favorite": self.favorite, "share": self.share, "vanillaLook": self.vanilla_look, "backup": self.backup,
            "created": e.map(|e| e.created), "lastPlayed": e.map(|e| e.last_played).unwrap_or(0).max(self.last_played), "played": e.map(|e| e.played * 1000).unwrap_or(0).max(self.played_ms), "launches": self.launches,
            "client": g.as_deref().and_then(client::installed), "live": g.as_deref().is_some_and(|g| sync::listens(&paths::client_dir(g))), "waiting": self.waiting.is_some(), "stage": e.map(|e| e.stage.clone()), "missing": g.as_deref().is_some_and(|g| !g.is_dir()),
            "project": e.and_then(|e| e.project.clone()), "packVersion": e.and_then(|e| e.version.clone()), "state": state(&self.id), "busy": task::busy(&self.id),
        })
    }
}

/// The id of an instance that only the Modrinth App knows: always the same for the same folder.
fn outside_id(path: &str) -> String { format!("m-{}", &util::sha1(path.as_bytes())[..12]) }

static LAST: Mutex<Vec<Entry>> = Mutex::new(vec![]);

/// Everything: what the Modrinth App has, with what is known here, and what is being made.
pub fn list() -> Result<Vec<Instance>> {
    let (dir, entries) = match modrinth_app::list() {
        Ok(x) => x,
        Err(e) => {
            // it may be busy with its own list for a moment: the one from before is good enough
            let l = LAST.lock().unwrap().clone();
            if l.is_empty() { return Err(e) }
            (modrinth_app::profiles(), l)
        }
    };
    *LAST.lock().unwrap() = entries.clone();
    let mut known: HashMap<String, Instance> = HashMap::new();
    let mut waiting = vec![];
    for id in util::subfolders(&paths::instances()) {
        let Ok(mut i) = util::load_json::<Instance>(&paths::instance(&id).join("instance.json")) else { continue };
        i.id = id;
        if i.path.is_empty() { waiting.push(i) } else { known.insert(i.path.clone(), i); }
    }
    let mut out = vec![];
    for e in entries {
        let mut i = known.remove(&e.path).unwrap_or_else(|| Instance { id: outside_id(&e.path), path: e.path.clone(), ..Default::default() });
        i.name = if i.own_name.is_empty() { e.name.clone() } else { i.own_name.clone() };
        i.version_of(&e);
        i.entry = Some(e);
        i.dir = dir.clone();
        out.push(i);
    }
    for mut i in waiting {
        i.name = if i.own_name.is_empty() { i.waiting.as_ref().map(|w| w.name.clone()).unwrap_or_default() } else { i.own_name.clone() };
        i.dir = dir.clone();
        out.push(i);
    }
    // deleted in the Modrinth App: what was known about them goes, too (the icon and notes stay in the recycle bin)
    for (_, i) in known { if !i.id.is_empty() && !dir.join(&i.path).exists() { let _ = util::bin(&paths::instance(&i.id)); } }
    out.sort_by_key(|i| i.name.to_lowercase());
    Ok(out)
}

pub fn get(id: &str) -> Result<Instance> { list()?.into_iter().find(|i| i.id == id).ok_or_else(|| anyhow!("This instance is not there any more")) }

/// The ones to show.
pub fn views() -> Result<Value> { Ok(Value::Array(list()?.iter().filter(|i| !i.hidden).map(Instance::view).collect())) }

/// Changes what this launcher keeps about an instance.
pub fn edit(id: &str, p: &serde_json::Map<String, Value>) -> Result<()> {
    let mut i = get(id)?;
    let s = |k: &str, n: usize| p.get(k).and_then(Value::as_str).map(|x| x.trim().chars().take(n).collect::<String>());
    if let Some(x) = s("name", 64) { i.own_name = if i.entry.as_ref().is_some_and(|e| e.name == x) { String::new() } else { x } }
    if let Some(x) = s("group", 32) { i.group = x }
    if let Some(x) = s("notes", 10_000) { i.notes = x }
    let b = |k: &str| p.get(k).and_then(Value::as_bool);
    if let Some(x) = b("favorite") { i.favorite = x }
    if let Some(x) = b("backup") { i.backup = x }
    if let Some(x) = b("vanillaLook") { i.vanilla_look = x }
    if let Some(x) = p.get("share") { i.share = serde_json::from_value(x.clone())? }
    if let Some(x) = b("savedFirst") { i.saved_first = x }
    match p.get("icon") {
        Some(Value::String(f)) => { game::icon(Path::new(f), &paths::instance(id).join("icon.png"))?; i.icon = true }
        Some(Value::Null) => i.icon = false,
        _ => {}
    }
    i.save()?;
    task::changed("instances");
    if p.contains_key("share") { sync::soon() }
    if p.contains_key("vanillaLook") && i.ready() && !is_running(id) { vanilla_look::apply(&i)? }
    Ok(())
}

// ---------- making one ----------

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Create {
    pub name: String,
    pub mc: String,
    pub loader: String,
    pub loader_version: String,
    pub icon: Option<PathBuf>,
    pub client: bool,
    /// Well-known mods that make the game faster.
    pub faster: bool,
    pub share: Option<Share>,
    /// Somebody else's game folder, and what to take from it.
    pub from: Option<PathBuf>,
    pub take: Vec<String>,
    /// A modpack: a version on Modrinth, or a file.
    pub pack_version: Option<String>,
    pub pack_file: Option<PathBuf>,
    /// A version out of a jar of one's own, and the listed one to base it on.
    pub jar: Option<PathBuf>,
    pub base: String,
    /// What the version is called, when the jar doesn't say it.
    pub jar_name: String,
}

const FASTER: [&str; 5] = ["entityculling", "ferrite-core", "immediatelyfast", "lithium", "sodium"];

pub async fn create(t: &Task, c: Create) -> Result<Value> {
    if modrinth_app::program().is_none() && !cfg!(feature = "devtest") { bail!("The Modrinth App was not found. Install it from modrinth.com/app, start it once and sign in") }
    let before: Vec<String> = modrinth_app::list()?.1.into_iter().map(|e| e.id).collect();
    let d = paths::cache().join("packs");
    fs::create_dir_all(&d)?;
    let (pack, title, mut mc, mut loader, mut loader_version, plan_mods);
    let mut of = None;
    let mut own = None;
    let mut c = c;
    if let Some(j) = &c.jar {
        if c.name.trim().is_empty() { bail!("Give it a name first") }
        t.status("Looking into the jar");
        let r = custom::check(t, j, &c.jar_name, &c.base, if c.loader.is_empty() { "vanilla" } else { &c.loader }, &c.loader_version).await?;
        // for the Modrinth App it is the listed version, without a loader
        c.mc = r.custom.base.clone();
        (c.loader, c.loader_version, c.client, c.faster) = ("vanilla".into(), String::new(), false, false);
        own = Some(r);
    }
    if c.pack_version.is_some() || c.pack_file.is_some() {
        let file = match (&c.pack_version, &c.pack_file) {
            (Some(v), _) => {
                t.status("Downloading the modpack");
                let v = modrinth::version(v).await?;
                of = Some((v.project_id.clone(), v.id.clone()));
                let f = v.file()?;
                let to = d.join(&f.filename);
                net::download(t, &f.url, &to, &f.check(), (0.0, 1.0)).await?;
                to
            }
            (_, Some(f)) => f.clone(),
            _ => unreachable!(),
        };
        let idx = pack_index(&file)?;
        let dep = &idx["dependencies"];
        mc = dep["minecraft"].as_str().unwrap_or("").to_string();
        let l = [("fabric-loader", "fabric"), ("quilt-loader", "quilt"), ("neoforge", "neoforge"), ("forge", "forge")].into_iter().find(|(k, _)| dep[*k].is_string());
        loader = l.map(|x| x.1).unwrap_or("vanilla").to_string();
        loader_version = l.and_then(|x| dep[x.0].as_str()).unwrap_or("").to_string();
        title = idx["name"].as_str().unwrap_or("Modpack").to_string();
        pack = file;
        plan_mods = false;
    } else {
        let name = c.name.trim();
        if name.is_empty() { bail!("Give it a name first") }
        if c.mc.is_empty() { bail!("Pick a version of Minecraft first") }
        mc = c.mc.clone();
        loader = if c.loader.is_empty() { "vanilla".into() } else { c.loader.clone() };
        loader_version = if loader == "vanilla" { String::new() } else if c.loader_version.is_empty() { t.status(format!("Looking up {}", modrinth::name(&loader))); modrinth::newest_loader(&loader, &mc).await? } else { c.loader_version.clone() };
        title = name.chars().take(64).collect();
        let mut files: Vec<Version> = vec![];
        let mut have: HashSet<String> = HashSet::new();
        let mut want: Vec<&str> = vec![];
        if c.client && loader == "fabric" { want.push("fabric-api") }
        if c.faster && loader != "vanilla" { want.extend(FASTER) }
        for p in want {
            t.status("Looking up mods");
            let l = match modrinth::versions(p, &mc, &modrinth::runs(&loader)).await { Err(e) if e.is::<net::Missing>() => vec![], x => x? };
            // one that is not out for this version yet is left out; only the client can't do without Fabric API
            let Some(v) = modrinth::best(&l).cloned() else { if p == "fabric-api" { bail!("There is no Fabric API for Minecraft {mc} yet") } else { continue } };
            if have.contains(&v.project_id) { continue }
            for v in content::with_needed(t, v, &mc, &loader, &have).await? { have.insert(v.project_id.clone()); files.push(v) }
        }
        pack = d.join(format!("{}.mrpack", paths::free_name(&d, &title, "instance")));
        write_pack(&pack, &title, &mc, &loader, &loader_version, &files, &[])?;
        plan_mods = true;
    }
    if c.client && loader != "fabric" { bail!("Competent Client needs Fabric, and this is {}", modrinth::name(&loader)) }
    let folder = if here(&pack, &mc, &loader, &loader_version).await { modrinth_app::free(&title)? } else { String::new() };
    if let Some(r) = &own {
        if folder.is_empty() { bail!("A version of your own needs the Modrinth App 0.23 or newer, and Java {} in it. Start an instance with Minecraft {mc} once, then try again", modrinth::java(&mc).await?) }
        (mc, loader, loader_version) = (r.custom.id.clone(), r.custom.loader.clone(), r.custom.loader_version.clone());
    }
    let same = plan_mods && c.from.as_deref().is_some_and(|f| import::detect(f).is_some_and(|x| x.0 == mc && x.1 == loader));
    let mut take = c.take.clone();
    // mods only fit the version and loader they are for; import::mods finds others
    let other_mods = !same && plan_mods && loader != "vanilla" && take.iter().any(|x| x == "mods");
    if !same { take.retain(|x| x != "mods") }
    let direct = !folder.is_empty();
    let id = paths::free_name(&paths::instances(), &title, "instance");
    let mut i = Instance {
        id: id.clone(), made: true, share: c.share.unwrap_or_else(|| sync::standard(!plan_mods, &loader)),
        own_name: if !plan_mods && !c.name.trim().is_empty() && c.name.trim() != title { c.name.trim().chars().take(64).collect() } else { String::new() },
        // what was brought along on purpose counts more than what is saved
        saved_first: !take.iter().any(|x| x == "client" || x == "vanilla"),
        vanilla_look: !c.client, mc, loader, loader_version, icon: false, custom: own.as_ref().map(|r| r.custom.clone()),
        waiting: Some(Waiting { since: util::now(), before, name: title, pack: pack.clone(), folder, of, plan: Plan { client: c.client, from: c.from, take, mods: other_mods } }),
        ..Default::default()
    };
    if loader_off(&i) { i.share.client = false; i.share.cosmetics = false }
    if let Some(p) = &c.icon { i.icon = game::icon(p, &paths::instance(&id).join("icon.png")).is_ok() }
    i.save()?;
    if let Some(r) = &own {
        // everything for it is there before the app hears of it
        let g = modrinth_app::profiles().join(&i.waiting.as_ref().unwrap().folder);
        t.link(&id);
        if let Err(e) = custom::prepare(t, &g, r).await {
            let _ = fs::remove_dir_all(&g);
            let _ = fs::remove_dir_all(paths::instance(&id));
            return Err(e);
        }
    }
    t.link(&id);
    task::changed("instances");
    if direct { return build(t, &id).await }
    modrinth_app::open_pack(&pack).inspect_err(|_| { let _ = fs::remove_dir_all(paths::instance(&id)); })?;
    settle(t, &id).await
}

fn loader_off(i: &Instance) -> bool { i.loader != "fabric" && i.loader != "quilt" }

pub fn pack_index(f: &Path) -> Result<Value> {
    let mut z = zip::ZipArchive::new(fs::File::open(f).with_context(|| format!("{} can't be opened", f.display()))?).context("This is not a modpack")?;
    let e = z.by_name("modrinth.index.json").map_err(|_| anyhow!("This is not a Modrinth modpack (.mrpack)"))?;
    Ok(serde_json::from_reader(std::io::Read::take(e, 32 << 20))?)
}

/// A .mrpack: which loader, which files from Modrinth, and files of its own.
pub fn write_pack(to: &Path, name: &str, mc: &str, loader: &str, loader_version: &str, mods: &[Version], own: &[(String, PathBuf)]) -> Result<()> {
    let mut files = vec![];
    for v in mods {
        let f = v.file()?;
        files.push(json!({"path": format!("mods/{}", f.filename), "hashes": {"sha1": f.hashes.sha1, "sha512": f.hashes.sha512}, "env": {"client": "required", "server": "optional"}, "downloads": [f.url], "fileSize": f.size}));
    }
    let mut dep = serde_json::Map::new();
    dep.insert("minecraft".into(), json!(mc));
    let key = match loader { "fabric" => "fabric-loader", "quilt" => "quilt-loader", "forge" => "forge", "neoforge" => "neoforge", _ => "" };
    if !key.is_empty() { dep.insert(key.into(), json!(loader_version)); }
    let idx = json!({"formatVersion": 1, "game": "minecraft", "versionId": "1.0.0", "name": name, "files": files, "dependencies": dep});
    let part = to.with_extension("part");
    let mut z = zip::ZipWriter::new(std::io::BufWriter::new(fs::File::create(&part)?));
    let how = zip::write::SimpleFileOptions::default().large_file(true);
    z.start_file("modrinth.index.json", how)?;
    z.write_all(serde_json::to_string_pretty(&idx)?.as_bytes())?;
    for (rel, p) in own {
        z.start_file(format!("overrides/{rel}"), how)?;
        std::io::copy(&mut fs::File::open(p)?, &mut z)?;
    }
    z.finish()?.flush()?;
    util::retry(|| fs::rename(&part, to))?;
    Ok(())
}

// ---------- without the Modrinth App ----------

/// Where a modpack may get its files from, by the rules of its format.
const FROM: [&str; 4] = ["cdn.modrinth.com", "github.com", "gitlab.com", "raw.githubusercontent.com"];

fn allowed(u: &str) -> bool {
    #[cfg(feature = "devtest")]
    if std::env::var("COMPETENT_TEST_API").is_ok_and(|a| u.starts_with(&a)) { return true }
    url::Url::parse(u).is_ok_and(|u| u.scheme() == "https" && u.host_str().is_some_and(|h| FROM.contains(&h)))
}

/// Whether the launcher can make this one itself. Whatever is unusual is left to the Modrinth App.
async fn here(pack: &Path, mc: &str, loader: &str, loader_version: &str) -> bool {
    let Ok(java) = modrinth::java(mc).await else { return false };
    // the app only finds a loader by the exact name it has for it
    if loader != "vanilla" && !modrinth::loaders(loader, mc).await.is_ok_and(|l| l.iter().any(|x| x.0 == loader_version)) { return false }
    let fine = pack_index(pack).is_ok_and(|x| x["files"].as_array().into_iter().flatten().all(|f| f["hashes"]["sha512"].is_string() && f["downloads"].as_array().is_some_and(|d| d.iter().any(|u| u.as_str().is_some_and(allowed)))));
    let yes = fine && modrinth_app::takes(java);
    util::log(&format!("new instance: {}", if yes { "made here" } else { "made by the Modrinth App" }));
    yes
}

/// Makes the folder of an instance out of its pack, and then puts it into the list of the Modrinth App: until then the app doesn't know it.
async fn build(t: &Task, id: &str) -> Result<Value> {
    let i: Instance = util::load_json(&paths::instance(id).join("instance.json"))?;
    let w = i.waiting.clone().filter(|w| !w.folder.is_empty()).ok_or_else(|| anyhow!("Stopped"))?;
    let r = build_in(t, id, i, &w).await;
    // one that could not be made leaves nothing behind, unless the app has it already
    if r.is_err() && matches!(find(&w), Ok(None)) {
        let _ = fs::remove_dir_all(modrinth_app::profiles().join(&w.folder));
        let _ = fs::remove_dir_all(paths::instance(id));
        task::changed("instances");
    }
    r
}

async fn build_in(t: &Task, id: &str, i: Instance, w: &Waiting) -> Result<Value> {
    let file = paths::instance(id).join("instance.json");
    let g = modrinth_app::profiles().join(&w.folder);
    fs::create_dir_all(&g)?;
    let idx = pack_index(&w.pack)?;
    let files: Vec<Value> = idx["files"].as_array().into_iter().flatten().filter(|f| f["env"]["client"] != "unsupported").cloned().collect();
    let (all, done) = (files.len().max(1) as f32, std::sync::atomic::AtomicUsize::new(0));
    if !files.is_empty() { t.status("Downloading the mods") }
    {
        use futures_util::{StreamExt, TryStreamExt};
        let (g, done, file) = (&g, &done, &file);
        futures_util::stream::iter(files).map(|f: Value| async move {
            // deleted meanwhile
            if !file.is_file() { bail!("Stopped") }
            let to = f["path"].as_str().and_then(|p| paths::inside(g, p)).ok_or_else(|| anyhow!("This modpack wants to write outside of its folder"))?;
            let url = f["downloads"].as_array().into_iter().flatten().filter_map(Value::as_str).find(|u| allowed(u)).ok_or_else(|| anyhow!("This modpack has a file from an unknown place"))?;
            let c = net::Check { size: f["fileSize"].as_u64(), sha512: f["hashes"]["sha512"].as_str().map(str::to_string), ..Default::default() };
            let at = || done.load(std::sync::atomic::Ordering::Relaxed) as f32 / all;
            net::download(t, url, &to, &c, (at(), 0.0)).await?;
            done.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            t.progress(at());
            Ok(())
        }).buffer_unordered(6).try_collect::<Vec<()>>().await?;
    }
    let (pack, g2) = (w.pack.clone(), g.clone());
    task::blocking(move || unpack(&pack, &g2)).await?;
    t.check()?;
    if !file.is_file() { bail!("Stopped") }
    let (mc, loader, loader_version, wrapper) = match &i.custom {
        // closed in the middle of it, and the jar may not have been copied yet
        Some(_) if !g.join(custom::FOLDER).join("start.json").is_file() => bail!("It was not finished. Make it again"),
        Some(c) => (c.base.as_str(), "vanilla", "", Some(custom::wrapper()?)),
        None => (i.mc.as_str(), i.loader.as_str(), i.loader_version.as_str(), None),
    };
    modrinth_app::add(&modrinth_app::New { path: &w.folder, name: &w.name, mc, loader, loader_version, wrapper, pack: w.of.as_ref().map(|x| (x.0.as_str(), x.1.as_str())) })?;
    let e = find(w)?.ok_or_else(|| anyhow!("The instance is not in the list of the Modrinth App"))?;
    finish(t, i, e).await
}

/// The files that are in a pack itself; those for clients only win.
fn unpack(pack: &Path, to: &Path) -> Result<()> {
    let mut z = zip::ZipArchive::new(fs::File::open(pack)?)?;
    for top in ["overrides/", "client-overrides/"] {
        for n in 0..z.len() {
            let mut e = z.by_index(n)?;
            let name = e.name().replace('\\', "/");
            let Some(rel) = name.strip_prefix(top).filter(|r| !r.is_empty() && !r.ends_with('/')) else { continue };
            let p = paths::inside(to, rel).ok_or_else(|| anyhow!("This modpack wants to write outside of its folder"))?;
            if let Some(d) = p.parent() { fs::create_dir_all(d)? }
            std::io::copy(&mut e, &mut fs::File::create(&p)?)?;
        }
    }
    Ok(())
}

/// Waits until the Modrinth App has made the instance, then does the rest.
async fn settle(t: &Task, id: &str) -> Result<Value> {
    t.status("Waiting for the Modrinth App (it may ask you to confirm)");
    let started = util::now();
    let mut told = String::new();
    loop {
        t.check()?;
        let i: Instance = util::load_json(&paths::instance(id).join("instance.json")).map_err(|_| anyhow!("Stopped"))?;
        let Some(w) = i.waiting.clone() else { return Ok(json!(id)) };
        if let Some(e) = find(&w)? {
            let say = match e.stage.as_str() { "installed" => { return finish(t, i, e).await } "pack_installing" => "The Modrinth App is downloading the mods", "minecraft_installing" | "pack_installed" => "The Modrinth App is installing Minecraft", _ => "The Modrinth App is preparing it" };
            if told != say { told = say.into(); t.status(say) }
        } else if util::now() - started > 20 * 60_000 { bail!("The Modrinth App has not made the instance yet. Confirm it there, or remove it here and try again") }
        tokio::time::sleep(Duration::from_millis(1500)).await;
    }
}

/// The instance that came out of a pack: a new one, the one with the right name first.
fn find(w: &Waiting) -> Result<Option<Entry>> {
    if !w.folder.is_empty() { return Ok(modrinth_app::list()?.1.into_iter().find(|e| e.path == w.folder)) }
    let taken: HashSet<String> = util::subfolders(&paths::instances()).iter().filter_map(|id| util::load_json::<Instance>(&paths::instance(id).join("instance.json")).ok()).map(|i| i.path).collect();
    let mut new: Vec<Entry> = modrinth_app::list()?.1.into_iter().filter(|e| !w.before.contains(&e.id) && !taken.contains(&e.path)).collect();
    new.sort_by_key(|e| (!e.name.starts_with(&w.name), e.created));
    Ok(new.into_iter().next().filter(|e| e.name.starts_with(&w.name) || e.created >= w.since - 2000))
}

async fn finish(t: &Task, mut i: Instance, e: Entry) -> Result<Value> {
    let w = i.waiting.clone().unwrap_or_default();
    i.path = e.path.clone();
    i.version_of(&e);
    i.entry = Some(e);
    i.dir = modrinth_app::profiles();
    i.name = w.name.clone();
    let g = i.folder()?;
    if let Some(from) = w.plan.from.clone().filter(|_| !w.plan.take.is_empty()) {
        t.status("Bringing your data over");
        let (take, g) = (w.plan.take.clone(), g.clone());
        task::blocking(move || import::take(&from, &g, &take, None)).await?;
    }
    let mut missing = None;
    if let (true, Some(from)) = (w.plan.mods, &w.plan.from) {
        if let Err(e) = import::mods(t, from, &g, &i.mc, &i.loader).await { missing = Some(format!("Your mods could not all be fetched: {}", task::text(&e))) }
    }
    if w.plan.client {
        // the instance is fine without it, and it can be added later
        if let Err(e) = client::install(t, &g, &i.mc).await { missing = Some(format!("Competent Client is not in it yet: {}", task::text(&e))) }
    }
    i.waiting = None;
    i.save()?;
    if w.pack.starts_with(paths::cache()) { let _ = fs::remove_file(&w.pack); }
    t.status("Bringing your settings over");
    let j = i.clone();
    task::blocking(move || { sync::instance(&j, false)?; if j.vanilla_look { vanilla_look::apply(&j)? } Ok(()) }).await?;
    task::changed("instances");
    if let Some(m) = missing { task::emit("note", json!({"text": m, "bad": true})) }
    Ok(json!(i.id))
}

/// Instances that were not finished when the launcher was closed go on.
pub fn resume() {
    for id in util::subfolders(&paths::instances()) {
        let Ok(i) = util::load_json::<Instance>(&paths::instance(&id).join("instance.json")) else { continue };
        let Some(w) = i.waiting else { continue };
        if task::busy(&id) { continue }
        // after a day nobody will confirm it any more, unless it is there after all
        if util::now() - w.since > 86_400_000 && !matches!(find(&w), Ok(Some(_))) { let _ = fs::remove_dir_all(paths::instance(&id)); continue }
        let id2 = id.clone();
        // one that is made here goes on where it was; once it is in the list only the end is left
        let build_it = !w.folder.is_empty() && matches!(find(&w), Ok(None));
        task::start("create", w.name, Some(id), move |t| async move { if build_it { build(&t, &id2).await } else { settle(&t, &id2).await } });
    }
}

/// Another one like it, in the same or another version: its folder is copied, and mods for another version are looked up anew.
pub async fn duplicate(t: &Task, id: &str, name: &str, mc: &str, loader: &str) -> Result<Value> {
    let i = get(id)?;
    let g = i.folder()?;
    let same = i.mc == mc && i.loader == loader;
    let take: Vec<String> = import::ALL.iter().map(|x| x.to_string()).collect();
    let c = Create {
        name: name.into(), mc: mc.into(), loader: loader.into(), loader_version: if same { i.loader_version.clone() } else { String::new() }, client: client::installed(&g).is_some() && !same,
        share: Some(i.share), from: Some(g.clone()), take, icon: i.view()["icon"].as_str().map(PathBuf::from),
        jar: i.custom.as_ref().filter(|_| same).map(|_| g.join(custom::FOLDER).join("client.jar")), base: i.custom.as_ref().map(|c| c.base.clone()).unwrap_or_default(), jar_name: if same { i.mc.clone() } else { String::new() }, ..Default::default()
    };
    create(t, c).await
}

/// To the recycle bin. The Modrinth App keeps an empty entry until it is deleted there, too.
pub fn delete(id: &str) -> Result<bool> {
    if is_running(id) { bail!("Close the game first") }
    let mut i = get(id)?;
    if i.waiting.is_some() || i.entry.is_none() {
        util::bin(&paths::instance(id))?;
        if let Some(w) = i.waiting.filter(|w| !w.folder.is_empty() && matches!(find(w), Ok(None))) { let _ = fs::remove_dir_all(modrinth_app::profiles().join(&w.folder)); }
        task::changed("instances");
        return Ok(false);
    }
    if let Some(g) = i.game() { util::bin(&g)? }
    i.hidden = true;
    i.share = Share::default();
    i.save()?;
    task::changed("instances");
    Ok(true)
}

/// The instance as a .mrpack to pass on: mods that are on Modrinth by address, everything else inside.
pub async fn export(t: &Task, id: &str, to: &Path, take: &[String]) -> Result<()> {
    let i = get(id)?;
    if i.custom.is_some() { bail!("A modpack can only be for a listed version of Minecraft, and {} is one of your own", i.mc) }
    let g = i.folder()?;
    t.status("Looking up the mods");
    let g2 = g.clone();
    let list = task::blocking(move || content::list(&g2, "mod", None)).await?;
    let hashes: Vec<String> = list.iter().filter(|m| m["on"] == true).filter_map(|m| m["sha1"].as_str().map(str::to_string)).collect();
    let known = modrinth::identify(&hashes).await?;
    let (mut mods, mut own) = (vec![], vec![]);
    for m in list.iter().filter(|m| m["on"] == true) {
        let h = m["sha1"].as_str().unwrap_or("");
        let file = m["file"].as_str().unwrap_or("");
        match serde_json::from_value::<Version>(known[h].clone()) {
            Ok(mut v) => {
                v.files.retain(|f| f.hashes.sha1 == h);
                if v.file().is_ok() { mods.push(v) } else { own.push((format!("mods/{file}"), g.join("mods").join(file))) }
            }
            Err(_) => own.push((format!("mods/{file}"), g.join("mods").join(file))),
        }
    }
    t.status("Writing the modpack");
    let (take, to, name) = (take.to_vec(), to.to_path_buf(), i.name.clone());
    task::blocking(move || {
        for (rel, p) in import::files(&g, &take) { if !rel.starts_with("mods/") { own.push((rel, p)) } }
        write_pack(&to, &name, &i.mc, &i.loader, &i.loader_version, &mods, &own)
    }).await
}

// ---------- playing ----------

struct Run { state: &'static str, pid: Option<u32>, since: i64 }

static RUNS: Mutex<Option<HashMap<String, Run>>> = Mutex::new(None);

fn runs<T>(f: impl FnOnce(&mut HashMap<String, Run>) -> T) -> T { f(RUNS.lock().unwrap().get_or_insert_with(HashMap::new)) }

/// "", "starting" or "running".
pub fn state(id: &str) -> &'static str { runs(|r| r.get(id).map(|x| x.state).unwrap_or("")) }
pub fn is_running(id: &str) -> bool { state(id) == "running" }
pub fn any_running() -> bool { runs(|r| r.values().any(|x| x.state == "running")) }

/// The game that runs in each folder: Java programs that name the folder when they are started, or work in it.
fn games() -> Vec<(u32, String)> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    static SYS: Mutex<Option<System>> = Mutex::new(None);
    let mut g = SYS.lock().unwrap();
    let s = g.get_or_insert_with(System::new);
    s.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cmd(UpdateKind::OnlyIfNotSet).with_cwd(UpdateKind::OnlyIfNotSet));
    s.processes().iter().filter(|(_, p)| p.thread_kind().is_none() && p.name().to_string_lossy().to_lowercase().starts_with("java")).map(|(pid, p)| {
        let cmd: String = p.cmd().iter().map(|a| a.to_string_lossy().to_string() + "\n").collect();
        (pid.as_u32(), flat(&format!("{cmd}{}\n", p.cwd().map(|c| c.to_string_lossy().to_string()).unwrap_or_default())))
    }).collect()
}

/// Paths written the same way.
fn flat(s: &str) -> String { s.replace("\\\\?\\", "").replace('\\', "/").to_lowercase() }

fn pid_in(games: &[(u32, String)], dir: &Path) -> Option<u32> {
    let d = flat(&dir.to_string_lossy());
    let d = d.trim_end_matches('/');
    games.iter().find(|(_, c)| c.match_indices(d).any(|(i, _)| !c[i + d.len()..].starts_with(|x: char| x.is_alphanumeric() || " -_.([".contains(x)))).map(|x| x.0)
}

/// Looks which games run, also those started in the Modrinth App itself.
pub fn look() -> Result<()> {
    let l = list()?;
    let g = games();
    for i in &l {
        let Some(d) = i.game() else { continue };
        if let Some(pid) = pid_in(&g, &d) {
            let new = runs(|r| !r.contains_key(&i.id) && r.insert(i.id.clone(), Run { state: "running", pid: Some(pid), since: util::now() }).is_none());
            if new { watch(i.id.clone(), d, util::now(), false) }
        }
    }
    Ok(())
}

/// Starts the game. When its mods don't fit together it is not started, unless `anyway`: then the answer is {misfit: [what is wrong]}.
pub async fn play(t: &Task, id: &str, world: Option<String>, server: Option<String>, anyway: bool) -> Result<Value> {
    let i = get(id)?;
    let g = i.folder()?;
    look()?;
    if !state(id).is_empty() { bail!("{} is running already", i.name) }
    let e = i.entry.clone().ok_or_else(|| anyhow!("{} is not finished yet", i.name))?;
    if e.stage != "installed" { bail!("The Modrinth App is still installing {}", i.name) }
    if let Some(have) = client::installed(&g).filter(|c| c["on"] == true && settings::flag("clientUpdates", true)) {
        // a slow connection never keeps anybody from playing
        let new = tokio::time::timeout(Duration::from_secs(6), client::release(&i.mc)).await;
        if let Ok(Ok(Some(r))) = new {
            if util::newer(r["version"].as_str().unwrap_or(""), have["version"].as_str().unwrap_or("")) {
                if let Err(e) = client::install(t, &g, &i.mc).await { t.check()?; task::emit("note", json!({"text": format!("Competent Client was not updated: {}", task::text(&e)), "bad": true})) }
            }
        }
    }
    if !anyway {
        t.status("Checking the mods");
        let j = i.clone();
        // a check that fails is no reason not to play
        let bad = task::blocking(move || fix::look(&j)).await.unwrap_or_else(|e| { util::log(&format!("check: {}", task::text(&e))); vec![] });
        t.check()?;
        if !bad.is_empty() { return Ok(json!({"misfit": bad})) }
    }
    t.status("Bringing your settings over");
    let (j, back) = (i.clone(), i.backup);
    task::blocking(move || {
        if back { for w in game::worlds(&j.folder()?).iter().take(1) { game::world_backup(&j.folder()?, w["folder"].as_str().unwrap_or(""))?; } }
        if let Err(e) = sync::instance(&j, false) { task::emit("note", json!({"text": format!("The saved settings were not brought over: {}", task::text(&e)), "bad": true})) }
        if j.vanilla_look { let _ = vanilla_look::apply(&j); }
        Ok(())
    }).await?;
    t.check()?;
    if let Some(c) = &i.custom { custom::again(t, &g, &e.id, c).await? }
    t.status("Starting Minecraft");
    let now = util::now();
    modrinth_app::play(&e.id, world.as_deref(), server.as_deref())?;
    runs(|r| r.insert(id.into(), Run { state: "starting", pid: None, since: now }));
    let mut i = i;
    i.launches += 1;
    i.last_played = now;
    i.save()?;
    task::changed("instances");
    let first = modrinth_app::game_jar(i.near()).is_none();
    if first { task::emit("note", json!({"text": format!("The first start takes longer: Minecraft {} is downloaded.", i.near())})) }
    watch(id.into(), g, now, first);
    Ok(Value::Null)
}

/// Follows a game until it ends. The Modrinth App may download something first, so it has ten minutes to begin, and more when
/// all of Minecraft is missing.
fn watch(id: String, dir: PathBuf, asked: i64, first: bool) {
    let (slow, most) = if first { (300_000, 1_800_000) } else { (45_000, 600_000) };
    tauri::async_runtime::spawn(async move {
        let (mut seen, mut told, mut refused) = (None, false, false);
        loop {
            tokio::time::sleep(Duration::from_millis(if seen.is_none() { 1500 } else { 3000 })).await;
            let Some((state, known)) = runs(|r| r.get(&id).map(|x| (x.state, x.pid))) else { return };
            let d = dir.clone();
            let pid = match (known, seen) {
                // once it is found it is enough to look whether it is still there
                (Some(p), Some(_)) => tauri::async_runtime::spawn_blocking(move || alive(p).then_some(p)).await.unwrap_or(None),
                _ => tauri::async_runtime::spawn_blocking(move || pid_in(&games(), &d)).await.unwrap_or(None),
            };
            match pid {
                Some(p) if seen.is_none() => {
                    seen = Some(util::now());
                    runs(|r| if let Some(x) = r.get_mut(&id) { x.pid = Some(p); x.since = util::now(); x.state = "running" });
                    task::changed("instances");
                    task::emit("game", json!({"id": id, "state": "running"}));
                    crate::window::game_started();
                }
                // the loader shows what doesn't fit in a window of its own, and waits there
                Some(_) => if !refused && util::now() - asked < 300_000 {
                    let d = dir.clone();
                    refused = tauri::async_runtime::spawn_blocking(move || fix::refused(&d, asked)).await.unwrap_or(false);
                    if refused { task::emit("misfit", json!({"id": id, "mods": fix::blamed(&dir, asked, None)})) }
                },
                None if seen.is_some() || state == "running" => break,
                None if util::now() - asked > most => {
                    runs(|r| r.remove(&id));
                    task::changed("instances");
                    // whatever it waits for can only be seen there
                    if crate::background::hidden() && !any_running() { crate::background::give_back() }
                    return;
                }
                // it may want something: a sign-in, or it says what went wrong
                None if !told && util::now() - asked > slow => { told = true; if crate::background::hidden() { task::emit("slow", json!({"id": id})) } }
                None => {}
            }
        }
        runs(|r| r.remove(&id));
        let id2 = id.clone();
        let crash = tauri::async_runtime::spawn_blocking(move || {
            // the client writes its settings while it closes
            std::thread::sleep(Duration::from_millis(700));
            let mut i = get(&id2).ok()?;
            if let Some(s) = seen { if i.made || i.launches > 0 { i.played_ms += util::now() - s; let _ = i.save(); } }
            if let Ok(true) = sync::instance(&i, false) { task::changed("library"); task::changed("saved"); sync::soon() }
            // what can be fixed: mods that don't fit together, or one that is to blame
            let crash = game::crash_since(&dir, asked);
            let soon = seen.is_some_and(|s| util::now() - s < 120_000);
            let misfit = !refused && fix::refused(&dir, asked);
            let blamed = if crash.is_some() || soon || misfit { fix::blamed(&dir, asked, crash.as_ref().and_then(|c| c["file"].as_str())) } else { vec![] };
            match crash {
                Some(mut c) => { c["mods"] = json!(blamed); Some(c) }
                None if misfit || soon && !refused && !blamed.is_empty() => Some(json!({"file": null, "misfit": misfit, "why": if misfit { "The mods don't fit together." } else { "The game ended while it started." }, "error": "", "mods": blamed})),
                None => None,
            }
        }).await.ok().flatten();
        task::changed("instances");
        task::emit("game", json!({"id": id, "state": "", "crash": crash}));
        crate::window::game_ended();
    });
}

fn alive(pid: u32) -> bool {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
    let mut s = System::new();
    s.refresh_processes_specifics(ProcessesToUpdate::Some(&[Pid::from_u32(pid)]), true, ProcessRefreshKind::nothing());
    s.process(Pid::from_u32(pid)).is_some_and(|p| !matches!(p.status(), sysinfo::ProcessStatus::Zombie))
}

/// Ends a game at once; what was not saved is lost. When it has not begun yet, only the waiting ends.
pub fn kill(id: &str) -> Result<()> {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
    let Some(pid) = runs(|r| r.get(id).map(|x| x.pid)) else { return Ok(()) };
    match pid {
        Some(p) => {
            let mut s = System::new();
            s.refresh_processes_specifics(ProcessesToUpdate::Some(&[Pid::from_u32(p)]), true, ProcessRefreshKind::nothing());
            if let Some(p) = s.process(Pid::from_u32(p)) { p.kill(); }
        }
        None => { runs(|r| r.remove(id)); task::changed("instances") }
    }
    Ok(())
}

/// It runs, but only to show that its mods don't fit together.
pub fn stuck(id: &str) -> Result<bool> {
    let Some(since) = running_since(id) else { return Ok(false) };
    Ok(fix::refused(&get(id)?.folder()?, since - 120_000))
}

pub fn running_since(id: &str) -> Option<i64> { runs(|r| r.get(id).filter(|x| x.state == "running").map(|x| x.since)) }

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn whose_game() {
        let g = vec![(1, flat("javaw.exe\n--gameDir\nC:\\Users\\x\\AppData\\Roaming\\ModrinthApp\\profiles\\Pack (1)\n")), (2, flat("java\n-Dx=/p/profiles/Pack/natives\n"))];
        assert_eq!(pid_in(&g, Path::new("c:/users/x/appdata/roaming/modrinthapp/profiles/Pack (1)")), Some(1));
        assert_eq!(pid_in(&g, Path::new("c:/users/x/appdata/roaming/modrinthapp/profiles/Pack")), None);
        assert_eq!(pid_in(&g, Path::new("/p/profiles/Pack")), Some(2));
        assert_eq!(pid_in(&g, Path::new("/p/profiles/Pac")), None);
    }
}
