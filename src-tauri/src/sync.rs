//! Saved settings: the launcher keeps one set of the client's settings, Minecraft's options, and the mods' configs, and every
//! instance that takes part gets what changed in the others.
//!
//! For each part the launcher remembers what it was after the last time. So it knows who changed something: only that is passed
//! on, and two instances never undo each other. When both changed the same thing, the later file wins.
use crate::{instances::{self, Instance}, library, paths, props::{self, Props}, settings, task, util};
use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

/// One at a time.
static WORK: Mutex<()> = Mutex::new(());

/// What an instance shares.
#[derive(Clone, Copy, Serialize, Deserialize, Default, PartialEq, Debug)]
#[serde(default)]
pub struct Share {
    pub client: bool,
    pub configs: bool,
    pub cosmetics: bool,
    pub vanilla: bool,
}

type Map = BTreeMap<String, String>;

/// How everything was after the last time.
#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Last {
    client: Map,
    files: Map,
    vanilla: Map,
    configs: Map,
    library: BTreeMap<String, Map>,
    /// What came into the library from an instance that shares nothing, as it was there; and what was worn there.
    gathered: BTreeMap<String, Map>,
    worn: Map,
    /// Which of the launcher's picks it has (key -> when they were made), and what it had while it could not take one.
    picked: BTreeMap<String, i64>,
    waiting: BTreeMap<String, Option<String>>,
    /// Items that were the same here and there.
    same: BTreeMap<String, Map>,
}

fn last_file(id: &str) -> PathBuf { paths::instance(id).join("synced.json") }

#[derive(Debug, PartialEq, Clone, Copy)]
enum Do { Push, Pull, DropHere, DropThere }

/// Who changed what. `here` is the launcher's side, `there` the instance's. first = the launcher's side wins where nothing is known.
fn compare(here: &Map, there: &Map, last: &Map, deletes: bool, first: bool, there_newer: impl Fn(&str) -> bool) -> Vec<(String, Do)> {
    let keys: BTreeSet<&String> = here.keys().chain(there.keys()).collect();
    let mut out = vec![];
    for k in keys {
        let what = match (here.get(k), there.get(k), last.get(k)) {
            (Some(a), Some(b), _) if a == b => continue,
            (Some(a), Some(_), Some(l)) if a == l => Do::Pull,
            (Some(_), Some(b), Some(l)) if b == l => Do::Push,
            (Some(_), Some(_), Some(_)) => if there_newer(k) { Do::Pull } else { Do::Push },
            (Some(_), Some(_), None) => if first { Do::Push } else { Do::Pull },
            // gone from one side: deleted there, unless the other one changed it since
            (Some(a), None, Some(l)) if deletes && a == l => Do::DropHere,
            (Some(_), None, _) => Do::Push,
            (None, Some(b), Some(l)) if deletes && b == l => Do::DropThere,
            (None, Some(_), _) => Do::Pull,
            (None, None, _) => continue,
        };
        out.push((k.clone(), what));
    }
    out
}

// ---------- the saved side ----------

pub fn client_saved() -> PathBuf { paths::saved().join("client") }
fn vanilla_saved() -> PathBuf { paths::saved().join("vanilla").join("options.txt") }
pub fn family(mc: &str, loader: &str) -> String { format!("{mc}-{loader}") }
fn configs_saved(family: &str) -> PathBuf { paths::saved().join("configs").join(family) }

fn note(part: &str, from: &str) {
    let f = paths::saved().join("index.json");
    let mut v: Value = util::load_json(&f).unwrap_or_else(|_| json!({}));
    v[part] = json!({"time": util::now(), "from": from});
    let _ = util::save_json(&f, &v);
}

const COPIES: usize = 10;

fn history() -> PathBuf { paths::saved().join("history") }

/// Keeps a part as it is now, before something changes it. part: client, vanilla or configs/<family>.
fn keep(part: &str) -> Result<()> {
    let from = paths::saved().join(part);
    if util::walk(&from).is_empty() { return Ok(()) }
    let dir = history().join(part.replace('/', "-"));
    let old = util::subfolders(&dir);
    // the same hour counts as one
    if old.last().and_then(|o| o.parse::<i64>().ok()).is_some_and(|t| util::now() - t < 3_600_000) { return Ok(()) }
    util::copy_tree(&from, &dir.join(util::now().to_string()), false)?;
    for o in old.iter().take((old.len() + 1).saturating_sub(COPIES)) { let _ = fs::remove_dir_all(dir.join(o)); }
    Ok(())
}

/// What is saved: [{part, title, time, from, files, size, copies: [time]}]
pub fn saved() -> Vec<Value> {
    let idx: Value = util::load_json(&paths::saved().join("index.json")).unwrap_or_else(|_| json!({}));
    let mut parts = vec![("client".to_string(), "Client settings".to_string()), ("vanilla".into(), "Minecraft settings".into())];
    for f in util::subfolders(&paths::saved().join("configs")) { parts.push((format!("configs/{f}"), format!("Mod configs, {}", pretty(&f)))) }
    parts.into_iter().filter_map(|(part, title)| {
        let files = util::walk(&paths::saved().join(&part));
        if files.is_empty() { return None }
        let size: u64 = files.iter().filter_map(|f| fs::metadata(&f.0).ok()).map(|m| m.len()).sum();
        let mut copies: Vec<i64> = util::subfolders(&history().join(part.replace('/', "-"))).iter().filter_map(|t| t.parse().ok()).collect();
        copies.reverse();
        Some(json!({"part": part, "title": title, "time": idx[&part]["time"], "from": idx[&part]["from"], "files": files.len(), "size": size, "copies": copies}))
    }).collect()
}

