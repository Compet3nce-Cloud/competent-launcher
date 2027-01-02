//! The launcher's symbol on the taskbar, the desktop and in the start menu. Windows keeps its own copy of a program's symbol and goes on
//! showing the old one after an update. The shortcuts name a file of their own for it instead, which Windows has not seen yet.
//! When the symbol changes again, NAME has to change too (here and in tauri.conf.json).
#![cfg(windows)]
use std::path::{Path, PathBuf};
use windows::core::{Interface, HSTRING, PCWSTR};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, STGM_READWRITE};
use windows::Win32::UI::Shell::{FOLDERID_Desktop, FOLDERID_Programs, FOLDERID_RoamingAppData, IShellLinkW, SHChangeNotify, SHGetKnownFolderPath, ShellLink, KF_FLAG_DEFAULT, SHCNE_ASSOCCHANGED, SHCNE_UPDATEITEM, SHCNF_IDLIST, SHCNF_PATHW};

const NAME: &str = "icon-round.ico";

fn folder(id: &windows::core::GUID) -> Option<PathBuf> {
    unsafe { let p = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?; let s = p.to_string().ok(); CoTaskMemFree(Some(p.0 as _)); s.map(PathBuf::from) }
}
fn text(b: &[u16]) -> String { String::from_utf16_lossy(&b[..b.iter().position(|c| *c == 0).unwrap_or(b.len())]) }
fn same(a: &str, b: &Path) -> bool { a.trim_matches('"').to_lowercase() == b.to_string_lossy().to_lowercase() }

/// Gives one shortcut the symbol, if it starts this program and nobody gave it another one. True when it was changed.
fn one(link: &Path, exe: &Path, ico: &Path) -> windows::core::Result<bool> {
    unsafe {
        let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let f: IPersistFile = l.cast()?;
        let name = HSTRING::from(link);
        f.Load(&name, STGM_READWRITE)?;
        let (mut to, mut from, mut n) = ([0u16; 1024], [0u16; 1024], 0);
        l.GetPath(&mut to, std::ptr::null_mut(), 0)?;
        if !same(&text(&to), exe) { return Ok(false) }
        l.GetIconLocation(&mut from, &mut n)?;
        let from = text(&from);
        if !from.is_empty() && !same(&from, exe) { return Ok(false) }
        l.SetIconLocation(&HSTRING::from(ico), 0)?;
        f.Save(PCWSTR(name.as_ptr()), true)?;
        SHChangeNotify(SHCNE_UPDATEITEM, SHCNF_PATHW, Some(name.as_ptr() as _), None);
        Ok(true)
    }
}
fn links(dir: &Path, deep: bool) -> Vec<PathBuf> {
    std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.path())
        .flat_map(|p| if p.is_dir() { if deep { links(&p, false) } else { vec![] } } else if p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk")) { vec![p] } else { vec![] }).collect()
}

/// At every start; there is only something to do after an update, or when a new shortcut was made.
pub fn symbol() {
    std::thread::spawn(|| {
        let Ok(exe) = std::env::current_exe() else { return };
        let ico = exe.with_file_name(NAME);
        if !ico.is_file() { return }
        unsafe { if CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_err() { return } }
        let mut all = vec![];
        if let Some(d) = folder(&FOLDERID_Desktop) { all.extend(links(&d, false)) }
        if let Some(d) = folder(&FOLDERID_Programs) { all.extend(links(&d, true)) }
        if let Some(d) = folder(&FOLDERID_RoamingAppData) { all.extend(links(&d.join("Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar"), false)) }
        let n = all.iter().filter(|l| one(l, &exe, &ico).unwrap_or(false)).count();
        unsafe {
            if n > 0 { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None); crate::util::log(&format!("symbol: {n} shortcuts")) }
            CoUninitialize();
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_our_own_shortcuts() {
        unsafe { let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED); }
        let d = std::env::temp_dir().join("competent-links"); let _ = std::fs::remove_dir_all(&d); std::fs::create_dir_all(&d).unwrap();
        let (exe, other, ico) = (d.join("Me.exe"), d.join("other.exe"), d.join(NAME));
        for f in [&exe, &other, &ico] { std::fs::write(f, "x").unwrap() }
        let make = |n: &str, to: &Path, icon: Option<&Path>| unsafe {
            let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).unwrap();
            l.SetPath(&HSTRING::from(to)).unwrap(); l.SetArguments(&HSTRING::from("--a b")).unwrap();
            if let Some(i) = icon { l.SetIconLocation(&HSTRING::from(i), 0).unwrap() }
            let p = d.join(n); l.cast::<IPersistFile>().unwrap().Save(&HSTRING::from(p.as_path()), true).unwrap(); p
        };
        let (a, b, c, e) = (make("a.lnk", &exe, None), make("b.lnk", &exe, Some(&exe)), make("c.lnk", &other, None), make("e.lnk", &exe, Some(&other)));
        assert_eq!(links(&d, false).len(), 4);
        assert!(one(&a, &exe, &ico).unwrap() && one(&b, &exe, &ico).unwrap());
        assert!(!one(&a, &exe, &ico).unwrap(), "done once");
        assert!(!one(&c, &exe, &ico).unwrap() && !one(&e, &exe, &ico).unwrap());
        unsafe {
            let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).unwrap();
            l.cast::<IPersistFile>().unwrap().Load(&HSTRING::from(a.as_path()), STGM_READWRITE).unwrap();
            let (mut i, mut n, mut args) = ([0u16; 1024], 0, [0u16; 64]); l.GetIconLocation(&mut i, &mut n).unwrap(); l.GetArguments(&mut args).unwrap();
            assert!(same(&text(&i), &ico)); assert_eq!(text(&args), "--a b");
        }
    }
}
