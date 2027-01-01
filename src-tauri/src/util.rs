use anyhow::{Context, Result};
use serde::{de::DeserializeOwned, Serialize};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now() -> i64 { SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0) }

pub fn mtime(p: &Path) -> i64 {
    fs::metadata(p).and_then(|m| m.modified()).ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0)
}

/// What the launcher did, for when something went wrong: launcher.log beside its settings. Nothing private goes in.
pub fn log(s: &str) {
    let f = crate::paths::root().join("launcher.log");
    if fs::metadata(&f).is_ok_and(|m| m.len() > 200_000) { let _ = fs::rename(&f, f.with_extension("old.log")); }
    let _ = fs::create_dir_all(crate::paths::root());
    if let Ok(mut f) = fs::File::options().create(true).append(true).open(f) { let _ = writeln!(f, "{} {s}", now() / 1000); }
}

/// Writes beside the file and swaps it in, so a crash can't leave half a file.
pub fn write(path: &Path, data: &[u8]) -> Result<()> {
    if let Some(p) = path.parent() { fs::create_dir_all(p).with_context(|| format!("Could not make {}", p.display()))? }
    let tmp = path.with_file_name(format!("{}.{:08x}.tmp", path.file_name().unwrap_or_default().to_string_lossy(), rand::random::<u32>()));
    let done = (|| -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(data)?;
        f.sync_data()?;
        drop(f);
        retry(|| fs::rename(&tmp, path))
    })();
    if done.is_err() { let _ = fs::remove_file(&tmp); }
    done.with_context(|| format!("Could not write {}", path.display()))
}

/// Windows refuses to touch files somebody still has open: a virus scanner lets go a moment later.
pub fn retry<T>(mut f: impl FnMut() -> std::io::Result<T>) -> std::io::Result<T> {
    let mut i = 0;
    loop {
        match f() {
            Err(e) if i < 8 && cfg!(windows) && matches!(e.raw_os_error(), Some(5) | Some(32) | Some(33)) => {
                i += 1;
                std::thread::sleep(std::time::Duration::from_millis(40 * i));
            }
            r => return r,
        }
    }
}

pub fn save_json<T: Serialize>(path: &Path, v: &T) -> Result<()> { write(path, serde_json::to_string_pretty(v)?.as_bytes()) }

pub fn load_json<T: DeserializeOwned>(path: &Path) -> Result<T> {
    let s = fs::read_to_string(path).with_context(|| format!("Could not read {}", path.display()))?;
    serde_json::from_str(s.trim_start_matches('\u{feff}')).with_context(|| format!("{} is damaged", path.display()))
}

/// The same file in two places without using the space twice; a copy where that can't be done.
pub fn link_or_copy(from: &Path, to: &Path) -> std::io::Result<()> {
    if let Some(p) = to.parent() { fs::create_dir_all(p)? }
    if to.exists() { retry(|| fs::remove_file(to))? }
    if fs::hard_link(from, to).is_err() {
        fs::copy(from, to)?;
        keep_time(from, to);
    }
    Ok(())
}

/// A real copy that keeps its time, for files that are changed in place.
pub fn copy(from: &Path, to: &Path) -> Result<()> {
    if let Some(p) = to.parent() { fs::create_dir_all(p)? }
    let tmp = to.with_file_name(format!("{}.{:08x}.tmp", to.file_name().unwrap_or_default().to_string_lossy(), rand::random::<u32>()));
    fs::copy(from, &tmp).with_context(|| format!("Could not copy {}", from.display()))?;
    keep_time(from, &tmp);
    if let Err(e) = retry(|| fs::rename(&tmp, to)) {
        let _ = fs::remove_file(&tmp);
        return Err(e).with_context(|| format!("Could not write {}", to.display()));
    }
    Ok(())
}

fn keep_time(from: &Path, to: &Path) {
    if let (Ok(t), Ok(f)) = (fs::metadata(from).and_then(|m| m.modified()), fs::File::options().write(true).open(to)) { let _ = f.set_modified(t); }
}

/// Every file below a folder, with its path from there.
pub fn walk(dir: &Path) -> Vec<(PathBuf, String)> {
    fn go(dir: &Path, rel: &str, out: &mut Vec<(PathBuf, String)>) {
        let Ok(list) = fs::read_dir(dir) else { return };
        for e in list.flatten() {
            let Ok(t) = e.file_type() else { continue };
            let name = e.file_name().to_string_lossy().to_string();
            let r = if rel.is_empty() { name } else { format!("{rel}/{name}") };
            // the Modrinth App may link single files to its own store: those count as files, linked folders are left alone
            if t.is_dir() { go(&e.path(), &r, out) } else if t.is_file() || (t.is_symlink() && e.path().is_file()) { out.push((e.path(), r)) }
        }
    }
    let mut out = Vec::new();
    go(dir, "", &mut out);
    out
}