fn pretty(family: &str) -> String {
    match family.rsplit_once('-') { Some((mc, l)) => format!("{} {mc}", crate::modrinth::name(l)), None => family.into() }
}

fn part_dir(part: &str) -> Result<PathBuf> {
    let ok = part == "client" || part == "vanilla" || part.strip_prefix("configs/").is_some_and(paths::plain);
    if !ok { bail!("Unknown part") }
    Ok(paths::saved().join(part))
}

/// Goes back to an older copy. The instances get it the next time.
pub fn restore(part: &str, time: i64) -> Result<()> {
    let _w = WORK.lock().unwrap_or_else(|e| e.into_inner());
    let to = part_dir(part)?;
    let from = history().join(part.replace('/', "-")).join(time.to_string());
    if !from.is_dir() { bail!("This copy is not there any more") }
    // as it is now becomes a copy, too
    util::copy_tree(&to, &history().join(part.replace('/', "-")).join(util::now().to_string()), false)?;
    fs::remove_dir_all(&to)?;
    util::copy_tree(&from, &to, false)?;
    for (p, _) in util::walk(&to) { touch(&p) }
    note(part, "an older copy");
    drop(_w);
    task::changed("saved");
    soon();
    Ok(())
}

pub fn forget(part: &str) -> Result<()> {
    let _w = WORK.lock().unwrap_or_else(|e| e.into_inner());
    util::bin(&part_dir(part)?)?;
    drop(_w);
    task::changed("saved");
    Ok(())
}

fn touch(p: &Path) { if let Ok(f) = fs::File::options().write(true).open(p) { let _ = f.set_modified(std::time::SystemTime::now()); } }

// ---------- the client's settings, read and changed by the launcher itself ----------

fn read_props(f: &Path) -> Props { fs::read(f).map(|b| props::parse(&String::from_utf8_lossy(&b))).unwrap_or_default() }

pub fn client_get() -> Props { read_props(&client_saved().join("settings.properties")) }

/// null takes a setting out (it has its standard value again).
pub fn client_set(change: &serde_json::Map<String, Value>) -> Result<()> {
    {
        let _w = WORK.lock().unwrap_or_else(|e| e.into_inner());
        let f = client_saved().join("settings.properties");
        let mut p = read_props(&f);
        let old = p.clone();
        pick(change)?;
        for (k, v) in change {
            match v { Value::Null => { p.remove(k); } Value::String(s) => { p.insert(k.clone(), s.clone()); } x => { p.insert(k.clone(), x.to_string()); } }
        }
        if p != old {
            keep("client")?;
            util::write(&f, props::write(&p).as_bytes())?;
            note("client", "the launcher");
        } else if !change.keys().any(|k| delivered(k)) { return Ok(()) }
    }
    task::changed("saved");
    soon();
    Ok(())
}

/// What of the client's folder goes along with its settings. Maps, replays, chats and friends stay where they are.
const ALONG: [&str; 7] = ["anvil-names.json", "item-names.json", "kit-items.json", "kit-presets", "kits", "look", "profiles"];

// ---------- what is picked here appears in every client ----------

/// Themes and the wardrobe reach every instance that has the client, also one that shares nothing else.
fn delivered(key: &str) -> bool { library::PICKS.iter().any(|p| p.1 == key) || ["animateThemes", "themeSound", "themeVolume"].contains(&key) }

#[derive(Serialize, Deserialize, Clone)]
struct Pick { value: Option<String>, time: i64 }

fn picks_file() -> PathBuf { paths::saved().join("picks.json") }
fn picks() -> BTreeMap<String, Pick> { util::load_json(&picks_file()).unwrap_or_default() }

/// Remembers what somebody picked in the launcher itself, and when.
fn pick(change: &serde_json::Map<String, Value>) -> Result<()> {
    if !change.keys().any(|k| delivered(k)) { return Ok(()) }
    let mut all = picks();
    for (k, v) in change.iter().filter(|(k, _)| delivered(k)) {
        let value = match v { Value::Null => None, Value::String(s) => Some(s.clone()), x => Some(x.to_string()) };
        let time = all.get(k).map_or(0, |p| p.time + 1).max(util::now());
        all.insert(k.clone(), Pick { value, time });
    }
    util::save_json(&picks_file(), &all)
}

/// A client that takes changes while it runs makes this folder when it starts. It reads picks.json in it, {set: {key: value or
/// null}}, looks at its items again, and deletes the file once the settings are saved.
fn inbox(client: &Path) -> PathBuf { client.join("launcher") }
pub fn listens(client: &Path) -> bool { inbox(client).is_dir() }

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Inbox { set: BTreeMap<String, Option<String>> }

