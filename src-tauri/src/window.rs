//! The window and the tray. While a game runs the window can go away completely: its memory and the graphics card are the game's then.
use crate::{instances, settings, task, update, util};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder, WindowEvent};

static GONE_FOR_GAME: AtomicBool = AtomicBool::new(false);
static QUIT: AtomicBool = AtomicBool::new(false);
static MINI: AtomicBool = AtomicBool::new(false);
const LEAST: LogicalSize<f64> = LogicalSize { width: 900.0, height: 560.0 };

pub fn open(app: &AppHandle, focus: bool) {
    GONE_FOR_GAME.store(false, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        if focus { let _ = w.set_focus(); }
        return;
    }
    let (w, h) = (settings::number("window.w", 1180.0), settings::number("window.h", 800.0));
    // never higher or wider than the screen, as on small laptops
    let (w, h) = match app.primary_monitor() {
        Ok(Some(m)) => { let s = m.size().to_logical::<f64>(m.scale_factor()); (w.min(s.width - 40.0), h.min(s.height - 80.0)) }
        _ => (w, h),
    };
    MINI.store(false, Ordering::Relaxed);
    let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Competent Launcher").inner_size(w.clamp(LEAST.width, 8000.0), h.clamp(LEAST.height, 5000.0)).min_inner_size(LEAST.width, LEAST.height)
        .decorations(false).center().visible(false).focused(focus)
        .background_color(tauri::window::Color(20, 20, 24, 255));
    #[cfg(windows)]
    {
        // sound of a theme may start without a click; the other switches are the ones the library sets itself
        b = b.additional_browser_args("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required");
    }
    if settings::flag("window.max", false) { b = if settings::flag("coverTaskbar", false) { b.fullscreen(true) } else { b.maximized(true) } }
    // tests run where nobody sees them, and never take the keyboard
    #[cfg(feature = "devtest")]
    if std::env::var_os("COMPETENT_TEST_HIDDEN").is_some() {
        b = b.position(-9000.0, -9000.0).focused(false).focusable(false).skip_taskbar(true);
        #[cfg(windows)]
        { b = b.additional_browser_args("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion --autoplay-policy=no-user-gesture-required --mute-audio --remote-debugging-port=9333 --remote-allow-origins=*"); }
    }
    match b.build() {
        Ok(w) => {
            if w.is_fullscreen().unwrap_or(false) { edges(&w, false); }
            let w2 = w.clone();
            w.on_window_event(move |e| match e {
                WindowEvent::CloseRequested { .. } => { util::log("window: asked to close"); remember(&w2) }
                WindowEvent::Destroyed => util::log("window: gone"),
                // made large by Windows itself (pulled to the top, Win + Up): over the taskbar, too, if that is wanted
                WindowEvent::Resized(_) if settings::flag("coverTaskbar", false) && !MINI.load(Ordering::Relaxed) && w2.is_maximized().unwrap_or(false) && !w2.is_fullscreen().unwrap_or(false) => {
                    let w = w2.clone();
                    tauri::async_runtime::spawn(async move { large(&w, true) });
                }
                _ => {}
            });
            // the page shows the window itself once it is drawn; this is for the case that it never does
            let w3 = w.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(4)).await;
                if w3.is_visible().is_ok_and(|v| !v) { let _ = w3.show(); }
            });
        }
        Err(e) => eprintln!("window: {e}"),
    }
}

fn is_large(w: &tauri::WebviewWindow) -> bool { w.is_maximized().unwrap_or(false) || w.is_fullscreen().unwrap_or(false) }

/// Whether the window can be pulled larger by its edges: not while they are those of the screen. (Linux leaves them alone itself.)
fn edges(w: &tauri::WebviewWindow, on: bool) { if cfg!(windows) { let _ = w.set_resizable(on); } }

/// As large as it gets: up to the taskbar or, with “Cover the taskbar”, over it. And back to its own size.
fn large(w: &tauri::WebviewWindow, on: bool) {
    let cover = on && settings::flag("coverTaskbar", false);
    if !cover && w.is_fullscreen().unwrap_or(false) { let _ = w.set_fullscreen(false); edges(w, true); }
    // (also before it covers the screen, so that it comes back at its own size)
    if (cover || !on) && w.is_maximized().unwrap_or(false) { let _ = w.unmaximize(); }
    if cover { let _ = w.set_fullscreen(true); edges(w, false); } else if on { let _ = w.maximize(); }
}

/// The button of the window, and two clicks on its bar.
pub fn toggle_large(app: &AppHandle) { if let Some(w) = app.get_webview_window("main") { large(&w, !is_large(&w)) } }

/// “Cover the taskbar” was switched: on fills the screen at once, off leaves a large window large, up to the taskbar.
pub fn cover(app: &AppHandle) {
    let Some(w) = app.get_webview_window("main") else { return };
    if MINI.load(Ordering::Relaxed) { return }
    if settings::flag("coverTaskbar", false) || is_large(&w) { large(&w, true) }
}

