//! What a mod says it needs and what it can't be with, read from its jar, and whether a version fits: by Fabric's rules for Fabric
//! and Quilt, by Maven's for Forge and NeoForge.
use crate::{content, paths, util};
use anyhow::Result;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::cmp::Ordering;
use std::collections::HashMap;
use std::fs;
use std::io::{Cursor, Read, Seek};
use std::path::Path;
use std::sync::Mutex;

/// One line of what it needs: any of these ranges will do; none at all means every version.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq)]
pub struct Need { pub id: String, pub any: Vec<String> }

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Mod {
    pub id: String,
    pub name: String,
    pub version: String,
    /// Other ids it stands for, each with its version.
    pub also: Vec<(String, String)>,
    /// What is packed inside, at any depth: used only where it is needed.
    pub inside: Vec<Mod>,
    pub needs: Vec<Need>,
    pub never: Vec<Need>,
    /// Ranges are written as Maven does.
    pub maven: bool,
    /// Only for servers: the game leaves it out.
    pub server: bool,
}

impl Mod {
    pub fn ids(&self) -> impl Iterator<Item = &str> { std::iter::once(self.id.as_str()).chain(self.also.iter().map(|a| a.0.as_str()).filter(|i| *i != self.id)) }
    /// The version under this id, when it is this mod.
    pub fn has(&self, id: &str) -> Option<&str> {
        if self.id == id { return Some(&self.version) }
        self.also.iter().find(|a| a.0 == id).map(|a| a.1.as_str())
    }
    pub fn packed<'a>(&'a self, id: &'a str) -> impl Iterator<Item = &'a str> + 'a { self.inside.iter().filter_map(move |m| m.has(id)) }
}

// ---------- reading jars ----------

static KNOWN: Mutex<Option<HashMap<String, Mod>>> = Mutex::new(None);

fn file() -> std::path::PathBuf { paths::cache().join("needs.json") }

/// Which of the descriptions in a jar counts.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Way { Fabric, Forge, Neo }
fn way(loader: &str, mc: &str) -> Way {
    match loader {
        "forge" => Way::Forge,
        // the first ones still read what is written for Forge
        "neoforge" => if matches!(mc, "1.20.1" | "1.20.2" | "1.20.3" | "1.20.4") { Way::Forge } else { Way::Neo },
        _ => Way::Fabric,
    }
}

/// Of a jar, remembered by its checksum.
pub fn of(p: &Path, sha1: &str, loader: &str, mc: &str) -> Result<Mod> {
    let way = way(loader, mc);
    let key = format!("{sha1}|{way:?}");
    if let Some(m) = KNOWN.lock().unwrap().get_or_insert_with(|| util::load_json(&file()).unwrap_or_default()).get(&key) { return Ok(m.clone()) }
    let m = read(&mut zip::ZipArchive::new(std::io::BufReader::new(fs::File::open(p)?))?, way, 0);
    KNOWN.lock().unwrap().as_mut().unwrap().insert(key, m.clone());
    Ok(m)
}

pub fn save() { if let Some(k) = KNOWN.lock().unwrap().as_ref() { let _ = util::write(&file(), serde_json::to_string(k).unwrap_or_default().as_bytes()); } }

pub fn maven(loader: &str) -> bool { matches!(loader, "forge" | "neoforge") }

fn bytes<R: Read + Seek>(z: &mut zip::ZipArchive<R>, name: &str, most: u64) -> Option<Vec<u8>> {
    let f = z.by_name(name).ok()?;
    if f.size() > most { return None }
    let mut b = vec![];
    f.take(most).read_to_end(&mut b).ok()?;
    Some(b)
}
fn text<R: Read + Seek>(z: &mut zip::ZipArchive<R>, name: &str) -> Option<String> { bytes(z, name, 1 << 20).map(|b| String::from_utf8_lossy(&b).trim_start_matches('\u{feff}').to_string()) }