/// Brings what was picked or changed in the launcher to an instance with the client. Each pick goes there once: what is picked in
/// the client later stays.
fn deliver(client: &Path, lib: &Path, picks: &BTreeMap<String, Pick>, last: &mut Last, running: bool, shares: bool) -> Result<()> {
    let listens = listens(client);
    let now = !running || listens;
    let mut items = false;
    // an item that was the same here and there, and was changed here
    for kind in library::KINDS {
        let same = last.same.entry(kind.into()).or_default();
        for id in library::ids(client, kind) {
            let (here, there) = (lib.join(kind).join(&id), client.join(kind).join(&id));
            let (Some(a), Some(b)) = (item_stamp(&here, kind), item_stamp(&there, kind)) else { continue };
            if a != b {
                if shares || !now || same.get(&id) != Some(&b) { continue }
                put_item(&here, &there, kind)?;
                last.gathered.entry(kind.into()).or_default().insert(id.clone(), a.clone());
                items = true;
            }
            same.insert(id, a);
        }
    }
    let f = client.join("settings.properties");
    let old = read_props(&f);
    let mut set: BTreeMap<String, Option<String>> = BTreeMap::new();
    for (k, p) in picks {
        if last.picked.get(k).is_some_and(|t| *t >= p.time) { continue }
        if !now { last.waiting.entry(k.clone()).or_insert_with(|| old.get(k).cloned()); continue }
        // while it could not take it, something else was picked there
        if last.waiting.remove(k).is_some_and(|w| w.as_ref() != old.get(k)) { last.picked.insert(k.clone(), p.time); continue }
        let mut value = p.value.clone();
        if let Some((kind, _, pre)) = library::PICKS.iter().find(|x| x.1 == k) {
            if let Some(id) = value.as_deref().and_then(|v| v.strip_prefix(pre)).filter(|i| library::good_id(i)).map(str::to_string) {
                if let Some(a) = item_stamp(&lib.join(kind).join(&id), kind) {
                    let to = place(client, lib, kind, &id, &a, last);
                    let there = client.join(kind).join(&to);
                    if item_stamp(&there, kind).as_ref() != Some(&a) { put_item(&lib.join(kind).join(&id), &there, kind)?; items = true }
                    last.gathered.entry(kind.to_string()).or_default().insert(to.clone(), a.clone());
                    if to == id { last.same.entry(kind.to_string()).or_default().insert(to.clone(), a); }
                    value = Some(format!("{pre}{to}"));
                } else if !pre.is_empty() { last.picked.insert(k.clone(), p.time); continue } // deleted since
            }
        }
        if library::PICKS.iter().any(|p| p.1 == k) { match &value { Some(v) => last.worn.insert(k.clone(), v.clone()), None => last.worn.remove(k) }; }
        set.insert(k.clone(), value);
        last.picked.insert(k.clone(), p.time);
    }
    let file = inbox(client).join("picks.json");
    let before: Inbox = util::load_json(&file).unwrap_or_default();
    if running {
        if listens && (items || !set.is_empty()) {
            let mut all = before;
            all.set.extend(set);
            util::save_json(&file, &all)?;
        }
        return Ok(());
    }
    // the game ended before it took them
    let mut all = before.set;
    all.extend(set);
    if !all.is_empty() {
        let mut new = old.clone();
        for (k, v) in all { match v { Some(v) => new.insert(k, v), None => new.remove(&k) }; }
        if !f.exists() { fresh(&mut new) }
        if new != old { util::write(&f, props::write(&new).as_bytes())? }
    }
    if file.exists() { util::retry(|| fs::remove_file(&file))? }
    Ok(())
}

/// The name an item gets in the instance: its own, unless something else that came from there has that name.
fn place(client: &Path, lib: &Path, kind: &str, id: &str, stamp: &str, last: &Last) -> String {
    let free = |id: &str| {
        let d = client.join(kind).join(id);
        if !d.exists() { return true }
        let Some(there) = item_stamp(&d, kind) else { return true };
        if there == stamp || last.same.get(kind).and_then(|m| m.get(id)) == Some(&there) { return true }
        // an older version of it, unless the launcher has it as a thing of its own
        last.gathered.get(kind).and_then(|m| m.get(id)) == Some(&there) && !library::ids(lib, kind).iter().any(|o| item_stamp(&lib.join(kind).join(o), kind).as_ref() == Some(&there))
    };
    if free(id) { return id.into() }
    (2..).map(|n| format!("{id}-{n}")).find(|n| free(n)).unwrap()
}

/// As the client starts on its own for the first time: mods off, and its short tour.
fn fresh(p: &mut Props) {
    if p.contains_key("guide.seen") { return }
    p.insert("mods.startOff".into(), "true".into());
    p.insert("guide.seen".into(), "false".into());
}

/// The picks an instance with the client did not get yet.
fn pending(last: &Last) -> BTreeSet<String> { picks().into_iter().filter(|(k, p)| last.picked.get(k).is_none_or(|t| *t < p.time)).map(|x| x.0).collect() }

// ---------- doing it ----------

fn stamps(dir: &Path, take: impl Fn(&str) -> bool) -> Map {
    util::walk(dir).into_iter().filter(|(p, r)| take(r) && fs::metadata(p).is_ok_and(|m| m.len() < 8 << 20)).filter_map(|(p, r)| Some((r, util::sha1_file(&p).ok()?))).collect()
}

