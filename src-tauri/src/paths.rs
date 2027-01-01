//! Where everything is kept. All of it is below one folder, so moving or removing the launcher is simple.
//!
//! launcher.json        settings of the launcher, and its look
//! instances/<id>/      instance.json (what the launcher knows about it), icon, what was last synced
//! library/             themes, capes, shields, skins and wallpapers, shared with the client
//! saved/               the saved settings that instances share, and older copies of them
//! cache/               things that can be made again: pictures, previews, answers of web pages
//! tools/               ffmpeg and yt-dlp, when they were needed
//! updates/             a downloaded update of the launcher
//!
//! The game folders themselves belong to the Modrinth App (see modrinth_app.rs): the launcher works in them, without a copy.
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

static ROOT: OnceLock<PathBuf> = OnceLock::new();

pub fn root() -> &'static Path {
    ROOT.get_or_init(|| {
        if let Some(p) = std::env::var_os("COMPETENT_LAUNCHER_HOME") {
            return PathBuf::from(p);
        }
        roaming().join("CompetentLauncher")
    })
}

/// %APPDATA% on Windows, the matching folder elsewhere.
pub fn roaming() -> PathBuf {
    if cfg!(windows) {
        if let Some(p) = std::env::var_os("APPDATA") {
            return PathBuf::from(p);
        }
    }
    if let Some(p) = std::env::var_os("XDG_DATA_HOME") {
        return PathBuf::from(p);
    }
    home().join(if cfg!(windows) { "AppData/Roaming" } else { ".local/share" })
}

pub fn local() -> PathBuf {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(|| home().join(".cache"))
}

pub fn home() -> PathBuf {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from).unwrap_or_default()
}

/// The folder of the official launcher.
pub fn dot_minecraft() -> PathBuf {
    if cfg!(windows) { roaming().join(".minecraft") } else { home().join(".minecraft") }
}

pub fn instances() -> PathBuf { root().join("instances") }
pub fn instance(id: &str) -> PathBuf { instances().join(id) }
pub fn library() -> PathBuf { root().join("library") }
pub fn saved() -> PathBuf { root().join("saved") }
pub fn cache() -> PathBuf { root().join("cache") }
pub fn tools() -> PathBuf { root().join("tools") }
pub fn updates() -> PathBuf { root().join("updates") }

/// Where the client keeps its things inside a game folder.
pub fn client_dir(game: &Path) -> PathBuf { game.join("config").join("competentclient") }

/// A name that is safe as a folder on every system, and free in this folder.
pub fn free_name(parent: &Path, name: &str, fallback: &str) -> String {
    let mut base = String::new();
    for c in name.to_lowercase().chars() {
        if c.is_ascii_alphanumeric() { base.push(c) } else if !base.ends_with('-') && !base.is_empty() { base.push('-') }
    }
    let mut base = base.trim_matches('-').chars().take(40).collect::<String>().trim_matches('-').to_string();
    if base.is_empty() { base = fallback.into() }
    let low = base.as_str();
    let device = matches!(low, "con" | "prn" | "aux" | "nul") || (low.len() == 4 && (low.starts_with("com") || low.starts_with("lpt")) && low.as_bytes()[3].is_ascii_digit());
    if device || low == "vanilla" { base = format!("{base}-{fallback}") }
    let mut id = base.clone();
    let mut i = 2;
    while parent.join(&id).exists() {
        id = format!("{base}-{i}");
        i += 1;
    }
    id
}

/// True for a plain file or folder name: no way out of the folder it is joined to.
pub fn plain(name: &str) -> bool {
    !name.is_empty() && name != "." && name != ".." && !name.contains(['/', '\\', ':', '\0'])
}

/// A relative path from somebody else (a modpack, a zip): None when it leads out of its folder.
pub fn inside(dir: &Path, rel: &str) -> Option<PathBuf> {
    let rel = rel.replace('\\', "/");
    if rel.is_empty() || rel.starts_with('/') || rel.contains(':') || rel.contains('\0') { return None }
    let mut out = dir.to_path_buf();
    for part in rel.split('/') {
        match part {
            "" | "." => {}
            ".." => return None,
            p => {
                // Windows drops dots and spaces at the end of names
                if p.ends_with(['.', ' ']) { return None }
                out.push(p)
            }
        }
    }
    (out != dir).then_some(out)
}