/// Copies a folder; what is there already stays when `keep` is set.
pub fn copy_tree(from: &Path, to: &Path, keep: bool) -> Result<u64> {
    let mut n = 0;
    for (p, rel) in walk(from) {
        let t = to.join(&rel);
        if keep && t.exists() { continue }
        copy(&p, &t)?;
        n += 1;
    }
    Ok(n)
}

pub fn subfolders(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(dir).map(|l| l.flatten().filter(|e| e.path().is_dir()).map(|e| e.file_name().to_string_lossy().to_string()).collect()).unwrap_or_default();
    v.sort();
    v
}

pub fn size_of(dir: &Path) -> u64 { walk(dir).iter().filter_map(|(p, _)| fs::metadata(p).ok()).map(|m| m.len()).sum() }

pub fn hex(b: &[u8]) -> String { b.iter().map(|x| format!("{x:02x}")).collect() }

pub fn sha1(b: &[u8]) -> String {
    use sha1::Digest;
    hex(&sha1::Sha1::digest(b))
}

pub fn sha1_file(p: &Path) -> Result<String> { hash_file::<sha1::Sha1>(p) }
pub fn sha256_file(p: &Path) -> Result<String> { hash_file::<sha2::Sha256>(p) }
pub fn sha512_file(p: &Path) -> Result<String> { hash_file::<sha2::Sha512>(p) }

fn hash_file<D: sha1::Digest>(p: &Path) -> Result<String> {
    let mut h = D::new();
    let mut f = fs::File::open(p)?;
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 { break }
        h.update(&buf[..n]);
    }
    Ok(hex(&h.finalize()))
}

/// "1.14.13" as numbers; None when it is something else.
pub fn numbers(v: &str) -> Option<[u32; 3]> {
    let p: Vec<&str> = v.split('.').collect();
    if p.len() != 3 || p.iter().any(|x| x.is_empty() || x.len() > 6 || !x.bytes().all(|b| b.is_ascii_digit())) { return None }
    Some([p[0].parse().ok()?, p[1].parse().ok()?, p[2].parse().ok()?])
}

/// Counted, not compared as text: 1.13.11 comes after 1.13.2.
pub fn newer(a: &str, than: &str) -> bool { matches!((numbers(a), numbers(than)), (Some(x), Some(y)) if x > y) }

/// Two versions of Minecraft, as far as their numbers go.
pub fn mc_cmp(a: &str, b: &str) -> std::cmp::Ordering {
    let n = |s: &str| s.split(|c: char| !c.is_ascii_digit()).filter_map(|x| x.parse::<u32>().ok()).collect::<Vec<_>>();
    n(a).cmp(&n(b))
}

/// To the recycle bin; deletes for good only where there is none.
pub fn bin(p: &Path) -> Result<()> {
    if !p.exists() { return Ok(()) }
    if trash::delete(p).is_ok() { return Ok(()) }
    if p.is_dir() { fs::remove_dir_all(p)? } else { fs::remove_file(p)? }
    Ok(())
}

/// A program without a console window popping up.
pub fn command(exe: impl AsRef<std::ffi::OsStr>) -> tokio::process::Command {
    let mut c = tokio::process::Command::new(exe);
    #[cfg(windows)]
    c.creation_flags(0x0800_0000);
    c.kill_on_drop(true);
    c
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn versions() {
        assert!(newer("1.14.13", "1.14.2"));
        assert!(newer("1.13.11", "1.13.2"));
        assert!(!newer("1.0.0", "1.0.0"));
        assert!(!newer("1.0", "0.9.9"));
        assert!(mc_cmp("26.2", "1.21.11").is_gt());
        assert!(mc_cmp("1.21.11", "1.21.9").is_gt());
    }
    #[test]
    fn ways_out() {
        let d = Path::new("/x");
        assert!(crate::paths::inside(d, "mods/a.jar").is_some());
        for bad in ["../a", "mods/../../a", "/etc/a", "C:\\a", "a/..", "", "mods\\..\\..\\a", "x. /a"] { assert!(crate::paths::inside(d, bad).is_none(), "{bad}") }
    }
}
