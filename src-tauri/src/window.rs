//! The window and the tray. While a game runs the window can go away completely: its memory and the graphics card are the game's then.
use crate::{instances, settings, task, update, util};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

static GONE_FOR_GAME: AtomicBool = AtomicBool::new(false);
static QUIT: AtomicBool = AtomicBool::new(false);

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
    let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Competent Launcher").inner_size(w.clamp(900.0, 8000.0), h.clamp(560.0, 5000.0)).min_inner_size(900.0, 560.0)
        .decorations(false).center().visible(false).focused(focus)
        .background_color(tauri::window::Color(20, 20, 24, 255));
    #[cfg(windows)]
    {
        // sound of a theme may start without a click; the other switches are the ones the library sets itself
        b = b.additional_browser_args("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=no-user-gesture-required");
    }
    if settings::flag("window.max", false) { b = b.maximized(true) }
    // tests run where nobody sees them, and never take the keyboard
    #[cfg(feature = "devtest")]
    if std::env::var_os("COMPETENT_TEST_HIDDEN").is_some() {
        b = b.position(-9000.0, -9000.0).focused(false).focusable(false).skip_taskbar(true);
        #[cfg(windows)]
        { b = b.additional_browser_args("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion --autoplay-policy=no-user-gesture-required --mute-audio --remote-debugging-port=9333 --remote-allow-origins=*"); }
    }
    match b.build() {
        Ok(w) => {
            let w2 = w.clone();
            w.on_window_event(move |e| match e {
                WindowEvent::CloseRequested { .. } => { util::log("window: asked to close"); remember(&w2) }
                WindowEvent::Destroyed => util::log("window: gone"),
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

fn remember(w: &tauri::WebviewWindow) {
    let max = w.is_maximized().unwrap_or(false);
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