fn config_file(rel: &str) -> bool {
    let low = rel.to_lowercase();
    !low.starts_with("competentclient/") && !low.starts_with("competentclient.") && ![".log", ".bak", ".tmp", ".part", ".lock", ".old"].iter().any(|e| low.ends_with(e)) && !low.contains("/cache/") && !low.contains("backup")
}

/// Minecraft's options as key -> value. What only fits one instance is left out.
fn read_options(f: &Path) -> (Map, Option<String>) {
    let s = fs::read(f).map(|b| String::from_utf8_lossy(&b).to_string()).unwrap_or_default();
    let mut version = None;
    let mut m = Map::new();
    for l in s.lines() {
        let Some((k, v)) = l.split_once(':') else { continue };
        match k {
            "version" => version = Some(v.to_string()),
            "resourcePacks" | "incompatibleResourcePacks" | "lastServer" | "skipMultiplayerWarning" | "joinedFirstServer" | "tutorialStep" => {}
            _ => { m.insert(k.into(), v.into()); }
        }
    }
    (m, version)
}

/// Changes lines of options.txt and leaves all others alone.
pub fn write_options(f: &Path, change: &Map, add: bool) -> Result<()> {
    let s = fs::read(f).map(|b| String::from_utf8_lossy(&b).to_string()).unwrap_or_default();
    let mut left = change.clone();
    let mut out = String::new();
    for l in s.lines() {
        match l.split_once(':').and_then(|(k, _)| left.remove(k).map(|v| format!("{k}:{v}"))) { Some(n) => out += &n, None => out += l }
        out.push('\n');
    }
    if add { for (k, v) in left { out += &format!("{k}:{v}\n") } }
    util::write(f, out.as_bytes())
}

/// Brings an instance and what is saved together. Returns whether the saved side changed.
pub fn instance(i: &Instance, running: bool) -> Result<bool> {
    if !i.ready() { return Ok(false) }
    let Some(game) = i.game() else { return Ok(false) };
    if !game.is_dir() { return Ok(false) }
    // first what was made there, so that nothing of it is written over
    let came = gather(i)?;
    let _w = WORK.lock().unwrap_or_else(|e| e.into_inner());
    let f = last_file(&i.id);
    let mut last: Last = util::load_json(&f).unwrap_or_default();
    let before = serde_json::to_string(&last)?;
    let client = paths::client_dir(&game);
    let mut changed = false;
    let mine = crate::client::installed(&game).is_some();
    if mine { deliver(&client, &paths::library(), &picks(), &mut last, running, i.share.cosmetics)? }
    if i.share.cosmetics { changed |= cosmetics(i, &client, &mut last, running)? }
    if !running {
        if i.share.client { changed |= client_part(i, &client, &mut last)? }
        if i.share.vanilla { changed |= vanilla_part(i, &game, &mut last)? }
        if i.share.configs { changed |= configs_part(i, &game, &mut last)? }
    }
    if serde_json::to_string(&last)? != before { util::save_json(&f, &last)? }
    drop(_w);
    Ok(gather(i)? || changed || came)
}

/// What somebody makes in the client comes into the library, also from instances that share nothing. Nothing changes in the
/// instance, and what is deleted there or here stays where it still is. Returns whether something came.
pub fn gather(i: &Instance) -> Result<bool> {
    let Some(client) = i.game().map(|g| paths::client_dir(&g)).filter(|c| i.ready() && c.is_dir()) else { return Ok(false) };
    if i.share.cosmetics && i.share.client { return Ok(false) }
    // as long as no instance shares the client's settings, the launcher shows what was worn last
    let follow = !i.share.client && !instances::list()?.iter().any(|x| x.ready() && x.share.client);
    let _w = WORK.lock().unwrap_or_else(|e| e.into_inner());
    let f = last_file(&i.id);
    let mut last: Last = util::load_json(&f).unwrap_or_default();
    let before = serde_json::to_string(&last)?;
    let mut came = false;
    let mut p = if follow { read_props(&client.join("settings.properties")) } else { Props::default() };
    let worn: Map = library::PICKS.iter().filter_map(|(_, k, _)| Some((k.to_string(), p.get(*k)?.clone()))).collect();
    if !i.share.cosmetics { came |= gather_items(&client, &paths::library(), &mut last.gathered, &mut p)? }
    // what was picked here and is on its way counts more than what it still has
    let busy = pending(&last);
    if follow && worn != last.worn && !inbox(&client).join("picks.json").exists() {
        let f = client_saved().join("settings.properties");
        let mut s = read_props(&f);
        let old = s.clone();
        for (k, v) in &worn { if last.worn.get(k) != Some(v) && !busy.contains(k) { s.insert(k.clone(), p[k].clone()); } }
        if s != old {
            keep("client")?;
            util::write(&f, props::write(&s).as_bytes())?;
            note("client", &i.name);
            came = true;
        }
        last.worn = worn;
    }
    if serde_json::to_string(&last)? != before { util::save_json(&f, &last)? }
    Ok(came)
}

