//! Modrinth's public service: searching, versions, and which files they are.
use crate::{net, util};
use anyhow::{anyhow, bail, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::cmp::Ordering;

fn api() -> String {
    #[cfg(feature = "devtest")]
    if let Ok(s) = std::env::var("COMPETENT_TEST_API") { return s }
    "https://api.modrinth.com/v2".into()
}

pub fn meta() -> String {
    #[cfg(feature = "devtest")]
    if let Ok(s) = std::env::var("COMPETENT_TEST_META") { return s }
    "https://launcher-meta.modrinth.com".into()
}

fn enc(s: &str) -> String { url::form_urlencoded::byte_serialize(s.as_bytes()).collect() }

/// A project id or slug from a link or an answer: never more than one part of an address.
fn part(s: &str) -> Result<String> {
    if s.is_empty() || s.len() > 100 || !s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.!@$()`+,\"'".contains(c)) { bail!("This is not a Modrinth project") }
    Ok(enc(s))
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Search {
    pub kind: String,
    pub text: String,
    pub mc: String,
    pub loader: String,
    pub categories: Vec<String>,
    pub sort: String,
    pub offset: u32,
    pub limit: u32,
}

pub async fn search(s: &Search) -> Result<Value> {
    let mut facets: Vec<Vec<String>> = vec![vec![format!("project_type:{}", s.kind)]];
    if !s.mc.is_empty() { facets.push(vec![format!("versions:{}", s.mc)]) }
    // only mods and modpacks are made for a loader
    if !s.loader.is_empty() && matches!(s.kind.as_str(), "mod" | "modpack") {
        let mut l = vec![format!("categories:{}", s.loader)];
        if s.loader == "quilt" && s.kind == "mod" { l.push("categories:fabric".into()) }
        facets.push(l)
    }
    for c in &s.categories { facets.push(vec![format!("categories:{c}")]) }
    if matches!(s.kind.as_str(), "mod" | "modpack") { facets.push(vec!["client_side:optional".into(), "client_side:required".into(), "client_side:unknown".into()]) }
    let sort = if matches!(s.sort.as_str(), "relevance" | "downloads" | "follows" | "newest" | "updated") { s.sort.as_str() } else { "relevance" };
    let url = format!("{}/search?query={}&index={sort}&offset={}&limit={}&facets={}", api(), enc(&s.text), s.offset, s.limit.clamp(1, 50), enc(&json!(facets).to_string()));
    net::cached(&url, 300).await
}

pub async fn project(id: &str) -> Result<Value> { net::cached(&format!("{}/project/{}", api(), part(id)?), 600).await }

pub async fn projects(ids: &[String]) -> Result<Value> {
    if ids.is_empty() { return Ok(json!([])) }
    net::cached(&format!("{}/projects?ids={}", api(), enc(&json!(ids).to_string())), 3600).await
}

pub async fn categories() -> Result<Value> { net::cached(&format!("{}/tag/category", api()), 86400).await }

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct File {
    pub url: String,
    pub filename: String,
    #[serde(default)]
    pub primary: bool,
    #[serde(default)]
    pub size: u64,
    pub hashes: Hashes,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct Hashes {
    #[serde(default)]
    pub sha1: String,
    #[serde(default)]
    pub sha512: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Dependency {
    pub version_id: Option<String>,
    pub project_id: Option<String>,
    #[serde(default)]
    pub dependency_type: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Version {
    pub id: String,
    pub project_id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub version_number: String,
    #[serde(default)]
    pub version_type: String,
    #[serde(default)]
    pub date_published: String,
    #[serde(default)]
    pub loaders: Vec<String>,
    #[serde(default)]
    pub game_versions: Vec<String>,
    #[serde(default)]
    pub files: Vec<File>,
    #[serde(default)]
    pub dependencies: Vec<Dependency>,
    #[serde(default)]
    pub changelog: Option<String>,
    #[serde(default)]
    pub downloads: u64,
}

impl Version {
    pub fn file(&self) -> Result<&File> {
        let f = self.files.iter().find(|f| f.primary).or(self.files.first()).ok_or_else(|| anyhow!("{} has no file", self.name))?;
        if !crate::paths::plain(&f.filename) || !trusted(&f.url) { bail!("{} has a file that can't be used", self.name) }
        Ok(f)
    }
}

/// Files only ever come from Modrinth itself.
pub fn trusted(url: &str) -> bool {
    #[cfg(feature = "devtest")]
    if std::env::var("COMPETENT_TEST_API").is_ok() && url.starts_with("http://127.0.0.1") { return true }
    url::Url::parse(url).is_ok_and(|u| u.scheme() == "https" && matches!(u.host_str(), Some("cdn.modrinth.com" | "cdn-raw.modrinth.com")))
}

impl File {
    pub fn check(&self) -> net::Check {
        let some = |s: &String| (!s.is_empty()).then(|| s.clone());
        net::Check { size: (self.size > 0).then_some(self.size), sha1: some(&self.hashes.sha1), sha256: None, sha512: some(&self.hashes.sha512) }
    }
}

/// The loaders whose mods run on this one.
pub fn runs(loader: &str) -> Vec<&str> { if loader == "quilt" { vec!["quilt", "fabric"] } else { vec![loader] } }

/// Versions of a project, the newest first. Empty filters leave all in.
pub async fn versions(project: &str, mc: &str, loaders: &[&str]) -> Result<Vec<Version>> {
    let mut url = format!("{}/project/{}/version?include_changelog=false", api(), part(project)?);
    if !mc.is_empty() { url += &format!("&game_versions={}", enc(&json!([mc]).to_string())) }
    if !loaders.is_empty() { url += &format!("&loaders={}", enc(&json!(loaders).to_string())) }
    let mut v: Vec<Version> = serde_json::from_value(net::cached(&url, 300).await?)?;
    v.sort_by(|a, b| b.date_published.cmp(&a.date_published));
    Ok(v)
}

pub async fn version(id: &str) -> Result<Version> { Ok(serde_json::from_value(net::cached(&format!("{}/version/{}", api(), part(id)?), 3600).await?)?) }

/// The version to take: a full release when there is one.
pub fn best(v: &[Version]) -> Option<&Version> { v.iter().find(|x| x.version_type == "release").or(v.first()) }

/// Which project and version these files are: sha1 -> version.
pub async fn identify(sha1: &[String]) -> Result<Value> {
    if sha1.is_empty() { return Ok(json!({})) }
    net::post_json(&format!("{}/version_files", api()), &json!({"hashes": sha1, "algorithm": "sha1"})).await
}

/// The newest version of these files for a game version: sha1 -> version.
pub async fn updates(sha1: &[String], mc: &str, loaders: &[&str]) -> Result<Value> {
    if sha1.is_empty() { return Ok(json!({})) }
    net::post_json(&format!("{}/version_files/update", api()), &json!({"hashes": sha1, "algorithm": "sha1", "game_versions": [mc], "loaders": loaders})).await
}

// ---------- versions of Minecraft and the loaders ----------

/// [{id, kind, date, major}], the newest first.
pub async fn minecraft() -> Result<Value> {
    let v = net::cached(&format!("{}/tag/game_version", api()), 3600).await?;
    Ok(Value::Array(v.as_array().into_iter().flatten().map(|x| json!({"id": x["version"], "kind": x["version_type"], "date": x["date"], "major": x["major"]})).collect()))
}

/// The versions the Modrinth App can start.
pub async fn manifest() -> Result<Value> { net::cached(&format!("{}/minecraft/v0/manifest.json", meta()), 3600).await }

/// How one of them is started: its libraries, sounds, Java.
pub async fn details(mc: &str) -> Result<Value> {
    let v = manifest().await?;
    let url = v["versions"].as_array().into_iter().flatten().find(|x| x["id"] == mc).and_then(|x| x["url"].as_str()).ok_or_else(|| anyhow!("Minecraft {mc} is not known"))?;
    net::cached(url, 30 * 86400).await
}

/// The Java a version of Minecraft needs (8, 17, 21...), when it is known.
pub async fn java(mc: &str) -> Result<u32> { Ok(details(mc).await?["javaVersion"]["majorVersion"].as_u64().unwrap_or(8) as u32) }

/// Whether Fabric has its table of names for this version, also one that is not in the app's list.
pub async fn fabric_knows(mc: &str) -> Result<bool> {
    let v = net::cached(&format!("{}/fabric/v0/manifest.json", meta()), 3600).await?;
    Ok(v["gameVersions"].as_array().is_some_and(|l| l.iter().any(|g| g["id"] == mc)))
}

/// How a version of Fabric is started. The game's version stands in it as ${modrinth.gameVersion}.
pub async fn fabric_profile(version: &str) -> Result<Value> { net::cached(&format!("{}/fabric/v0/versions/{}.json", meta(), part(version)?), 30 * 86400).await }

/// The versions of a loader for a version of Minecraft, the newest first: [{id, stable}].
pub async fn loaders(loader: &str, mc: &str) -> Result<Vec<(String, bool)>> {
    let word = match loader { "neoforge" => "neo", "fabric" | "quilt" | "forge" => loader, _ => return Ok(vec![]) };
    let v = net::cached(&format!("{}/{word}/v0/manifest.json", meta()), 3600).await?;
    let games = v["gameVersions"].as_array().cloned().unwrap_or_default();
    let of = |id: &str| games.iter().find(|g| g["id"] == id).cloned();
    let Some(game) = of(mc) else { return Ok(vec![]) };
    let mut list = game["loaders"].as_array().cloned().unwrap_or_default();
    if list.is_empty() {
        // loaders that are the same for every version stand in one shared entry
        list = of("${modrinth.gameVersion}").and_then(|g| g["loaders"].as_array().cloned()).unwrap_or_default();
    }
    let mut out: Vec<(String, bool)> = list.iter().filter_map(|l| Some((l["id"].as_str()?.to_string(), l["stable"].as_bool().unwrap_or(true)))).collect();
    out.sort_by(|a, b| compare(&b.0, &a.0));
    Ok(out)
}

fn compare(a: &str, b: &str) -> Ordering {
    util::mc_cmp(a.split(['+', ' ']).next().unwrap_or(a), b.split(['+', ' ']).next().unwrap_or(b)).then_with(|| b.contains('-').cmp(&a.contains('-'))).then_with(|| a.cmp(b))
}

/// The loader version to take when nobody picks one.
pub async fn newest_loader(loader: &str, mc: &str) -> Result<String> {
    let l = loaders(loader, mc).await?;
    l.iter().find(|x| x.1 && !x.0.contains("-beta") && !x.0.contains("-alpha")).or(l.first()).map(|x| x.0.clone()).ok_or_else(|| anyhow!("There is no {} for Minecraft {mc} yet", name(loader)))
}

pub fn name(loader: &str) -> &'static str {
    match loader { "fabric" => "Fabric", "quilt" => "Quilt", "forge" => "Forge", "neoforge" => "NeoForge", _ => "Vanilla" }
}