/// A small window for the start page of the layout “Mini”, and the usual one again for every other page. Its middle stays where it is.
pub fn mini(app: &AppHandle, on: bool, width: f64, height: f64) {
    let Some(w) = app.get_webview_window("main") else { return };
    if MINI.load(Ordering::Relaxed) == on { return }
    let max = is_large(&w);
    if on { remember(&w) }
    MINI.store(on, Ordering::Relaxed);
    // made large by hand meanwhile: it stays so
    if !on && max { let _ = w.set_min_size(Some(LEAST)); return }
    let old = w.outer_position().ok().zip(w.outer_size().ok());
    let size = if on { LogicalSize::new(width.clamp(300.0, 900.0), height.clamp(400.0, 1200.0)) } else { LogicalSize::new(settings::number("window.w", 1180.0).max(LEAST.width), settings::number("window.h", 800.0).max(LEAST.height)) };
    let screen = w.current_monitor().ok().flatten();
    let scale = w.scale_factor().unwrap_or(1.0);
    let mut s: PhysicalSize<u32> = size.to_physical(scale);
    if let Some(m) = &screen { s.width = s.width.min(m.size().width); s.height = s.height.min(m.size().height.saturating_sub((48.0 * scale) as u32)) }
    if on && max { large(&w, false) }
    let _ = w.set_min_size(Some(if on { s.to_logical(scale) } else { LEAST }));
    let _ = w.set_size(s);
    if let Some((p, o)) = old {
        let (cx, cy) = (p.x + o.width as i32 / 2, p.y + o.height as i32 / 2);
        let (mut x, mut y) = (cx - s.width as i32 / 2, cy - s.height as i32 / 2);
        // on its screen, unless it was not on one
        if let Some(m) = screen {
            let (a, b) = (m.position(), m.size());
            if (a.x..a.x + b.width as i32).contains(&cx) && (a.y..a.y + b.height as i32).contains(&cy) {
                x = x.min(a.x + b.width as i32 - s.width as i32).max(a.x);
                y = y.min(a.y + b.height as i32 - s.height as i32).max(a.y);
            }
        }
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
    if !on && settings::flag("window.max", false) { large(&w, true) }
}

fn remember(w: &tauri::WebviewWindow) {
    // the small window is not the size that was chosen
    if MINI.load(Ordering::Relaxed) { return }
    let max = is_large(w);
    let _ = settings::set("window.max", serde_json::json!(max));
    if max || w.is_minimized().unwrap_or(false) { return }
    if let (Ok(s), Ok(k)) = (w.inner_size(), w.scale_factor()) {
        let s = s.to_logical::<f64>(k);
        let mut m = serde_json::Map::new();
        m.insert("window.w".into(), serde_json::json!(s.width.round()));
        m.insert("window.h".into(), serde_json::json!(s.height.round()));
        let _ = settings::patch(&m);
    }
}

pub fn game_started() {
    let Some(app) = task::APP.get() else { return };
    let Some(w) = app.get_webview_window("main") else { return };
    match settings::text("whilePlaying", "keep").as_str() {
        "tray" => { remember(&w); GONE_FOR_GAME.store(true, Ordering::Relaxed); let _ = w.destroy(); }
        "minimize" => { let _ = w.minimize(); }
        _ => {}
    }
}

pub fn game_ended() {
    if instances::any_running() { return }
    std::thread::spawn(crate::background::end);
    if GONE_FOR_GAME.swap(false, Ordering::Relaxed) && settings::flag("comeBack", true) {
        if let Some(app) = task::APP.get() {
            let a = app.clone();
            let _ = app.run_on_main_thread(move || open(&a, false));
        }
    }
}

/// Whether the launcher stays when its window is closed.
pub fn stays() -> bool {
    !QUIT.load(Ordering::Relaxed) && (GONE_FOR_GAME.load(Ordering::Relaxed) || instances::any_running() || settings::flag("closeToTray", false) || task::list().as_array().is_some_and(|l| !l.is_empty()))
}

/// It stayed for a game or some work after its window was closed: once that is over nobody needs it, and an update can go in.
pub fn leave_when_done() {
    std::thread::spawn(|| {
        let mut idle = 0;
        loop {
            std::thread::sleep(std::time::Duration::from_secs(5));
            let Some(app) = task::APP.get() else { continue };
            idle = if app.get_webview_window("main").is_none() && !stays() { idle + 1 } else { 0 };
            if idle >= 3 { return quit(app, "nothing left to do") }
        }
    });
}

pub fn quit(app: &AppHandle, who: &str) {
    util::log(&format!("quit: {who}"));
    QUIT.store(true, Ordering::Relaxed);
    if let Some(w) = app.get_webview_window("main") { remember(&w) }
    app.exit(0);
}

/// The last thing: a downloaded update goes in now.
pub fn ending() {
    crate::background::give_back();
    if settings::flag("launcherUpdates", true) && !instances::any_running() { update::install(false); }
}

pub fn tray(app: &AppHandle) -> tauri::Result<()> {
    use tauri::{menu::{MenuBuilder, MenuItemBuilder}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent}};
    let show = MenuItemBuilder::with_id("open", "Open Competent Launcher").build(app)?;
    let last = MenuItemBuilder::with_id("last", "Play the last instance").build(app)?;
    let modrinth = MenuItemBuilder::with_id("modrinth", "Show the Modrinth App").build(app)?;
    let quit_ = MenuItemBuilder::with_id("quit", "Quit").build(app)?;
    let menu = MenuBuilder::new(app).items(&[&show, &last, &modrinth]).separator().item(&quit_).build()?;
    let mut t = TrayIconBuilder::with_id("main").tooltip("Competent Launcher").menu(&menu).show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "open" => open(app, true),
            "last" => crate::play_last(),
            "modrinth" => { std::thread::spawn(crate::modrinth_app::show); }
            "quit" => quit(app, "tray"),
            _ => {}
        })
        .on_tray_icon_event(|t, e| if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { open(t.app_handle(), true) });
    if let Some(i) = app.default_window_icon() { t = t.icon(i.clone()) }
    t.build(app)?;
    Ok(())
}