fn gather_items(client: &Path, lib: &Path, seen: &mut BTreeMap<String, Map>, p: &mut Props) -> Result<bool> {
    let mut came = false;
    for kind in library::KINDS {
        let seen = seen.entry(kind.into()).or_default();
        for id in library::ids(client, kind) {
            let from = client.join(kind).join(&id);
            let Some(s) = item_stamp(&from, kind) else { continue };
            let was = seen.get(&id).cloned();
            if was.as_ref() == Some(&s) { continue }
            let to = lib.join(kind).join(&id);
            let have = item_stamp(&to, kind);
            if have.as_ref() != Some(&s) {
                // the one that came from here and was not changed since gets the change; another thing of that name stays
                let mut new = id.clone();
                if have.is_some() && have != was { for n in 2.. { new = format!("{id}-{n}"); if !lib.join(kind).join(&new).exists() { break } } }
                put_item(&from, &lib.join(kind).join(&new), kind)?;
                if new != id { library::follow(p, kind, &id, &new); }
                came = true;
            }
            seen.insert(id, s);
        }
    }
    Ok(came)
}

/// The same for all instances; the one that was played last says what is worn.
pub fn gather_all() {
    let Ok(mut l) = instances::list() else { return };
    l.sort_by_key(|i| i.last_played.max(i.entry.as_ref().map(|e| e.last_played).unwrap_or(0)));
    let mut came = false;
    for i in &l { match gather(i) { Ok(c) => came |= c, Err(e) => util::log(&format!("gather: {}", task::text(&e))) } }
    if came {
        task::changed("library");
        task::changed("saved");
    }
}

fn client_part(i: &Instance, client: &Path, last: &mut Last) -> Result<bool> {
    let (hf, tf) = (client_saved().join("settings.properties"), client.join("settings.properties"));
    let (mut here, there) = (read_props(&hf), read_props(&tf));
    let mut pulled = false;
    let todo = compare(&here, &there, &last.client, false, i.saved_first, |_| util::mtime(&tf) > util::mtime(&hf));
    if !todo.is_empty() || !tf.exists() {
        let mut new = there.clone();
        for (k, d) in &todo {
            match d {
                Do::Pull => { here.insert(k.clone(), there[k].clone()); pulled = true }
                _ => { new.insert(k.clone(), here[k].clone()); }
            }
        }
        if pulled {
            keep("client")?;
            util::write(&hf, props::write(&here).as_bytes())?;
        }
        if !here.is_empty() && new != there {
            if !tf.exists() { fresh(&mut new) }
            util::write(&tf, props::write(&new).as_bytes())?;
        }
    }
    last.client = here;
    let take = |r: &str| ALONG.iter().any(|a| r == *a || r.strip_prefix(a).is_some_and(|x| x.starts_with('/')));
    pulled |= tree(&client_saved(), client, &mut last.files, take, true, i.saved_first, "client")?;
    if pulled { note("client", &i.name) }
    Ok(pulled)
}

fn vanilla_part(i: &Instance, game: &Path, last: &mut Last) -> Result<bool> {
    let (hf, tf) = (vanilla_saved(), game.join("options.txt"));
    let (mut here, hv) = read_options(&hf);
    let (there, tv) = read_options(&tf);
    let old = |v: &Option<String>| v.as_ref().and_then(|x| x.parse::<i64>().ok());
    if there.is_empty() {
        // Minecraft brings older options up to date itself, but not the other way round: an older version makes its own first
        let from: String = util::load_json::<Value>(&paths::saved().join("index.json")).ok().and_then(|v| v["vanilla"]["mc"].as_str().map(str::to_string)).unwrap_or_default();
        if !here.is_empty() && !from.is_empty() && util::mc_cmp(i.near(), &from).is_ge() {
            util::copy(&hf, &tf)?;
            last.vanilla = here;
        }
        return Ok(false);
    }
    let first = here.is_empty();
    let newer = old(&tv) > old(&hv);
    let todo = compare(&here, &there, &last.vanilla, false, i.saved_first, |_| util::mtime(&tf) > util::mtime(&hf));
    let (mut push, mut pulled) = (Map::new(), false);
    for (k, d) in todo {
        match d {
            Do::Pull => { here.insert(k.clone(), there[&k].clone()); pulled = true }
            // only what this version of Minecraft has
            _ => if let (true, Some(v)) = (there.contains_key(&k), here.get(&k)) { push.insert(k, v.clone()); },
        }
    }
    if pulled {
        keep("vanilla")?;
        let v = if first || newer { tv.clone().map(|t| (t, i.near().to_string())) } else { None };
        let mut s = String::new();
        if let Some(x) = v.as_ref().map(|x| x.0.clone()).or(hv) { s += &format!("version:{x}\n") }
        for (k, x) in &here { s += &format!("{k}:{x}\n") }
        util::write(&hf, s.as_bytes())?;
        let mc = v.map(|x| x.1).or_else(|| util::load_json::<Value>(&paths::saved().join("index.json")).ok().and_then(|v| v["vanilla"]["mc"].as_str().map(str::to_string)));
        note("vanilla", &i.name);
        let f = paths::saved().join("index.json");
        let mut idx: Value = util::load_json(&f)?;
        idx["vanilla"]["mc"] = json!(mc);
        util::save_json(&f, &idx)?;
    }
    if !push.is_empty() { write_options(&tf, &push, false)? }
    last.vanilla = here;
    Ok(pulled)
}

fn configs_part(i: &Instance, game: &Path, last: &mut Last) -> Result<bool> {
    if i.loader == "vanilla" { return Ok(false) }
    let fam = family(&i.mc, &i.loader);
    let part = format!("configs/{fam}");
    let pulled = tree(&configs_saved(&fam), &game.join("config"), &mut last.configs, config_file, false, i.saved_first, &part)?;
    if pulled { note(&part, &i.name) }
    Ok(pulled)
}

