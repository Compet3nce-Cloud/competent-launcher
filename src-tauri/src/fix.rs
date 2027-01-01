//! Mods that fit together. What each mod says about itself is checked the way the loader does it, before the game starts; when
//! something doesn't fit, other versions from Modrinth are tried until everything does. A mod is only turned off when there is no
//! version that fits. The same search brings all mods up to date without breaking them.
use crate::{client, content, instances::Instance, modrinth::{self, Version}, needs::{self, Mod}, net, paths, task::{self, Task}, util};
use anyhow::{anyhow, bail, Result};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// How many versions of one mod are tried, and how many files are looked at in all.
const TRIES: usize = 14;
const FILES: usize = 160;

pub struct World { mc: String, loader: String, loader_version: String }

impl World {
    fn of(i: &Instance) -> World { World { mc: i.mc.clone(), loader: i.loader.clone(), loader_version: i.loader_version.clone() } }
    /// What is there besides mods: None when it is no such thing, Some("") when its version is not known here.
    fn own(&self, id: &str) -> Option<&str> {
        match id {
            // snapshots count differently inside the game
            "minecraft" => Some(if self.mc.split('.').all(|x| !x.is_empty() && x.bytes().all(|b| b.is_ascii_digit())) { &self.mc } else { "" }),
            "fabricloader" | "fabric-loader" => Some(if self.loader == "fabric" { &self.loader_version } else { "" }),
            "forge" | "neoforge" => Some(if self.loader == id { &self.loader_version } else { "" }),
            "java" | "quilt_loader" | "quilted_loader" | "javafml" | "lowcodefml" | "mixinextras" | "mixin" => Some(""),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Kind { Missing, Version, Never, Twice }

#[derive(Clone, Debug)]
struct Problem { kind: Kind, a: usize, b: Option<usize>, id: String, any: Vec<String>, have: String }

fn check(on: &[(usize, &Mod)], w: &World) -> Vec<Problem> {
    let mut out = vec![];
    let on: Vec<_> = on.iter().filter(|x| !x.1.server && !x.1.id.is_empty()).collect();
    for (n, (a, m)) in on.iter().enumerate() {
        for (b, o) in &on[n + 1..] {
            // the same version twice is no trouble for Fabric
            if o.id == m.id && (m.maven || o.version != m.version) { out.push(Problem { kind: Kind::Twice, a: *a, b: Some(*b), id: m.id.clone(), any: vec![], have: o.version.clone() }) }
        }
        for d in &m.needs {
            let p = |kind, b, have: &str| Problem { kind, a: *a, b, id: d.id.clone(), any: d.any.clone(), have: have.into() };
            if let Some(v) = w.own(&d.id) {
                if !v.is_empty() && !needs::fits(v, &d.any, m.maven) { out.push(p(Kind::Version, None, v)) }
                continue;
            }
            if m.has(&d.id).is_some() { continue }
            let roots: Vec<(usize, &str)> = on.iter().filter_map(|(i, o)| o.has(&d.id).map(|v| (*i, v))).collect();
            if !roots.is_empty() {
                if !roots.iter().any(|(_, v)| needs::fits(v, &d.any, m.maven)) { out.push(p(Kind::Version, Some(roots[0].0), roots[0].1)) }
                continue;
            }
            let packed: Vec<(usize, &str)> = on.iter().flat_map(|(i, o)| o.packed(&d.id).map(move |v| (*i, v))).collect();
            if packed.iter().any(|(_, v)| needs::fits(v, &d.any, m.maven)) { continue }
            out.push(match packed.iter().find(|x| x.0 != *a) { Some((i, v)) => p(Kind::Version, Some(*i), v), None => p(Kind::Missing, None, "") });
        }
        for d in &m.never {
            let p = |b, have: &str| Problem { kind: Kind::Never, a: *a, b, id: d.id.clone(), any: d.any.clone(), have: have.into() };
            if let Some(v) = w.own(&d.id) { if !v.is_empty() && needs::fits(v, &d.any, m.maven) { out.push(p(None, v)) } continue }
            for (i, o) in &on { if i != a { if let Some(v) = o.has(&d.id).filter(|v| needs::fits(v, &d.any, m.maven)) { out.push(p(Some(*i), v)) } } }
        }
    }
    out
}

fn title(id: &str) -> String { match id { "minecraft" => "Minecraft", "fabricloader" | "fabric-loader" => "Fabric Loader", "fabric-api" | "fabric" => "Fabric API", "forge" => "Forge", "neoforge" => "NeoForge", x => x }.to_string() }

fn say(p: &Problem, name: &dyn Fn(usize) -> String) -> String {
    let what = p.b.map(name).unwrap_or_else(|| title(&p.id));
    let range = if p.any.is_empty() || p.any.iter().any(|x| x == "*") { String::new() } else { format!(" {}", p.any.join(" or ")) };
    match p.kind {
        Kind::Missing => format!("{} needs {}{range}, which is missing", name(p.a), title(&p.id)),
        Kind::Version => format!("{} needs {what}{range}, but {} is there", name(p.a), p.have),
        Kind::Never => format!("{} does not work with {what} {}", name(p.a), p.have),
        Kind::Twice => format!("{} is there twice", name(p.a)),
    }
}

// ---------- before the game starts ----------

/// The mods of an instance with what they say: [(what the list says, what it needs)].
fn mods(g: &Path, loader: &str) -> Result<Vec<(Value, Mod)>> {
    let l = content::list(g, "mod", None)?;
    let out = l.into_iter().map(|v| {
        let p = g.join("mods").join(v["file"].as_str().unwrap_or(""));
        let m = v["sha1"].as_str().and_then(|h| needs::of(&p, h, loader).ok()).unwrap_or_default();
        (v, m)
    }).collect();
    needs::save();
    Ok(out)
}

/// What the loader would complain about, in words. Nothing when it can't be told.
pub fn look(i: &Instance) -> Result<Vec<String>> {
    if i.loader == "vanilla" { return Ok(vec![]) }
    let g = i.folder()?;
    // somebody who writes their own rules knows better
    if g.join("config").join("fabric_loader_dependencies.json").is_file() { return Ok(vec![]) }
    let l = mods(&g, &i.loader)?;
    let on: Vec<(usize, &Mod)> = l.iter().enumerate().filter(|(_, x)| x.0["on"] == true).map(|(n, x)| (n, &x.1)).collect();
    let name = |n: usize| l[n].0["name"].as_str().unwrap_or("").to_string();
    Ok(check(&on, &World::of(i)).iter().map(|p| say(p, &name)).collect())
}

// ---------- after it failed ----------

const MISFIT: [&str; 7] = ["Incompatible mods found", "mods are incompatible with the game or each other", "incompatible mod set", "Mod resolution failed", "Missing or unsupported mandatory dependencies", "Missing mandatory dependencies", "Could not find required mod"];

/// The ends of the logs the game wrote since then. The Modrinth App keeps what was printed before the game's own log began.
fn logs(g: &Path, since: i64) -> Vec<String> {
    ["latest.log", "launcher_log.txt"].iter().filter(|f| util::mtime(&g.join("logs").join(f)) >= since).filter_map(|f| crate::game::log(g, &format!("logs/{f}"), 600_000).ok()).collect()
}

/// The loader says that the mods don't fit together. It shows that in a window of its own, so the game seems to run meanwhile.
pub fn refused(g: &Path, since: i64) -> bool { logs(g, since).iter().any(|s| MISFIT.iter().any(|m| s.contains(m))) }

/// Ids of mods that the game blames for its end, the likeliest first.
pub fn blamed(g: &Path, since: i64, report: Option<&str>) -> Vec<String> {
    let mut all = logs(g, since);
    if let Some(r) = report.and_then(|f| crate::game::log(g, f, 1 << 20).ok()) { all.insert(0, r) }
    let mut out = vec![];
    for s in &all { for l in s.lines() { for id in blame(l) { if !out.contains(&id) { out.push(id) } } } }
    out.truncate(3);
    out
}

fn blame(l: &str) -> Vec<String> {
    let id = |s: &str| -> Option<String> {
        let x: String = s.trim_start_matches(['\'', '"']).chars().take_while(|c| c.is_ascii_alphanumeric() || "_-".contains(*c)).collect();
        (x.len() > 1 && !matches!(x.as_str(), "minecraft" | "java" | "fabricloader" | "forge" | "neoforge" | "fabric-api" | "unknown")).then_some(x)
    };
    let after = |k: &str| l.split_once(k).and_then(|x| id(x.1));
    let mut out = vec![];
    if l.contains("Could not execute entrypoint") || l.contains("due to errors") { out.extend(after("provided by ")) }
    out.extend(after("Mixin apply for mod ").filter(|_| l.contains("failed")));
    let low = l.to_lowercase();
    if low.contains("mixin") && (low.contains("failed") || low.contains("failure")) { out.extend(after(" from mod ")) }
    if low.contains("has failed to load correctly") { out.extend(l.rsplit_once('(').and_then(|x| id(x.1))) }
    // Fabric: Mod 'Name' (id) 1.0 requires ...
    if low.contains("mod '") && (low.contains("requires") || low.contains("incompatible")) { out.extend(after("' (")) }
    out
}

// ---------- looking for what fits ----------

struct Choice { info: Mod, version: Option<Version>, jar: Option<PathBuf> }

struct Part {
    /// The file it is now; none for a mod that has to be added.
    file: Option<String>,
    name: String,
    on: bool,
    /// Stays as it is, whatever happens.
    keep: bool,
    project: Option<String>,
    now: Option<Version>,
    /// The first is the file that is there.
    choices: Vec<Choice>,
    more: Option<Vec<Version>>,
}

type State = Vec<Option<usize>>;

struct Search<'a> { t: &'a Task, w: World, parts: Vec<Part>, at: State, files: usize, asked: HashMap<String, Option<usize>>, crashed: Vec<String>, off: HashSet<usize> }

fn jars() -> PathBuf { paths::cache().join("jars") }

impl Search<'_> {
    fn check(&self, s: &State) -> Vec<Problem> {
        let on: Vec<(usize, &Mod)> = s.iter().enumerate().filter_map(|(i, c)| c.map(|c| (i, &self.parts[i].choices[c].info))).collect();
        check(&on, &self.w)
    }

    /// As many of the new versions as go in without new trouble.
    fn gently(&self, first: &State, newest: &State) -> State {
        let mut s = first.clone();
        s.resize(self.parts.len(), None);
        loop {
            let mut more = false;
            for i in 0..newest.len() {
                if s[i] == newest[i] { continue }
                let mut x = s.clone();
                x[i] = newest[i];
                if self.check(&x).len() <= self.check(&s).len() { s = x; more = true }
            }
            if !more { return s }
        }
    }

    async fn fetch(&mut self, v: Version) -> Result<Choice> {
        self.t.check()?;
        let f = v.file()?.clone();
        let to = jars().join(format!("{}.jar", f.hashes.sha1));
        if f.hashes.sha1.len() != 40 || !paths::plain(&f.hashes.sha1) { bail!("{} has no checksum", v.name) }
        self.files += 1;
        net::download(&task::silent(), &f.url, &to, &f.check(), (0.0, 0.0)).await?;
        let (p, h, l) = (to.clone(), f.hashes.sha1.clone(), self.w.loader.clone());
        let info = task::blocking(move || needs::of(&p, &h, &l)).await?;
        Ok(Choice { info, version: Some(v), jar: Some(to) })
    }

    /// The versions of a project for this game, the best first: full releases, then the rest.
    async fn list(&self, project: &str, now: Option<&Version>) -> Result<Vec<Version>> {
        let l = match modrinth::versions(project, &self.w.mc, &modrinth::runs(&self.w.loader)).await { Err(e) if e.is::<net::Missing>() => vec![], x => x? };
        let kind = now.map(|v| v.version_type.clone()).unwrap_or_default();
        let (mut a, b): (Vec<_>, Vec<_>) = l.into_iter().partition(|v| v.version_type == "release" || v.version_type == kind);
        a.extend(b);
        a.truncate(TRIES);
        // the next one is taken from the end
        a.reverse();
        Ok(a)
    }

    /// Choice n of a part, looked up when it is not known yet.
    async fn choice(&mut self, p: usize, n: usize) -> Result<bool> {
        while self.parts[p].choices.len() <= n {
            let Some(project) = self.parts[p].project.clone() else { return Ok(false) };
            if self.parts[p].more.is_none() { self.parts[p].more = Some(self.list(&project, self.parts[p].now.as_ref()).await?) }
            let Some(v) = self.parts[p].more.as_mut().and_then(Vec::pop) else { return Ok(false) };
            if self.files >= FILES { return Ok(false) }
            if self.parts[p].now.as_ref().is_some_and(|x| x.id == v.id) || self.parts[p].choices.iter().any(|c| c.version.as_ref().is_some_and(|x| x.id == v.id)) { continue }
            self.t.status(format!("Trying {} {}", self.parts[p].name, v.version_number));
            match self.fetch(v).await {
                Ok(c) if self.crashed.contains(&format!("{} {}", c.info.id, c.info.version)) => {}
                Ok(c) => self.parts[p].choices.push(c),
                Err(e) => { self.t.check()?; util::log(&format!("fix: {}", task::text(&e))) }
            }
        }
        Ok(true)
    }

    /// A part that brings what is missing: one that is turned off, or a new one from Modrinth.
    async fn provider(&mut self, p: &Problem) -> Result<Option<usize>> {
        let id = &p.id;
        let maven = matches!(self.w.loader.as_str(), "forge" | "neoforge");
        let good = |m: &Mod| m.has(id).into_iter().chain(m.packed(id)).any(|v| needs::fits(v, &p.any, maven));
        if let Some(i) = (0..self.parts.len()).find(|i| self.at[*i].is_none() && !self.off.contains(i) && good(&self.parts[*i].choices[0].info)) { return Ok(Some(i)) }
        if let Some(x) = self.asked.get(id) { return Ok(x.filter(|i| !self.off.contains(i))) }
        let mut tries: Vec<String> = vec![];
        if let Some(v) = self.at[p.a].and_then(|c| self.parts[p.a].choices[c].version.clone()).or(self.parts[p.a].now.clone()) {
            tries.extend(v.dependencies.iter().filter(|d| d.dependency_type == "required").filter_map(|d| d.project_id.clone()));
        }
        if id == "fabric" || id.starts_with("fabric-") && id.ends_with(|c: char| c.is_ascii_digit()) { tries.push("fabric-api".into()) }
        let known = match id.as_str() { "cloth-config2" => "cloth-config", "yet_another_config_lib_v3" | "yet_another_config_lib" => "yacl", "architectury" => "architectury-api", "owo" => "owo-lib", "midnightlib" => "midnightlib", x => x };
        tries.extend([known.to_string(), known.replace('_', "-")]);
        let mut seen = HashSet::new();
        for project in tries {
            if !seen.insert(project.clone()) || self.parts.iter().any(|x| x.project.as_deref() == Some(&project)) { continue }
            let Ok(mut l) = self.list(&project, None).await else { continue };
            let mut choices = vec![];
            for _ in 0..3 {
                let Some(v) = l.pop() else { break };
                self.t.status(format!("Trying {}", v.name));
                let Ok(c) = self.fetch(v).await else { self.t.check()?; continue };
                let fits = good(&c.info);
                // another mod altogether
                if !fits && c.info.has(id).is_none() && c.info.packed(id).next().is_none() { break }
                choices.push(c);
                if fits { break }
            }
            let Some(n) = choices.iter().position(|c| good(&c.info)) else { continue };
            choices.swap(0, n);
            let project = choices[0].version.as_ref().map(|v| v.project_id.clone()).unwrap_or(project);
            if self.parts.iter().any(|x| x.project.as_deref() == Some(&project)) { continue }
            let name = Some(choices[0].info.name.clone()).filter(|n| !n.is_empty()).unwrap_or_else(|| title(id));
            self.parts.push(Part { file: None, name, on: false, keep: false, project: Some(project), now: None, choices, more: Some(l) });
            self.at.push(None);
            self.asked.insert(id.clone(), Some(self.parts.len() - 1));
            return Ok(Some(self.parts.len() - 1));
        }
        self.asked.insert(id.clone(), None);
        Ok(None)
    }

    async fn solve(&mut self) -> Result<Vec<Problem>> {
        let mut seen: HashSet<State> = HashSet::new();
        // ways that do not make it better at once are allowed now and then: two mods may have to change together
        let mut sideways = 12;
        for _ in 0..200 {
            self.t.check()?;
            // parts that were added meanwhile are off in older states
            seen.insert(self.at.clone());
            let all = self.check(&self.at);
            let Some(p) = all.first().cloned() else { return Ok(all) };
            let fixed = |s: &Self, i: usize| s.parts[i].keep;
            if p.kind == Kind::Twice {
                let (a, b) = (p.a, p.b.unwrap());
                let v = |i: usize| self.parts[i].choices[self.at[i].unwrap()].info.version.clone();
                let old = if fixed(self, b) || !fixed(self, a) && needs::maven_cmp(&v(a), &v(b)).is_lt() { a } else { b };
                self.at[old] = None;
                self.off.insert(old);
                continue;
            }
            let mut next: Option<State> = None;
            let mut beside: Option<State> = None;
            if p.kind == Kind::Missing {
                if let Some(i) = self.provider(&p).await? { let mut s = self.at.clone(); s[i] = Some(0); if !seen.contains(&s) { next = Some(s) } }
            }
            if next.is_none() {
                'look: for i in p.b.into_iter().chain([p.a]) {
                    if fixed(self, i) { continue }
                    // the newest first, then what was there
                    for n in [1, 0].into_iter().chain(2..TRIES + 2) {
                        if !self.choice(i, n).await? { if n == 1 { continue } break }
                        let mut s = self.at.clone();
                        if s[i] == Some(n) || n == 0 && self.parts[i].file.is_some() && self.crashed.contains(&format!("{} {}", self.parts[i].choices[0].info.id, self.parts[i].choices[0].info.version)) { continue }
                        s[i] = Some(n);
                        if seen.contains(&s) { continue }
                        let left = self.check(&s);
                        if left.len() < all.len() { next = Some(s); break 'look }
                        if beside.is_none() && left.len() == all.len() && !left.iter().any(|q| q.kind == p.kind && q.a == p.a && q.b == p.b && q.id == p.id && q.any == p.any) { beside = Some(s) }
                    }
                }
            }
            if next.is_none() && sideways > 0 && beside.is_some() { sideways -= 1; next = beside }
            if let Some(s) = next { self.at = s; continue }
            // nothing fits: without which of the two is less missing?
            let mut best: Option<(usize, usize)> = None;
            for i in [Some(p.a), p.b].into_iter().flatten() {
                if fixed(self, i) { continue }
                let mut s = self.at.clone();
                s[i] = None;
                let n = self.check(&s).len();
                if best.is_none_or(|b| n < b.0) { best = Some((n, i)) }
            }
            let Some((_, i)) = best else { return Ok(all) };
            self.at[i] = None;
            self.off.insert(i);
        }
        Ok(self.check(&self.at))
    }
}

// ---------- the plan ----------

#[derive(Clone, Serialize)]
pub struct Change {
    /// version, add, off or on
    what: &'static str,
    name: String,
    from: String,
    to: String,
    file: Option<String>,
    #[serde(skip)]
    jar: Option<PathBuf>,
    #[serde(skip)]
    new_file: String,
    #[serde(skip)]
    on: bool,
}

#[derive(Clone, Serialize, Default)]
pub struct Plan { changes: Vec<Change>, left: Vec<String>, #[serde(skip)] client: bool }

static PLANS: Mutex<Option<HashMap<String, Plan>>> = Mutex::new(None);

fn crashed_file(id: &str) -> PathBuf { paths::instance(id).join("crashed.json") }

/// Works out what has to change. `bad`: mods that made the game crash; `update`: everything gets its newest version that fits.
pub async fn plan(t: &Task, i: &Instance, bad: &[String], update: bool) -> Result<Plan> {
    if i.loader == "vanilla" { bail!("There are no mods in {}", i.name) }
    let g = i.folder()?;
    t.status("Looking at the mods");
    let (g2, l2) = (g.clone(), i.loader.clone());
    let list = task::blocking(move || mods(&g2, &l2)).await?;
    let hashes: Vec<String> = list.iter().filter_map(|(v, _)| v["sha1"].as_str().map(str::to_string)).collect();
    let known = modrinth::identify(&hashes).await?;
    let mut parts = vec![];
    let mut at: State = vec![];
    for (v, info) in &list {
        let now: Option<Version> = v["sha1"].as_str().and_then(|h| serde_json::from_value(known[h].clone()).ok());
        let on = v["on"] == true;
        parts.push(Part {
            file: v["file"].as_str().map(str::to_string), name: v["name"].as_str().unwrap_or("").into(), on, keep: info.id == "competentclient", project: now.as_ref().map(|v| v.project_id.clone()), now,
            choices: vec![Choice { info: info.clone(), version: None, jar: None }], more: None,
        });
        at.push(on.then_some(0));
    }
    let mut crashed: Vec<String> = util::load_json(&crashed_file(&i.id)).unwrap_or_default();
    for p in &parts { if p.on && !p.keep && bad.iter().any(|b| p.choices[0].info.has(b).is_some()) { crashed.push(format!("{} {}", p.choices[0].info.id, p.choices[0].info.version)) } }
    let mut s = Search { t, w: World::of(i), parts, at, files: 0, asked: HashMap::new(), crashed, off: HashSet::new() };
    if update {
        t.status("Looking for updates");
        let on: Vec<Value> = list.iter().map(|x| x.0.clone()).collect();
        let new = content::updates(&on, &i.mc, &i.loader, "mod").await?;
        let n = new.len().max(1);
        for (k, u) in new.iter().enumerate() {
            let Some(p) = s.parts.iter().position(|p| p.file.as_deref() == u["file"].as_str()) else { continue };
            if s.parts[p].keep { continue }
            let Ok(v) = serde_json::from_value::<Version>(u["version"].clone()) else { continue };
            t.status(format!("Downloading {} ({} of {n})", s.parts[p].name, k + 1));
            t.progress(k as f32 / n as f32);
            match s.fetch(v).await {
                Ok(c) if s.crashed.contains(&format!("{} {}", c.info.id, c.info.version)) => {}
                // (one that is turned off gets its new version, too, and stays off)
                Ok(c) => { s.parts[p].choices.push(c); if s.at[p].is_some() { s.at[p] = Some(1) } }
                Err(e) => { t.check()?; util::log(&format!("update of a mod: {}", task::text(&e))) }
            }
        }
        // the limit is for the search after it
        s.files = 0;
    }
    let blamed: Vec<usize> = if bad.is_empty() { vec![] } else { (0..s.parts.len()).filter(|p| s.parts[*p].on && !s.parts[*p].keep && bad.iter().any(|b| s.parts[*p].choices[0].info.has(b).is_some())).collect() };
    for p in blamed { if s.choice(p, 1).await? { s.at[p] = Some(1) } else { s.at[p] = None; s.off.insert(p); } }
    t.status("Looking for versions that fit together");
    let (first, newest) = (s.parts.iter().map(|p| p.on.then_some(0)).collect::<State>(), s.at.clone());
    let mut left = s.solve().await?;
    // an update must not cost a mod that works now: then only what goes in without trouble is new
    let sad: HashSet<usize> = s.check(&first).iter().map(|p| p.a).collect();
    if update && (0..first.len()).any(|i| first[i].is_some() && s.at[i].is_none() && !sad.contains(&i)) {
        s.at = s.gently(&first, &newest);
        s.off.clear();
        left = s.solve().await?;
    }
    needs::save();
    let _ = util::save_json(&crashed_file(&i.id), &s.crashed);
    let name = |n: usize| s.parts[n].name.clone();
    let mut out = Plan { left: left.iter().map(|p| say(p, &name)).collect(), ..Default::default() };
    for (n, p) in s.parts.iter().enumerate() {
        // an update for one that is turned off
        let c = s.at[n].or_else(|| (update && !p.on && p.file.is_some() && p.choices.len() > 1).then_some(1));
        let Some(c) = c else {
            if p.on { out.changes.push(Change { what: "off", name: p.name.clone(), from: p.choices[0].info.version.clone(), to: String::new(), file: p.file.clone(), jar: None, new_file: String::new(), on: false }) }
            continue;
        };
        let (c, on) = (&p.choices[c], s.at[n].is_some());
        let what = match (&p.file, &c.version) { (None, _) => "add", (_, Some(_)) => "version", (_, None) if on && !p.on => "on", _ => continue };
        let of = |c: &Choice| c.version.as_ref().map(|v| v.version_number.clone()).filter(|v| !v.is_empty()).unwrap_or_else(|| c.info.version.clone());
        out.changes.push(Change {
            what, name: p.name.clone(), from: if p.file.is_some() { p.now.as_ref().map(|v| v.version_number.clone()).filter(|v| !v.is_empty()).unwrap_or_else(|| of(&p.choices[0])) } else { String::new() }, to: of(c), file: p.file.clone(),
            jar: c.jar.clone(), new_file: c.version.as_ref().and_then(|v| v.file().ok()).map(|f| f.filename.clone()).unwrap_or_default(), on,
        });
    }
    out.changes.sort_by_key(|c| (c.what != "off", c.name.to_lowercase()));
    if update {
        // the client has its own releases
        if let Some(have) = client::installed(&g).filter(|c| c["on"] == true) {
            if let Ok(Some(r)) = client::release(&i.mc).await {
                let (a, b) = (have["version"].as_str().unwrap_or(""), r["version"].as_str().unwrap_or(""));
                if util::newer(b, a) { out.client = true; out.changes.push(Change { what: "version", name: "Competent Client".into(), from: a.into(), to: b.into(), file: None, jar: None, new_file: String::new(), on: true }) }
            }
        }
    }
    PLANS.lock().unwrap().get_or_insert_with(HashMap::new).insert(i.id.clone(), out.clone());
    Ok(out)
}

/// Does what the last plan for this instance says. What is replaced goes to the recycle bin.
pub async fn apply(t: &Task, i: &Instance) -> Result<Value> {
    let p = PLANS.lock().unwrap().get_or_insert_with(HashMap::new).remove(&i.id).ok_or_else(|| anyhow!("Look for what fits again first"))?;
    let g = i.folder()?;
    t.status("Changing the mods");
    if p.client { client::install(t, &g, &i.mc).await?; }
    let changes = p.changes.clone();
    task::blocking(move || put(&g.join("mods"), &changes)).await?;
    // downloads that were only tried are not needed any more
    let _ = fs::remove_dir_all(jars());
    task::changed("content");
    task::changed("instances");
    Ok(json!(p.changes.len()))
}

fn put(dir: &Path, changes: &[Change]) -> Result<()> {
    let busy = |f: &str, e: std::io::Error| anyhow!("{f} is in use: {e}");
    // everything has to be there before the first file is touched
    for c in changes {
        if let Some(f) = &c.file { if !paths::plain(f) || !dir.join(f).is_file() { bail!("{f} is not there any more, look again") } }
        if let Some(j) = &c.jar {
            if !paths::plain(&c.new_file) { bail!("{} has a file that can't be used", c.name) }
            fs::copy(j, dir.join(format!("{}.new", c.new_file)))?;
        }
    }
    let bare = |f: &str| if f.to_lowercase().ends_with(content::OFF) { f[..f.len() - content::OFF.len()].to_string() } else { f.to_string() };
    for c in changes {
        match (&c.jar, &c.file) {
            (Some(_), old) => {
                if let Some(f) = old { util::bin(&dir.join(f))? }
                let to = dir.join(if c.on { c.new_file.clone() } else { format!("{}{}", c.new_file, content::OFF) });
                util::bin(&to)?;
                util::retry(|| fs::rename(dir.join(format!("{}.new", c.new_file)), &to)).map_err(|e| busy(&c.new_file, e))?;
            }
            (None, Some(f)) => {
                let to = dir.join(if c.on { bare(f) } else { format!("{}{}", bare(f), content::OFF) });
                if to != dir.join(f) { if to.exists() { util::bin(&to)? } util::retry(|| fs::rename(dir.join(f), &to)).map_err(|e| busy(f, e))? }
            }
            _ => {}
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::needs::Need;
    fn m(id: &str, v: &str, needs: &[(&str, &str)]) -> Mod { Mod { id: id.into(), name: id.into(), version: v.into(), needs: needs.iter().map(|(i, r)| Need { id: i.to_string(), any: vec![r.to_string()] }).collect(), ..Default::default() } }
    #[test]
    fn what_does_not_fit() {
        let w = World { mc: "1.21.11".into(), loader: "fabric".into(), loader_version: "0.18.4".into() };
        let mut api = m("fabric-api", "0.140.0+1.21.11", &[("minecraft", ">=1.21.11 <1.21.12"), ("java", ">=21")]);
        api.inside.push(("fabric-rendering-v1".into(), "16.0.0".into()));
        let kinds = |l: &[&Mod]| check(&l.iter().enumerate().map(|(i, m)| (i, *m)).collect::<Vec<_>>(), &w).iter().map(|p| p.kind).collect::<Vec<_>>();
        let (sodium, iris) = (m("sodium", "0.8.1", &[("fabric-rendering-v1", ">=2"), ("fabricloader", ">=0.16")]), m("iris", "1.9", &[("sodium", "0.7.x")]));
        assert!(kinds(&[&api, &sodium]).is_empty());
        assert_eq!(kinds(&[&api, &sodium, &iris]), [Kind::Version]);
        assert_eq!(kinds(&[&sodium]), [Kind::Missing]);
        assert_eq!(kinds(&[&api, &sodium, &m("sodium", "0.7.0", &[])]), [Kind::Twice]);
        assert_eq!(kinds(&[&m("x", "1", &[("minecraft", "1.21.10"), ("fabricloader", ">=0.19")])]), [Kind::Version, Kind::Version]);
        let mut old = m("old", "1", &[]);
        old.never.push(Need { id: "sodium".into(), any: vec![">=0.8".into()] });
        assert_eq!(kinds(&[&api, &sodium, &old]), [Kind::Never]);
    }
    #[test]
    fn who_is_blamed() {
        assert_eq!(blame("java.lang.RuntimeException: Could not execute entrypoint stage 'client' due to errors, provided by 'bad_mod' at 'a.b.C'!"), ["bad_mod"]);
        assert_eq!(blame("org.spongepowered.asm.mixin.transformer.throwables.MixinTransformerError: Mixin apply for mod zoomy failed zoomy.mixins.json:A from mod zoomy -> x")[0], "zoomy");
        assert!(blame("[12:00:00] [main/WARN]: Reference map 'x.json' for x.mixins.json could not be read").is_empty());
        assert!(blame("[main/INFO]: Loading 4 mods: - iris 1.9 - sodium 0.8").is_empty());
    }
}
