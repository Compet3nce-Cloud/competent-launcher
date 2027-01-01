//! The fonts installed on this computer, named as in the client ("Arial Bold"), so that a font can go from one to the other.
use std::collections::BTreeMap;

#[cfg(windows)]
pub fn names() -> Vec<String> {
    use windows_sys::Win32::System::Registry::{RegCloseKey, RegEnumValueW, RegOpenKeyExW, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
    let key: Vec<u16> = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts\0".encode_utf16().collect();
    let mut all = BTreeMap::new();
    for root in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
        let mut k = std::ptr::null_mut();
        if unsafe { RegOpenKeyExW(root, key.as_ptr(), 0, KEY_READ, &mut k) } != 0 { continue }
        for i in 0..10_000 {
            let (mut name, mut data) = ([0u16; 512], [0u8; 2048]);
            let (mut n, mut d) = (name.len() as u32, data.len() as u32);
            let r = unsafe { RegEnumValueW(k, i, name.as_mut_ptr(), &mut n, std::ptr::null(), std::ptr::null_mut(), data.as_mut_ptr(), &mut d) };
            if r == 234 { continue } // one that is too long
            if r != 0 { break }
            let file: Vec<u16> = data[..d as usize].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|c| *c != 0).collect();
            add(&mut all, &String::from_utf16_lossy(&name[..n as usize]), &String::from_utf16_lossy(&file));
        }
        unsafe { RegCloseKey(k) };
    }
    all.into_values().collect()
}

#[cfg(not(windows))]
pub fn names() -> Vec<String> {
    let mut all = BTreeMap::new();
    if let Ok(o) = std::process::Command::new("fc-list").args(["--format", "%{fullname[0]}\t%{file}\n"]).output() {
        for l in String::from_utf8_lossy(&o.stdout).lines() { if let Some((n, f)) = l.split_once('\t') { add(&mut all, n, f) } }
    }
    all.into_values().collect()
}

/// "Cambria & Cambria Math (TrueType)" are two.
fn add(all: &mut BTreeMap<String, String>, name: &str, file: &str) {
    let f = file.to_lowercase();
    if ![".ttf", ".ttc", ".otf", ".otc"].iter().any(|e| f.ends_with(e)) { return }
    let mut n = name.trim();
    for e in ["(TrueType)", "(OpenType)", "(All res)"] { n = n.strip_suffix(e).unwrap_or(n).trim() }
    for one in n.split(" & ").map(str::trim).filter(|x| !x.is_empty()) { all.entry(one.to_lowercase()).or_insert_with(|| one.to_string()); }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn listed() {
        let mut m = BTreeMap::new();
        add(&mut m, "Cambria & Cambria Math (TrueType)", "cambria.ttc");
        add(&mut m, "arial (TrueType)", "ARIAL.TTF");
        add(&mut m, "Arial", "arial.ttf");
        add(&mut m, "Courier 10,12,15", "COURE.FON");
        assert_eq!(m.into_values().collect::<Vec<_>>(), ["arial", "Cambria", "Cambria Math"]);
    }
}