/// The same for whole files.
fn tree(here: &Path, there: &Path, last: &mut Map, take: impl Fn(&str) -> bool, deletes: bool, first: bool, part: &str) -> Result<bool> {
    let (a, b) = (stamps(here, &take), stamps(there, &take));
    // an empty side is a fresh one, not one where everything was deleted
    let deletes = deletes && !a.is_empty() && !b.is_empty();
    let todo = compare(&a, &b, last, deletes, first, |k| util::mtime(&there.join(k)) > util::mtime(&here.join(k)));
    let mut pulled = false;
    if todo.iter().any(|t| matches!(t.1, Do::Pull | Do::DropHere)) { keep(part)? }
    for (k, d) in todo {
        let (h, t) = (here.join(&k), there.join(&k));
        match d {
            Do::Push => util::copy(&h, &t)?,
            Do::Pull => { util::copy(&t, &h)?; pulled = true }
            Do::DropHere => { fs::remove_file(&h)?; pulled = true }
            Do::DropThere => util::retry(|| fs::remove_file(&t))?,
        }
    }
    *last = stamps(here, &take);
    Ok(pulled)
}

/// Same json and same files.
fn item_stamp(d: &Path, kind: &str) -> Option<String> {
    let mut s = fs::read_to_string(d.join(library::json_name(kind))).ok()?.split_whitespace().collect::<String>();
    let mut files: Vec<String> = util::walk(d).into_iter().filter(|(_, r)| !r.ends_with(".json") && !r.contains(".tmp") && !r.ends_with(".new")).map(|(p, r)| format!("|{r}:{}", fs::metadata(p).map(|m| m.len()).unwrap_or(0))).collect();
    files.sort();
    s += &files.concat();
    if kind == "skins" { s += &util::sha1_file(&d.join("skin.png")).ok()? }
    Some(util::sha1(s.as_bytes()))
}

fn put_item(from: &Path, to: &Path, kind: &str) -> Result<()> {
    let j = library::json_name(kind);
    let files = util::walk(from);
    // the json last: only then it counts
    for (p, r) in files.iter().filter(|(_, r)| *r != j && !r.contains(".tmp") && !r.ends_with(".new")) {
        let t = to.join(r);
        if t.exists() && fs::metadata(&t)?.len() == fs::metadata(p)?.len() && kind != "skins" { continue }
        util::link_or_copy(p, &t)?;
    }
    util::copy(&from.join(&j), &to.join(&j))?;
    for (p, r) in util::walk(to) { if r != j && !files.iter().any(|f| f.1 == r) { let _ = fs::remove_file(p); } }
    Ok(())
}

fn cosmetics(i: &Instance, client: &Path, last: &mut Last, running: bool) -> Result<bool> {
    let lib = paths::library();
    let mut pulled = false;
    // a game that takes changes looks at them again; any other one still has the files open
    let (still, mut told) = (running && !listens(client), false);
    for kind in library::KINDS {
        let of = |base: &Path| -> Map { library::ids(base, kind).into_iter().filter_map(|id| { let s = item_stamp(&base.join(kind).join(&id), kind)?; Some((id, s)) }).collect() };
        let l = last.library.entry(kind.into()).or_default();
        let (a, mut b) = (of(&lib), of(client));
        // two different things that happen to have the same name: keep both
        for id in a.keys().filter(|id| !l.contains_key(*id) && b.get(*id).is_some_and(|s| *s != a[*id])).cloned().collect::<Vec<_>>() {
            if running { continue }
            let mut new = String::new();
            for n in 2.. {
                new = format!("{id}-{n}");
                if !a.contains_key(&new) && !b.contains_key(&new) && !client.join(kind).join(&new).exists() { break }
            }
            util::retry(|| fs::rename(client.join(kind).join(&id), client.join(kind).join(&new)))?;
            let f = client.join("settings.properties");
            let mut p = read_props(&f);
            if library::follow(&mut p, kind, &id, &new) { util::write(&f, props::write(&p).as_bytes())? }
            let s = b.remove(&id).unwrap();
            b.insert(new, s);
        }
        let j = library::json_name(kind);
        let deletes = client.join(kind).is_dir();
        let todo = compare(&a, &b, l, deletes, i.saved_first, |k| util::mtime(&client.join(kind).join(k).join(&j)) > util::mtime(&lib.join(kind).join(k).join(&j)));
        let mut skipped = vec![];
        for (id, d) in todo {
            let (h, t) = (lib.join(kind).join(&id), client.join(kind).join(&id));
            match d {
                Do::Push if still && t.exists() => skipped.push(id),
                Do::Push => { put_item(&h, &t, kind)?; told = true }
                Do::Pull => { put_item(&t, &h, kind)?; pulled = true }
                Do::DropHere => { library::drop_item(&lib, kind, &id)?; pulled = true }
                Do::DropThere if running => skipped.push(id),
                Do::DropThere => library::drop_item(client, kind, &id)?,
            }
        }
        let now = of(&lib);
        for id in skipped { if let Some(o) = l.get(&id).cloned() { l.insert(id.clone(), o); } }
        let kept: Map = if running { l.iter().filter(|(k, _)| !now.contains_key(*k) && client.join(kind).join(k).exists()).map(|(k, v)| (k.clone(), v.clone())).collect() } else { Map::new() };
        *l = now;
        l.extend(kept);
    }
    if told && running && !still {
        let file = inbox(client).join("picks.json");
        util::save_json(&file, &util::load_json::<Inbox>(&file).unwrap_or_default())?;
    }
    Ok(pulled)
}

