//! The Modrinth App starts the game, but nobody has to see it: its window is kept away while the launcher needs it.
//!
//! Was the app closed (or hidden), its window is hidden as soon as it shows up, and the app ends after the game. Was its window
//! open, it is only minimized, and stays as it is afterwards. Dialogs and the sign-in of the app are always left alone.
//! A hidden window can't be opened from the app's own icon, so every way out of here ends the app or shows it again.

#[cfg(windows)]
pub use real::*;
#[cfg(not(windows))]
mod none {
    use std::path::Path;
    pub fn before(_: &Path) {}
    pub fn show(_: &Path) -> bool { false }
    pub fn hidden() -> bool { false }
    pub fn end() {}
    pub fn give_back() {}
}
#[cfg(not(windows))]
pub use none::*;

#[cfg(windows)]
mod real {
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering::SeqCst};
    use std::sync::Mutex;
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM};
    use windows_sys::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION};
    use windows_sys::Win32::UI::WindowsAndMessaging::*;

    /// The name of its main window: its dialogs and the sign-in are called differently.
    const TITLE: &str = "Modrinth App";

    /// The app whose window is kept away.
    static APP: Mutex<Option<PathBuf>> = Mutex::new(None);
    /// Each time somebody takes over, older threads stop.
    static TURN: AtomicU64 = AtomicU64::new(0);
    static HIDDEN: AtomicBool = AtomicBool::new(false);

    fn program(pid: u32) -> Option<PathBuf> {
        let mut b = [0u16; 1024];
        let mut n = b.len() as u32;
        unsafe {
            let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if p.is_null() { return None }
            let ok = QueryFullProcessImageNameW(p, 0, b.as_mut_ptr(), &mut n);
            CloseHandle(p);
            (ok != 0).then(|| PathBuf::from(String::from_utf16_lossy(&b[..n as usize])))
        }
    }

    unsafe extern "system" fn each(w: HWND, out: LPARAM) -> i32 {
        let mut b = [0u16; 32];
        let n = GetWindowTextW(w, b.as_mut_ptr(), b.len() as i32);
        if String::from_utf16_lossy(&b[..n.max(0) as usize]) == TITLE { (*(out as *mut Vec<HWND>)).push(w) }
        1
    }

    /// Its main window, shown or not.
    fn window(exe: &Path) -> Option<HWND> {
        let mut l: Vec<HWND> = vec![];
        unsafe { EnumWindows(Some(each), &mut l as *mut _ as LPARAM) };
        let name = |p: &Path| p.file_name().map(|n| n.to_string_lossy().to_lowercase());
        l.into_iter().find(|w| {
            let mut c = [0u16; 16];
            let n = unsafe { GetClassNameW(*w, c.as_mut_ptr(), c.len() as i32) };
            // #32770 is a dialog
            if String::from_utf16_lossy(&c[..n.max(0) as usize]) == "#32770" { return false }
            let mut pid = 0;
            unsafe { GetWindowThreadProcessId(*w, &mut pid) };
            program(pid).is_some_and(|p| name(&p) == name(exe))
        })
    }

    fn visible(w: HWND) -> bool { unsafe { IsWindowVisible(w) != 0 } }

    /// Call it just before the app is asked to start a game.
    pub fn before(exe: &Path) {
        if let Some(w) = window(exe).filter(|w| visible(*w)) {
            // somebody has it open: out of the way, and nothing else
            unsafe { if IsIconic(w) == 0 { ShowWindow(w, SW_SHOWMINNOACTIVE); } }
            return;
        }
        *APP.lock().unwrap() = Some(exe.into());
        let turn = TURN.fetch_add(1, SeqCst) + 1;
        let exe = exe.to_path_buf();
        std::thread::spawn(move || {
            let t0 = Instant::now();
            let mut w: Option<HWND> = None;
            while TURN.load(SeqCst) == turn {
                // the window is made long before it is shown, so that it is known by then
                if w.is_none_or(|w| unsafe { IsWindow(w) } == 0) { w = window(&exe) }
                if let Some(w) = w { if visible(w) { unsafe { ShowWindow(w, SW_HIDE) }; HIDDEN.store(true, SeqCst) } }
                // at first often, so that nothing flashes; later only in case the app shows itself again
                std::thread::sleep(Duration::from_millis(match (w, t0.elapsed().as_secs()) { (Some(_), ..90) => 5, (None, ..90) => 40, _ => 300 }));
            }
        });
    }

    fn let_go() -> Option<PathBuf> {
        TURN.fetch_add(1, SeqCst);
        // the thread may be about to hide it
        std::thread::sleep(Duration::from_millis(30));
        HIDDEN.store(false, SeqCst);
        APP.lock().unwrap().take()
    }

    /// Whether the app is there without a window.
    pub fn hidden() -> bool { HIDDEN.load(SeqCst) }

    /// In front, when it runs already.
    pub fn show(exe: &Path) -> bool {
        let_go();
        let Some(w) = window(exe) else { return false };
        unsafe {
            ShowWindow(w, if IsIconic(w) != 0 { SW_RESTORE } else { SW_SHOW });
            SetForegroundWindow(w);
        }
        true
    }

    /// After the last game: an app that was only started for it ends, as if its window was closed.
    pub fn end() {
        let turn = TURN.load(SeqCst);
        if APP.lock().unwrap().is_none() { return }
        // it writes down how long the game was played first
        std::thread::sleep(Duration::from_secs(4));
        if TURN.load(SeqCst) != turn { return }
        let Some(exe) = APP.lock().unwrap().clone() else { return };
        if let Some(w) = window(&exe) { unsafe { PostMessageW(w, WM_CLOSE, 0, 0) }; }
        // hidden until it is gone
        let t0 = Instant::now();
        while window(&exe).is_some() && t0.elapsed() < Duration::from_secs(10) && TURN.load(SeqCst) == turn { std::thread::sleep(Duration::from_millis(100)) }
        if TURN.load(SeqCst) == turn { give_back() }
    }

    /// The launcher ends: what is hidden goes to the task bar, where it can be reached.
    pub fn give_back() {
        let Some(exe) = let_go() else { return };
        if let Some(w) = window(&exe).filter(|w| !visible(*w)) { unsafe { ShowWindow(w, SW_SHOWMINNOACTIVE) }; }
    }
}
