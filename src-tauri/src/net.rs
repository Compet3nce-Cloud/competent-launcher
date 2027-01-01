//! Everything that goes over the network. Downloads are checked before they get their real name.
use crate::{paths, task::Task, util};
use anyhow::{anyhow, bail, Context, Result};
use futures_util::StreamExt;
use serde_json::Value;
use sha1::Digest;
use std::path::Path;
use std::sync::OnceLock;
use std::time::Duration;
use tokio::io::AsyncWriteExt;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

pub fn http() -> &'static reqwest::Client {
    static C: OnceLock<reqwest::Client> = OnceLock::new();
    C.get_or_init(|| {
        let name = if cfg!(feature = "devtest") { "launcher-test/0.1".to_string() } else { format!("CompetentLauncher/{VERSION}") };
        reqwest::Client::builder()
            .user_agent(name)
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(45))
            .pool_idle_timeout(Duration::from_secs(30))
            .build()
            .expect("network")
    })
}

fn explain(e: reqwest::Error, url: &str) -> anyhow::Error {
    let host = url::Url::parse(url).ok().and_then(|u| u.host_str().map(str::to_string)).unwrap_or_default();
    if e.is_connect() { anyhow!("No connection to {host}") } else if e.is_timeout() { anyhow!("{host} took too long to answer") } else { anyhow!("{host}: {}", e.without_url()) }
}

pub async fn send(req: reqwest::RequestBuilder, url: &str) -> Result<reqwest::Response> {
    let r = req.send().await.map_err(|e| explain(e, url))?;
    if !r.status().is_success() {
        let host = r.url().host_str().unwrap_or_default().to_string();
        match r.status().as_u16() {
            404 => bail!(Missing),
            429 => bail!("{host} asks to slow down, try again in a minute"),
            s => bail!("{host} answered with error {s}"),
        }
    }
    Ok(r)
}

/// The page does not exist (404).
#[derive(Debug)]
pub struct Missing;
impl std::fmt::Display for Missing {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { f.write_str("Not found") }
}
impl std::error::Error for Missing {}

pub async fn get_json(url: &str) -> Result<Value> {
    let r = send(http().get(url), url).await?;
    r.json().await.map_err(|e| explain(e, url))
}

pub async fn post_json(url: &str, body: &Value) -> Result<Value> {
    let r = send(http().post(url).json(body), url).await?;
    r.json().await.map_err(|e| explain(e, url))
}

/// An answer that may be this old (seconds). Without a connection an older one is better than none.
pub async fn cached(url: &str, age: i64) -> Result<Value> {
    let file = paths::cache().join("web").join(format!("{}.json", util::sha1(url.as_bytes())));
    if util::now() - util::mtime(&file) < age * 1000 {
        if let Ok(v) = util::load_json(&file) { return Ok(v) }
    }
    match get_json(url).await {
        Ok(v) => {
            let _ = util::write(&file, v.to_string().as_bytes());
            Ok(v)
        }
        Err(e) if e.is::<Missing>() => Err(e),
        Err(e) => util::load_json(&file).map_err(|_| e),
    }
}

#[derive(Default, Clone, Debug)]
pub struct Check {
    pub size: Option<u64>,
    pub sha1: Option<String>,
    pub sha256: Option<String>,
    pub sha512: Option<String>,
}

/// True when the file is there and is the right one.
pub fn good(p: &Path, c: &Check) -> bool {
    let Ok(m) = std::fs::metadata(p) else { return false };
    if c.size.is_some_and(|s| s != m.len()) { return false }
    let same = |want: &Option<String>, f: fn(&Path) -> Result<String>| want.as_ref().map(|w| f(p).is_ok_and(|h| h.eq_ignore_ascii_case(w)));
    same(&c.sha512, util::sha512_file).or_else(|| same(&c.sha256, util::sha256_file)).or_else(|| same(&c.sha1, util::sha1_file)).unwrap_or(c.size.is_some())
}

/// Downloads to a file. `part` is the share of the task's progress this file stands for: (start, length).
pub async fn download(t: &Task, url: &str, to: &Path, c: &Check, part: (f32, f32)) -> Result<()> {
    if (c.sha1.is_some() || c.sha256.is_some() || c.sha512.is_some()) && good(to, c) {
        t.progress(part.0 + part.1);
        return Ok(());
    }
    if let Some(p) = to.parent() { tokio::fs::create_dir_all(p).await? }
    let tmp = to.with_file_name(format!("{}.{:08x}.part", to.file_name().unwrap_or_default().to_string_lossy(), rand::random::<u32>()));
    let mut last = None;
    for attempt in 0..3 {
        t.check()?;
        if attempt > 0 { tokio::time::sleep(Duration::from_millis(600 * attempt)).await }
        match fetch(t, url, &tmp, c, part).await {
            Ok(()) => {
                let r = util::retry(|| std::fs::rename(&tmp, to));
                if r.is_err() { let _ = std::fs::remove_file(&tmp); }
                return r.with_context(|| format!("Could not write {}", to.display()));
            }
            Err(e) => {
                let _ = std::fs::remove_file(&tmp);
                if e.is::<Missing>() || t.stopped() { return Err(e) }
                last = Some(e);
            }
        }
    }
    Err(last.unwrap_or_else(|| anyhow!("Download failed")))
}

async fn fetch(t: &Task, url: &str, tmp: &Path, c: &Check, part: (f32, f32)) -> Result<()> {
    let r = send(http().get(url), url).await?;
    let total = r.content_length().or(c.size).unwrap_or(0);
    let mut f = tokio::io::BufWriter::with_capacity(1 << 18, tokio::fs::File::create(tmp).await?);
    let (mut h1, mut h2, mut h5) = (sha1::Sha1::new(), sha2::Sha256::new(), sha2::Sha512::new());
    let mut got = 0u64;
    let mut s = r.bytes_stream();
    while let Some(b) = s.next().await {
        t.check()?;
        let b = b.map_err(|e| explain(e, url))?;
        got += b.len() as u64;
        if c.size.is_some_and(|s| got > s) { bail!("The download is larger than it should be") }
        if c.sha512.is_some() { h5.update(&b) } else if c.sha256.is_some() { h2.update(&b) } else if c.sha1.is_some() { h1.update(&b) }
        f.write_all(&b).await?;
        if total > 0 && part.1 > 0.0 { t.progress(part.0 + part.1 * (got as f32 / total as f32)) }
    }
    f.flush().await?;
    drop(f);
    if c.size.is_some_and(|s| got != s) { bail!("The download is not complete") }
    let bad = if let Some(w) = &c.sha512 { !util::hex(&h5.finalize()).eq_ignore_ascii_case(w) }
        else if let Some(w) = &c.sha256 { !util::hex(&h2.finalize()).eq_ignore_ascii_case(w) }
        else if let Some(w) = &c.sha1 { !util::hex(&h1.finalize()).eq_ignore_ascii_case(w) }
        else { false };
    if bad { bail!("The download was damaged (its checksum differs)") }
    Ok(())
}