/// Everything that takes part, until nothing changes any more: first all of them give, then all of them get.
pub fn all() {
    gather_all();
    let Ok(list) = instances::list() else { return };
    let part: Vec<&Instance> = list.iter().filter(|i| i.ready()).collect();
    let mut any = false;
    for round in 0..2 {
        let mut changed = false;
        for i in &part {
            match instance(i, !instances::state(&i.id).is_empty()) {
                Ok(c) => changed |= c,
                Err(e) => if round == 0 { task::emit("note", json!({"text": format!("{} could not be synced: {}", i.name, task::text(&e)), "bad": true})) },
            }
        }
        any |= changed;
        if !changed { break }
    }
    if any {
        task::changed("library");
        task::changed("saved");
    }
}

static ASKED: AtomicU64 = AtomicU64::new(0);

/// Soon, once for everything that changes within a moment.
pub fn soon() {
    if task::APP.get().is_none() { return }
    let n = ASKED.fetch_add(1, Ordering::SeqCst) + 1;
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(1200)).await;
        if ASKED.load(Ordering::SeqCst) == n { let _ = tauri::async_runtime::spawn_blocking(all).await; }
    });
}

/// What a new instance shares when nobody says otherwise. Modpacks come with configs of their own.
pub fn standard(pack: bool, loader: &str) -> Share {
    Share {
        client: settings::flag("share.client", true) && loader == "fabric",
        configs: settings::flag("share.configs", true) && !pack && loader != "vanilla",
        cosmetics: settings::flag("share.cosmetics", true) && loader == "fabric",
        vanilla: settings::flag("share.vanilla", true),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn m(x: &[(&str, &str)]) -> Map { x.iter().map(|(a, b)| (a.to_string(), b.to_string())).collect() }
    #[test]
    fn who_changed_it() {
        let here = m(&[("same", "1"), ("here", "2"), ("there", "1"), ("both", "2"), ("new here", "1"), ("gone there", "1"), ("gone there but changed", "2"), ("first", "a")]);
        let there = m(&[("same", "1"), ("here", "1"), ("there", "2"), ("both", "3"), ("new there", "1"), ("gone here", "1"), ("first", "b")]);
        let last = m(&[("same", "0"), ("here", "1"), ("there", "1"), ("both", "1"), ("gone there", "1"), ("gone here", "1"), ("gone there but changed", "1")]);
        let r: BTreeMap<String, Do> = compare(&here, &there, &last, true, true, |_| true).into_iter().collect();
        assert_eq!(r.get("same"), None);
        for (k, d) in [("here", Do::Push), ("there", Do::Pull), ("both", Do::Pull), ("new here", Do::Push), ("new there", Do::Pull), ("gone there", Do::DropHere), ("gone here", Do::DropThere), ("gone there but changed", Do::Push), ("first", Do::Push)] { assert_eq!(r[k], d, "{k}") }
        let r: BTreeMap<String, Do> = compare(&here, &there, &last, false, false, |_| false).into_iter().collect();
        for (k, d) in [("both", Do::Push), ("gone there", Do::Push), ("gone here", Do::Pull), ("first", Do::Pull)] { assert_eq!(r[k], d, "{k}") }
    }
    #[test]
    fn made_in_the_client() {
        let d = std::env::temp_dir().join(format!("cl-{:x}", rand::random::<u32>()));
        let (c, l) = (d.join("client"), d.join("lib"));
        let make = |base: &Path, id: &str, name: &str| {
            util::write(&base.join("capes").join(id).join("cape.json"), json!({"name": name, "source": "p.png"}).to_string().as_bytes()).unwrap();
            util::write(&base.join("capes").join(id).join("p.png"), name.as_bytes()).unwrap();
        };
        let name = |id: &str| library_name(&l, id);
        fn library_name(l: &Path, id: &str) -> String { util::load_json::<Value>(&l.join("capes").join(id).join("cape.json")).map(|v| v["name"].as_str().unwrap_or("").to_string()).unwrap_or_default() }
        let (mut seen, mut p) = (BTreeMap::new(), Props::default());
        make(&c, "red", "Red");
        make(&c, "sun", "Sun of the client");
        make(&l, "sun", "Sun of the launcher");
        p.insert("capeChoice".into(), "custom/sun".into());
        assert!(gather_items(&c, &l, &mut seen, &mut p).unwrap());
        assert_eq!((name("red"), name("sun"), name("sun-2")), ("Red".into(), "Sun of the launcher".into(), "Sun of the client".into()));
        assert_eq!(p["capeChoice"], "custom/sun-2");
        assert!(!gather_items(&c, &l, &mut seen, &mut p).unwrap());
        // changed in the client: the same one changes here
        make(&c, "red", "Dark red");
        assert!(gather_items(&c, &l, &mut seen, &mut p).unwrap());
        assert_eq!(name("red"), "Dark red");
        // deleted here stays deleted, and deleted there stays here
        fs::remove_dir_all(l.join("capes/red")).unwrap();
        fs::remove_dir_all(c.join("capes/sun")).unwrap();
        assert!(!gather_items(&c, &l, &mut seen, &mut p).unwrap());
        assert!(!l.join("capes/red").exists() && l.join("capes/sun-2").exists() && c.join("capes/red").exists());
        fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn picked_in_the_launcher() {
        let d = std::env::temp_dir().join(format!("cl-{:x}", rand::random::<u32>()));
        let (c, l) = (d.join("client"), d.join("lib"));
        let make = |base: &Path, id: &str, name: &str| {
            util::write(&base.join("capes").join(id).join("cape.json"), json!({"name": name, "source": "p.png"}).to_string().as_bytes()).unwrap();
            util::write(&base.join("capes").join(id).join("p.png"), name.as_bytes()).unwrap();
        };
        let name = |id: &str| util::load_json::<Value>(&c.join("capes").join(id).join("cape.json")).map(|v| v["name"].as_str().unwrap_or("").to_string()).unwrap_or_default();
        let set = || read_props(&c.join("settings.properties"));
        let save = |k: &str, v: &str| { let mut p = set(); p.insert(k.into(), v.into()); util::write(&c.join("settings.properties"), props::write(&p).as_bytes()).unwrap() };
        let mut picks = BTreeMap::new();
        let mut time = 0;
        let mut pick = |p: &mut BTreeMap<String, Pick>, v: &str| { time += 1; p.insert("capeChoice".to_string(), Pick { value: Some(v.into()), time }); };
        let mut last = Last::default();
        // a game that never started: the item comes along, and the client still begins with its tour
        make(&l, "red", "Red");
        pick(&mut picks, "custom/red");
        deliver(&c, &l, &picks, &mut last, false, false).unwrap();
        assert_eq!((name("red"), set()["capeChoice"].as_str(), set()["guide.seen"].as_str()), ("Red".into(), "custom/red", "false"));
        // picked in the client later: stays, and comes only once
        save("capeChoice", "vanilla");
        deliver(&c, &l, &picks, &mut last, false, false).unwrap();
        assert_eq!(set()["capeChoice"], "vanilla");
        // changed here: changes there; changed there: stays
        make(&l, "red", "Dark red");
        deliver(&c, &l, &picks, &mut last, false, false).unwrap();
        assert_eq!(name("red"), "Dark red");
        make(&c, "red", "Pink");
        deliver(&c, &l, &picks, &mut last, false, false).unwrap();
        assert_eq!(name("red"), "Pink");
        // something else of that name stays, too
        make(&c, "sun", "Sun of the client");
        make(&l, "sun", "Sun of the launcher");
        pick(&mut picks, "custom/sun");
        deliver(&c, &l, &picks, &mut last, false, false).unwrap();
        assert_eq!((name("sun"), name("sun-2"), set()["capeChoice"].as_str()), ("Sun of the client".into(), "Sun of the launcher".into(), "custom/sun-2"));
        // an old client that runs gets it afterwards, unless something was picked there meanwhile
        pick(&mut picks, "none");
        deliver(&c, &l, &picks, &mut last, true, false).unwrap();
        assert_eq!(set()["capeChoice"], "custom/sun-2");
        deliver(&c, &l, &picks, &mut last, false, false).unwrap();
        assert_eq!(set()["capeChoice"], "none");
        pick(&mut picks, "custom/red");
        deliver(&c, &l, &picks, &mut last, true, false).unwrap();
        save("capeChoice", "essential");
        deliver(&c, &l, &picks, &mut last, false, false).unwrap();
        assert_eq!(set()["capeChoice"], "essential");
        // one that listens gets it at once, and what it did not take before it ended is not lost
        fs::create_dir_all(inbox(&c)).unwrap();
        pick(&mut picks, "vanilla");
        deliver(&c, &l, &picks, &mut last, true, false).unwrap();
        let file = inbox(&c).join("picks.json");
        assert_eq!((util::load_json::<Inbox>(&file).unwrap().set["capeChoice"].as_deref(), set()["capeChoice"].as_str()), (Some("vanilla"), "essential"));
        deliver(&c, &l, &picks, &mut last, false, false).unwrap();
        assert_eq!((set()["capeChoice"].as_str(), file.exists()), ("vanilla", false));
        fs::remove_dir_all(d).unwrap();
    }
    #[test]
    fn options_keep_their_lines() {
        let f = std::env::temp_dir().join(format!("cl-{:x}.txt", rand::random::<u32>()));
        fs::write(&f, "version:4440\nfov:0.5\nresourcePacks:[\"vanilla\"]\nkey_key.attack:key.mouse.left\n").unwrap();
        write_options(&f, &m(&[("fov", "1.0"), ("nope", "1")]), false).unwrap();
        assert_eq!(fs::read_to_string(&f).unwrap(), "version:4440\nfov:1.0\nresourcePacks:[\"vanilla\"]\nkey_key.attack:key.mouse.left\n");
        let (o, v) = read_options(&f);
        assert_eq!((o.len(), v.as_deref()), (2, Some("4440")));
        fs::remove_file(f).unwrap();
    }
}
