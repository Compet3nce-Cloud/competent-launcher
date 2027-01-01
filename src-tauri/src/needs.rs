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
    /// What is packed inside: used only where it is needed.
    pub inside: Vec<(String, String)>,
    pub needs: Vec<Need>,
    pub never: Vec<Need>,
    /// Ranges are written as Maven does.
    pub maven: bool,
    /// Only for servers: the game leaves it out.
    pub server: bool,
}

impl Mod {
    /// The version under this id, when it is this mod.
    pub fn has(&self, id: &str) -> Option<&str> {
        if self.id == id { return Some(&self.version) }
        self.also.iter().find(|a| a.0 == id).map(|a| a.1.as_str())
    }
    pub fn packed<'a>(&'a self, id: &'a str) -> impl Iterator<Item = &'a str> + 'a { self.inside.iter().filter(move |a| a.0 == id).map(|a| a.1.as_str()) }
}

// ---------- reading jars ----------

static KNOWN: Mutex<Option<HashMap<String, Mod>>> = Mutex::new(None);

fn file() -> std::path::PathBuf { paths::cache().join("needs.json") }

/// Of a jar, remembered by its checksum.
pub fn of(p: &Path, sha1: &str, loader: &str) -> Result<Mod> {
    let key = format!("{sha1}|{}", maven(loader));
    if let Some(m) = KNOWN.lock().unwrap().get_or_insert_with(|| util::load_json(&file()).unwrap_or_default()).get(&key) { return Ok(m.clone()) }
    let m = read(&mut zip::ZipArchive::new(std::io::BufReader::new(fs::File::open(p)?))?, maven(loader), 0);
    KNOWN.lock().unwrap().as_mut().unwrap().insert(key, m.clone());
    Ok(m)
}

pub fn save() { if let Some(k) = KNOWN.lock().unwrap().as_ref() { let _ = util::write(&file(), serde_json::to_string(k).unwrap_or_default().as_bytes()); } }

fn maven(loader: &str) -> bool { matches!(loader, "forge" | "neoforge") }

fn bytes<R: Read + Seek>(z: &mut zip::ZipArchive<R>, name: &str, most: u64) -> Option<Vec<u8>> {
    let f = z.by_name(name).ok()?;
    if f.size() > most { return None }
    let mut b = vec![];
    f.take(most).read_to_end(&mut b).ok()?;
    Some(b)
}
fn text<R: Read + Seek>(z: &mut zip::ZipArchive<R>, name: &str) -> Option<String> { bytes(z, name, 1 << 20).map(|b| String::from_utf8_lossy(&b).trim_start_matches('\u{feff}').to_string()) }

fn read<R: Read + Seek>(z: &mut zip::ZipArchive<R>, maven: bool, deep: u8) -> Mod {
    let (mut m, jars) = if maven { forge(z) } else { fabric(z) };
    if deep < 3 {
        for j in jars {
            let Some(b) = bytes(z, j.trim_start_matches('/'), 64 << 20) else { continue };
            let Ok(mut y) = zip::ZipArchive::new(Cursor::new(b)) else { continue };
            let n = read(&mut y, maven, deep + 1);
            if !n.id.is_empty() { m.inside.push((n.id, n.version)) }
            m.inside.extend(n.also);
            m.inside.extend(n.inside);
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

fn forge<R: Read + Seek>(z: &mut zip::ZipArchive<R>) -> (Mod, Vec<String>) {
    let mut m = Mod { maven: true, ..Default::default() };
    let jars = text(z, "META-INF/jarjar/metadata.json").and_then(|s| content::loose(&s)).map(|j| j["jars"].as_array().into_iter().flatten().filter_map(|x| x["path"].as_str().map(str::to_string)).collect()).unwrap_or_default();
    let Some(t) = text(z, "META-INF/neoforge.mods.toml").or_else(|| text(z, "META-INF/mods.toml")).and_then(|s| s.parse::<toml::Table>().ok()) else { return (m, jars) };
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
    any.is_empty() || any.iter().any(|r| if maven { maven_fits(version, r) } else { r.split_whitespace().all(|t| fabric_fits(version, t)) })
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

/// Like Maven's ComparableVersion, as far as mods go: numbers, then words, of which some come before a release.
pub fn maven_cmp(a: &str, b: &str) -> Ordering {
    fn split(s: &str) -> Vec<String> {
        let mut out: Vec<String> = vec![];
        let mut kind = 0;
        for c in s.to_lowercase().chars() {
            let k = if c.is_ascii_digit() { 1 } else if matches!(c, '.' | '-' | '_' | '+') { 0 } else { 2 };
            if k != 0 { if k == kind { out.last_mut().unwrap().push(c) } else { out.push(c.into()) } }
            kind = k;
        }
        out
    }
    // (kind, number): words that come before, nothing at all or 0, other words, numbers
    let rank = |s: Option<&String>| -> (u8, u64) {
        let Some(s) = s else { return (1, 0) };
        if let Ok(n) = s.parse::<u64>() { return if n == 0 { (1, 0) } else { (3, n) } }
        match s.as_str() { "alpha" | "a" => (0, 1), "beta" | "b" => (0, 2), "milestone" | "m" => (0, 3), "pre" => (0, 4), "rc" | "cr" => (0, 5), "snapshot" => (0, 6), "ga" | "final" | "release" => (1, 0), _ => (2, 0) }
    };
    let (a, b) = (split(a), split(b));
    for i in 0..a.len().max(b.len()) {
        let (x, y) = (rank(a.get(i)), rank(b.get(i)));
        let o = x.cmp(&y).then_with(|| if x.0 == 2 { a[i].cmp(&b[i]) } else { Ordering::Equal });
        if o.is_ne() { return o }
    }
    Ordering::Equal
}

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
        ] { assert_eq!(fits(v, &[r.to_string()], true), want, "{v} {r}") }
    }
}