fn read<R: Read + Seek>(z: &mut zip::ZipArchive<R>, way: Way, deep: u8) -> Mod {
    let (mut m, jars) = if way == Way::Fabric { fabric(z) } else { forge(z, way) };
    if deep < 3 {
        for j in jars {
            let Some(b) = bytes(z, j.trim_start_matches('/'), 64 << 20) else { continue };
            let Ok(mut y) = zip::ZipArchive::new(Cursor::new(b)) else { continue };
            let mut n = read(&mut y, way, deep + 1);
            let more = std::mem::take(&mut n.inside);
            if !n.id.is_empty() { m.inside.push(n) }
            m.inside.extend(more);
        }
    }
    m
}

fn words(v: &Value) -> Vec<String> { match v { Value::String(s) => vec![s.clone()], Value::Array(a) => a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect(), _ => vec![] } }

fn fabric<R: Read + Seek>(z: &mut zip::ZipArchive<R>) -> (Mod, Vec<String>) {
    let mut m = Mod::default();
    if let Some(j) = text(z, "fabric.mod.json").and_then(|s| content::loose(&s)) {
        m.id = j["id"].as_str().unwrap_or("").into();
        m.name = j["name"].as_str().unwrap_or(&m.id).into();
        m.version = j["version"].as_str().unwrap_or("").into();
        m.server = j["environment"] == "server";
        m.also = words(&j["provides"]).into_iter().map(|i| (i, m.version.clone())).collect();
        let list = |v: &Value| -> Vec<Need> { v.as_object().into_iter().flatten().map(|(k, v)| Need { id: k.clone(), any: words(v) }).collect() };
        m.needs = list(&j["depends"]);
        m.never = list(&j["breaks"]);
        let jars = j["jars"].as_array().into_iter().flatten().filter_map(|x| x["file"].as_str().map(str::to_string)).collect();
        return (m, jars);
    }
    // Quilt's own way of writing has more forms than are worth following: only what the mod is
    if let Some(j) = text(z, "quilt.mod.json").and_then(|s| content::loose(&s)) {
        let q = &j["quilt_loader"];
        m.id = q["id"].as_str().unwrap_or("").into();
        m.name = q["metadata"]["name"].as_str().unwrap_or(&m.id).into();
        m.version = q["version"].as_str().unwrap_or("").into();
        m.also = q["provides"].as_array().into_iter().flatten().filter_map(|p| p.as_str().or(p["id"].as_str()).map(|i| (i.to_string(), p["version"].as_str().unwrap_or(&m.version).to_string()))).collect();
        return (m, words(&q["jars"]));
    }
    (m, vec![])
}

fn forge<R: Read + Seek>(z: &mut zip::ZipArchive<R>, way: Way) -> (Mod, Vec<String>) {
    let mut m = Mod { maven: true, ..Default::default() };
    let jars = text(z, "META-INF/jarjar/metadata.json").and_then(|s| content::loose(&s)).map(|j| j["jars"].as_array().into_iter().flatten().filter_map(|x| x["path"].as_str().map(str::to_string)).collect())
        // some bring a loader of their own, which finds them without a list
        .unwrap_or_else(|| z.file_names().filter(|n| n.starts_with("META-INF/jarjar/") && n.ends_with(".jar")).map(str::to_string).collect());
    let neo = if way == Way::Neo { text(z, "META-INF/neoforge.mods.toml") } else { None };
    let Some(t) = neo.or_else(|| text(z, "META-INF/mods.toml")).and_then(|s| s.parse::<toml::Table>().ok()) else {
        // a mod for Fabric, which Sinytra Connector can run: that it is there is all that counts
        if let Some(j) = text(z, "fabric.mod.json").and_then(|s| content::loose(&s)) { m.id = j["id"].as_str().unwrap_or("").into(); m.name = j["name"].as_str().unwrap_or(&m.id).into() }
        return (m, jars);
    };
    let mut own = None;
    let mut version = |v: &str| -> String {
        if !v.contains("${") { return v.to_string() }
        own.get_or_insert_with(|| text(z, "META-INF/MANIFEST.MF").and_then(|m| m.lines().find_map(|l| l.strip_prefix("Implementation-Version:").map(|x| x.trim().to_string()))).unwrap_or_default()).clone()
    };
    let s = |v: &toml::Value, k: &str| v.get(k).and_then(|x| x.as_str()).map(str::to_string);
    for (i, x) in t.get("mods").and_then(|x| x.as_array()).into_iter().flatten().enumerate() {
        let (id, v) = (s(x, "modId").unwrap_or_default(), version(&s(x, "version").unwrap_or_default()));
        if i == 0 { m.name = s(x, "displayName").unwrap_or_else(|| id.clone()); m.id = id.clone(); m.version = v } else { m.also.push((id.clone(), v)) }
        for d in t.get("dependencies").and_then(|d| d.get(&id)).and_then(|d| d.as_array()).into_iter().flatten() {
            if s(d, "side").is_some_and(|x| x.eq_ignore_ascii_case("SERVER")) { continue }
            let n = Need { id: s(d, "modId").unwrap_or_default(), any: s(d, "versionRange").filter(|r| !r.trim().is_empty()).into_iter().collect() };
            match s(d, "type").map(|x| x.to_lowercase()).as_deref() {
                Some("required") => m.needs.push(n),
                Some("incompatible") => m.never.push(n),
                Some(_) => {}
                // Forge says mandatory=true, and NeoForge means it when nothing is said
                None => if d.get("mandatory").and_then(|x| x.as_bool()).unwrap_or(true) { m.needs.push(n) },
            }
        }
    }
    (m, jars)
}

// ---------- versions ----------

pub fn fits(version: &str, any: &[String], maven: bool) -> bool {
    // a version that is not known can't be held against it
    version.is_empty() || any.is_empty() || any.iter().any(|r| if maven { maven_fits(version, r) } else { r.split_whitespace().all(|t| fabric_fits(version, t)) })
}

/// 1.2.3-beta.1+build: its numbers (None for an x), and what comes after the "-".
fn sem(s: &str, wild: bool) -> Option<(Vec<Option<u64>>, Option<String>)> {
    let s = s.split('+').next()?;
    let (core, pre) = match s.split_once('-') { Some((a, b)) => (a, Some(b.to_string())), None => (s, None) };
    if pre.as_ref().is_some_and(|p| !p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')) { return None }
    let mut n = vec![];
    for c in core.split('.') {
        if wild && matches!(c, "x" | "X" | "*") { n.push(None); continue }
        if c.is_empty() || !c.bytes().all(|b| b.is_ascii_digit()) { return None }
        n.push(Some(c.parse().ok()?));
    }
    Some((n, pre))
}

fn pre_cmp(a: &Option<String>, b: &Option<String>) -> Ordering {
    let (a, b) = match (a, b) { (None, None) => return Ordering::Equal, (Some(_), None) => return Ordering::Less, (None, Some(_)) => return Ordering::Greater, (Some(a), Some(b)) => (a, b) };
    let (mut x, mut y) = (a.split('.').filter(|s| !s.is_empty()), b.split('.').filter(|s| !s.is_empty()));
    loop {
        let (p, q) = match (x.next(), y.next()) { (None, None) => return Ordering::Equal, (None, _) => return Ordering::Less, (_, None) => return Ordering::Greater, (Some(p), Some(q)) => (p, q) };
        let o = match (p.parse::<u64>(), q.parse::<u64>()) { (Ok(p), Ok(q)) => p.cmp(&q), (Ok(_), _) => Ordering::Less, (_, Ok(_)) => Ordering::Greater, _ => p.cmp(q) };
        if o.is_ne() { return o }
    }
}

fn fabric_fits(v: &str, term: &str) -> bool {
    if term == "*" { return true }
    let (op, r) = [">=", "<=", ">", "<", "=", "~", "^"].iter().find_map(|o| term.strip_prefix(o).map(|r| (*o, r))).unwrap_or(("", term));
    let (Some((a, ap)), Some((b, bp))) = (sem(v, false), sem(r, true)) else { return matches!(op, "" | "=") && v == r };
    let at = |l: &Vec<Option<u64>>, i: usize| l.get(i).copied().flatten().unwrap_or(0);
    if b.iter().any(|x| x.is_none()) {
        // 1.2.x: the numbers before it have to be the same
        return b.iter().take_while(|x| x.is_some()).enumerate().all(|(i, x)| x.unwrap() == at(&a, i));
    }
    let o = (0..a.len().max(b.len())).map(|i| at(&a, i).cmp(&at(&b, i))).find(|o| o.is_ne()).unwrap_or_else(|| pre_cmp(&ap, &bp));
    match op {
        ">=" => o.is_ge(), "<=" => o.is_le(), ">" => o.is_gt(), "<" => o.is_lt(),
        "~" => o.is_ge() && at(&a, 0) == at(&b, 0) && at(&a, 1) == at(&b, 1),
        "^" => o.is_ge() && at(&a, 0) == at(&b, 0),
        _ => o.is_eq(),
    }
}

/// A version as Maven's ComparableVersion takes it apart: what comes after a "-", and a change between digits and letters, is one step deeper.
enum Item { Num(u64), Word(String), List(Vec<Item>) }

impl Item {
    fn word(s: &str, digit: bool) -> Item {
        Item::Word(match s { "a" if digit => "alpha", "b" if digit => "beta", "m" if digit => "milestone", "ga" | "final" | "release" => "", "cr" => "rc", x => x }.into())
    }
    fn of(s: &str) -> Item { s.parse().map(Item::Num).unwrap_or_else(|_| if s.bytes().all(|b| b.is_ascii_digit()) { Item::Num(u64::MAX) } else { Item::word(s, false) }) }
    fn nothing(&self) -> bool { match self { Item::Num(n) => *n == 0, Item::Word(s) => s.is_empty(), Item::List(l) => l.is_empty() } }
    fn rank(s: &str) -> (usize, &str) { ["alpha", "beta", "milestone", "rc", "snapshot", "", "sp"].iter().position(|q| *q == s).map(|i| (i, "")).unwrap_or((7, s)) }
    fn cmp(&self, o: Option<&Item>) -> Ordering {
        use Item::*;
        match (self, o) {
            (Num(a), None) => a.cmp(&0),
            (Num(a), Some(Num(b))) => a.cmp(b),
            (Num(_), _) => Ordering::Greater,
            (Word(a), None) => Item::rank(a).cmp(&Item::rank("")),
            (Word(a), Some(Word(b))) => Item::rank(a).cmp(&Item::rank(b)),
            (Word(_), _) => Ordering::Less,
            (List(a), None) => a.iter().map(|x| x.cmp(None)).find(|o| o.is_ne()).unwrap_or(Ordering::Equal),
            (List(_), Some(Num(_))) => Ordering::Less,
            (List(_), Some(Word(_))) => Ordering::Greater,
            (List(a), Some(List(b))) => (0..a.len().max(b.len())).map(|i| match (a.get(i), b.get(i)) { (Some(x), y) => x.cmp(y), (None, Some(y)) => y.cmp(None).reverse(), _ => Ordering::Equal }).find(|o| o.is_ne()).unwrap_or(Ordering::Equal),
        }
    }
}

fn maven_items(v: &str) -> Item {
    // the lists that are open, the innermost last
    fn close(mut open: Vec<Vec<Item>>) -> Item {
        loop {
            let mut l = open.pop().unwrap();
            let mut i = l.len();
            while i > 0 { i -= 1; if l[i].nothing() { l.remove(i); } else if !matches!(l[i], Item::List(_)) { break } }
            match open.last_mut() { Some(o) => o.push(Item::List(l)), None => return Item::List(l) }
        }
    }
    let v = v.trim().to_lowercase();
    let (mut open, mut part) = (vec![vec![]], String::new());
    for c in v.chars() {
        if c == '.' || c == '-' {
            open.last_mut().unwrap().push(if part.is_empty() { Item::Num(0) } else { Item::of(&part) });
            part.clear();
            if c == '-' { open.push(vec![]) }
            continue;
        }
        if let Some(l) = part.chars().last().filter(|l| l.is_ascii_digit() != c.is_ascii_digit()) {
            open.last_mut().unwrap().push(if l.is_ascii_digit() { Item::of(&part) } else { Item::word(&part, true) });
            part.clear();
            open.push(vec![]);
        }
        part.push(c);
    }
    if !part.is_empty() { open.last_mut().unwrap().push(Item::of(&part)) }
    close(open)
}

pub fn maven_cmp(a: &str, b: &str) -> Ordering { maven_items(a).cmp(Some(&maven_items(b))) }

fn maven_fits(v: &str, r: &str) -> bool {
    let mut rest = r.trim();
    // a version without brackets is only a wish
    if !rest.starts_with(['[', '(']) { return true }
    while let Some(open) = rest.chars().next().filter(|c| matches!(c, '[' | '(')) {
        let Some(e) = rest.find([']', ')']) else { return true };
        let (inner, close) = (&rest[1..e], rest.as_bytes()[e]);
        let ok = match inner.split_once(',') {
            None => maven_cmp(v, inner.trim()).is_eq(),
            Some((lo, hi)) => {
                let (lo, hi) = (lo.trim(), hi.trim());
                (lo.is_empty() || { let o = maven_cmp(v, lo); o.is_gt() || open == '[' && o.is_eq() }) && (hi.is_empty() || { let o = maven_cmp(v, hi); o.is_lt() || close == b']' && o.is_eq() })
            }
        };
        if ok { return true }
        rest = rest[e + 1..].trim_start_matches([',', ' ']);
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fabric_ranges() {
        for (v, r, want) in [
            ("1.21.11", ">=1.21", true), ("1.21.11", "~1.21.9", true), ("1.21.11", "1.21.x", true), ("1.21.11", "1.21", false), ("1.21", "1.21.0", true), ("26.2", ">=26.1 <26.3", true), ("26.3", ">=26.1 <26.3", false),
            ("0.7.3+mc26.2", "0.7.x", true), ("0.8.0-beta.1+mc26.2", ">=0.8.0", false), ("0.8.0-beta.1", ">=0.8.0-", true), ("0.8.0-beta.2", ">0.8.0-beta.1", true), ("1.9.9", "^1.2", true), ("2.0.0", "^1.2", false),
            ("mc1.21-5", "*", true), ("mc1.21-5", ">=1", false), ("mc1.21-5", "mc1.21-5", true), ("0.161.0+26.2", ">=0.161.0+26.2", true), ("1.2.3.4", ">1.2.3", true),
        ] { assert_eq!(fits(v, &[r.to_string()], false), want, "{v} {r}") }
        assert!(fits("3.0", &["<1".into(), ">=3".into()], false) && fits("x", &[], false));
    }
    #[test]
    fn maven_ranges() {
        for (v, r, want) in [
            ("1.21.1", "[1.21,1.22)", true), ("1.22", "[1.21,1.22)", false), ("21.1.90", "[21.1.0,)", true), ("21.1.90-beta", "[21.1.90,)", false), ("6.0.4", "[6.0.5,)", false), ("1.0", "2.0", true), ("1.0", "[1.0]", true),
            ("3.1", "(,2.0),[3.0,)", true), ("2.5", "(,2.0),[3.0,)", false), ("1.20.1-0.5.1.f", "[1.20.1-0.5.1.e,)", true), ("47.10", "[47.9,)", true),
            ("1.20.1-1.3.2", "[1.20-1.2,)", true), ("1.0.0", "[1,1.0]", true), ("1.0-rc1", "[1.0,)", false), ("1.0-rc2", "[1.0-rc1,)", true), ("2.0-alpha", "[2.0-beta,)", false), ("4.3.2145", "[4.3,)", true), ("0.5.1+1.20", "[0.5.1,)", true), ("1.21.1", "[1.21,1.21.1)", false),
        ] { assert_eq!(fits(v, &[r.to_string()], true), want, "{v} {r}") }
    }
}
