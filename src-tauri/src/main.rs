#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Competent Launcher. This file: what the window can ask for. The work is in the other files.
mod account;
mod background;
mod client;
mod content;
mod custom;
mod fonts;
mod game;
mod import;
mod instances;
mod library;
mod looks;
mod media;
mod fit;
mod fix;
mod modrinth;
mod modrinth_app;
mod nbt;
mod needs;
mod net;
mod paths;
mod props;
mod settings;
#[cfg(windows)]
mod shortcuts;
mod spotify;
#[cfg(feature = "devtest")]
mod standin;
mod sync;
mod task;
mod update;
mod util;
mod vanilla_look;
mod window;

use anyhow::{anyhow, bail};
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

type R<T = Value> = Result<T, String>;
fn say<T>(r: anyhow::Result<T>) -> R<T> { r.map_err(|e| task::text(&e)) }
async fn work<T: Send + 'static>(f: impl FnOnce() -> anyhow::Result<T> + Send + 'static) -> R<T> { say(task::blocking(f).await) }
fn game_of(id: &str) -> anyhow::Result<PathBuf> { instances::get(id)?.folder() }
fn plain<T: serde::Serialize>(v: T) -> anyhow::Result<Value> { Ok(serde_json::to_value(v)?) }

// ---------- the launcher itself ----------

#[tauri::command]
async fn start_info(app: AppHandle) -> R {
    work(move || {
        let s = app.asset_protocol_scope();
        for d in [paths::library(), paths::cache(), paths::instances(), modrinth_app::profiles(), modrinth_app::home().join("caches"), modrinth_app::data().join("caches")] { let _ = s.allow_directory(d, true); }
        if let Some(b) = library::black_hole() { let _ = s.allow_file(b["source"].as_str().unwrap_or("")); }
        Ok(json!({
            "version": net::VERSION, "settings": settings::all(), "client": sync::client_get(), "modrinth": modrinth_app::program().is_some(), "modrinthUsed": modrinth_app::list().is_ok(),
            "tasks": task::list(), "update": update::state(), "windows": cfg!(windows), "folder": paths::root(), "test": cfg!(feature = "devtest"),
        }))
    }).await
}

#[tauri::command]
async fn settings_patch(change: Map<String, Value>) -> R<()> { work(move || settings::patch(&change)).await }

#[tauri::command]
fn tasks() -> Value { task::list() }
#[tauri::command]
fn task_stop(id: u64) { task::stop(id) }

#[tauri::command]
fn window_ready(app: AppHandle) { if let Some(w) = app.get_webview_window("main") { let _ = w.show(); } }
/// The start page of the layout “Mini” is a small window.
#[tauri::command]
fn window_mini(app: AppHandle, on: bool, w: f64, h: f64) { window::mini(&app, on, w, h) }
/// Large and back, and after “Cover the taskbar” was switched.
#[tauri::command]
fn window_max(app: AppHandle) { window::toggle_large(&app) }
#[tauri::command]
fn window_cover(app: AppHandle) { window::cover(&app) }
#[tauri::command]
fn quit(app: AppHandle) { window::quit(&app, "page") }

#[tauri::command]
async fn update_look() -> R { say(update::look(true).await) }
#[tauri::command]
fn update_install(app: AppHandle) -> R<()> {
    if instances::any_running() { return Err("Close the game first".into()) }
    if update::install(true) { app.exit(0); Ok(()) } else { Err("The update is not ready, try again in a moment".into()) }
}

/// Only web addresses, in the normal browser.
#[tauri::command]
fn open_url(url: String) -> R<()> {
    let u = url::Url::parse(&url).map_err(|_| "This is not a web address".to_string())?;
    if !matches!(u.scheme(), "https" | "http") { return Err("This is not a web address".into()) }
    open::that_detached(u.as_str()).map_err(|e| e.to_string())
}

/// Opens a folder of an instance or of the launcher; makes it when it is one that comes with time.
#[tauri::command]
async fn open_folder(id: Option<String>, sub: String) -> R<()> {
    work(move || {
        let base = match &id { Some(i) => game_of(i)?, None => paths::root().to_path_buf() };
        let p = if sub.is_empty() { base } else { paths::inside(&base, &sub).ok_or_else(|| anyhow!("Unknown folder"))? };
        if !p.exists() { std::fs::create_dir_all(&p)? }
        open::that_detached(p)?;
        Ok(())
    }).await
}

#[tauri::command]
async fn pick(app: AppHandle, kind: String, title: String, name: Option<String>, many: Option<bool>) -> R {
    use tauri_plugin_dialog::DialogExt;
    let (tx, rx) = tokio::sync::oneshot::channel::<Vec<PathBuf>>();
    let mut d = app.dialog().file().set_title(&title);
    if let Some(w) = app.get_webview_window("main") { d = d.set_parent(&w) }
    let all = |p: Option<tauri_plugin_dialog::FilePath>| p.and_then(|p| p.into_path().ok()).into_iter().collect::<Vec<_>>();
    d = match kind.as_str() {
        "picture" => d.add_filter("Pictures", &["png", "jpg", "jpeg", "bmp", "webp", "gif"]),
        "skin" => d.add_filter("Skins", &["png"]),
        "video" => d.add_filter("Videos", &["mp4", "mkv", "webm", "mov", "avi", "wmv", "m4v", "ts", "flv", "mpg", "mpeg", "gif"]),
        "pack" | "pack-save" => d.add_filter("Modrinth modpack", &["mrpack"]),
        "version" => d.add_filter("Minecraft version", &["jar", "json", "zip"]),
        "mod" => d.add_filter("Mods", &["jar"]),
        "zip" => d.add_filter("Packs", &["zip"]),
        "program" => d.add_filter("Program", &["exe"]),
        _ => d,
    };
    if let Some(n) = name { d = d.set_file_name(n) }
    match (kind.as_str(), many.unwrap_or(false)) {
        ("folder", _) => d.pick_folder(move |p| { let _ = tx.send(all(p)); }),
        ("pack-save" | "save", _) => d.save_file(move |p| { let _ = tx.send(all(p)); }),
        (_, true) => d.pick_files(move |p| { let _ = tx.send(p.into_iter().flatten().filter_map(|p| p.into_path().ok()).collect()); }),
        _ => d.pick_file(move |p| { let _ = tx.send(all(p)); }),
    }
    let p = rx.await.unwrap_or_default();
    // so that the window may show it
    for f in &p { if f.is_file() { let _ = app.asset_protocol_scope().allow_file(f); } }
    Ok(json!(p))
}

// ---------- what plays in Spotify ----------

/// {title, artist, album, playing, at, length, prev, next, seek}, with cover and colour when asked for; null while Spotify is closed.
#[tauri::command]
async fn spotify_now(cover: bool) -> R { work(move || spotify::now(cover)).await }
#[tauri::command]
async fn spotify_do(what: String, at: Option<i64>) -> R<()> { work(move || spotify::press(&what, at)).await }
#[tauri::command]
fn spotify_open() -> R<()> { open::that_detached("spotify:").map_err(|_| "Spotify was not found on this computer".to_string()) }

// ---------- instances ----------

#[tauri::command]
async fn inst_list() -> R { work(|| { let _ = instances::look(); instances::views() }).await }
#[tauri::command]
fn inst_create(plan: instances::Create) -> u64 {
    let title = if plan.name.is_empty() { "New instance".to_string() } else { plan.name.clone() };
    task::start("create", title, None, move |t| async move { instances::create(&t, plan).await })
}
/// What a jar of one's own is, and which loaders go with it. base: the listed version to base it on, empty = the closest one.
#[tauri::command]
async fn version_look(path: PathBuf, base: String) -> R { say(custom::look(&path, &base).await) }
#[tauri::command]
async fn inst_edit(id: String, change: Map<String, Value>) -> R<()> { work(move || instances::edit(&id, &change)).await }
#[tauri::command]
async fn inst_delete(id: String) -> R<bool> { work(move || instances::delete(&id)).await }
#[tauri::command]
fn inst_duplicate(id: String, name: String, mc: String, loader: String) -> u64 { task::start("create", name.clone(), None, move |t| async move { instances::duplicate(&t, &id, &name, &mc, &loader).await }) }
#[tauri::command]
fn inst_export(id: String, to: PathBuf, take: Vec<String>) -> u64 { task::start("export", "Modpack", None, move |t| async move { instances::export(&t, &id, &to, &take).await?; Ok(json!(to)) }) }
#[tauri::command]
async fn inst_play(id: String, world: Option<String>, server: Option<String>, anyway: Option<bool>) -> R<u64> { work(move || Ok(start_game(id, world, server, anyway.unwrap_or(false)))).await }
#[tauri::command]
async fn inst_kill(id: String) -> R<()> { work(move || instances::kill(&id)).await }
#[tauri::command]
async fn inst_state(id: String) -> R { work(move || Ok(json!({"state": instances::state(&id), "since": instances::running_since(&id)}))).await }
#[tauri::command]
async fn modrinth_show() -> R<()> { work(modrinth_app::show).await }

fn start_game(id: String, world: Option<String>, server: Option<String>, anyway: bool) -> u64 {
    let name = instances::get(&id).map(|i| i.name).unwrap_or_default();
    task::start("play", name, Some(id.clone()), move |t| async move { instances::play(&t, &id, world, server, anyway).await })
}

/// From the tray, also without a window.
pub fn play_last() {
    tauri::async_runtime::spawn_blocking(|| {
        if let Some(i) = instances::list().ok().and_then(|l| l.into_iter().filter(|i| i.ready()).max_by_key(|i| i.last_played.max(i.entry.as_ref().map(|e| e.last_played).unwrap_or(0)))) { start_game(i.id, None, None, true); }
    });
}

// ---------- the client ----------

#[tauri::command]
async fn client_versions() -> Vec<String> { client::versions().await }
#[tauri::command]
async fn client_release(mc: String) -> R { say(client::release(&mc).await.map(|r| r.unwrap_or(Value::Null))) }
#[tauri::command]
fn client_install(id: String) -> u64 {
    task::start("client", "Competent Client", Some(id.clone()), move |t| async move {
        let i = instances::get(&id)?;
        if i.loader != "fabric" { bail!("Competent Client needs Fabric, and this is {}", modrinth::name(&i.loader)) }
        if instances::is_running(&id) { bail!("Close the game first") }
        let g = i.folder()?;
        let v = client::install(&t, &g, &i.mc).await?;
        // it can't do without Fabric API
        let g2 = g.clone();
        let mods = task::blocking(move || content::list(&g2, "mod", None)).await?;
        if !mods.iter().any(|m| matches!(m["mod"].as_str(), Some("fabric-api" | "fabric")) && m["on"] == true) {
            let l = modrinth::versions("fabric-api", &i.mc, &["fabric"]).await?;
            let f = modrinth::best(&l).cloned().ok_or_else(|| anyhow!("There is no Fabric API for Minecraft {} yet", i.mc))?;
            content::install(&t, &g, "mod", None, f, &i.mc, "fabric").await?;
        }
        task::changed("instances");
        Ok(json!(v))
    })
}
#[tauri::command]
async fn client_remove(id: String) -> R<()> { work(move || { if instances::is_running(&id) { bail!("Close the game first") } client::remove(&game_of(&id)?)?; task::changed("instances"); Ok(()) }).await }
#[tauri::command]
async fn client_get() -> R { work(|| plain(sync::client_get())).await }
#[tauri::command]
async fn client_set(change: Map<String, Value>) -> R<()> { work(move || sync::client_set(&change)).await }

// ---------- what is in an instance ----------

#[tauri::command]
async fn content_list(id: String, kind: String, world: Option<String>) -> R { work(move || Ok(json!(content::list(&game_of(&id)?, &kind, world.as_deref())?))).await }
#[tauri::command]
async fn content_toggle(id: String, kind: String, world: Option<String>, file: String, on: bool) -> R<String> { work(move || content::toggle(&game_of(&id)?, &kind, world.as_deref(), &file, on)).await }
#[tauri::command]
async fn content_remove(id: String, kind: String, world: Option<String>, file: String) -> R<()> { work(move || content::remove(&game_of(&id)?, &kind, world.as_deref(), &file)).await }
#[tauri::command]
async fn content_add(id: String, kind: String, world: Option<String>, files: Vec<PathBuf>) -> R<usize> { work(move || content::add(&game_of(&id)?, &kind, world.as_deref(), &files)).await }
#[tauri::command]
fn content_install(id: String, kind: String, world: Option<String>, version: String, title: String) -> u64 {
    task::start("content", title, Some(id.clone()), move |t| async move {
        let i = instances::get(&id)?;
        let v = modrinth::version(&version).await?;
        let n = content::install(&t, &i.folder()?, &kind, world.as_deref(), v, &i.mc, &i.loader).await?;
        task::changed("content");
        Ok(json!(n))
    })
}
#[tauri::command]
async fn content_updates(id: String, kind: String, world: Option<String>) -> R {
    say(async {
        let i = instances::get(&id)?;
        let g = i.folder()?;
        let k = kind.clone();
        let l = task::blocking(move || content::list(&g, &k, world.as_deref())).await?;
        Ok(json!(content::updates(&l, &i.mc, &i.loader, &kind).await?))
    }.await)
}
/// What doesn't fit together, in words.
#[tauri::command]
async fn mods_check(id: String) -> R { work(move || Ok(json!(fix::look(&instances::get(&id)?)?))).await }
/// What would make them fit, or bring all up to date: {changes, left}.
#[tauri::command]
fn mods_plan(id: String, bad: Vec<String>, update: bool) -> u64 {
    task::start("mods", if update { "Updating mods" } else { "Fixing mods" }, Some(id.clone()), move |t| async move { plain(fix::plan(&t, &instances::get(&id)?, &bad, update).await?) })
}
#[tauri::command]
fn mods_apply(id: String) -> u64 {
    task::start("mods", "Mods", Some(id.clone()), move |t| async move {
        // Windows doesn't let go of the mods while the loader's message is open
        if instances::is_running(&id) {
            if !instances::stuck(&id)? { bail!("Close the game first") }
            instances::kill(&id)?;
            for _ in 0..40 { if !instances::is_running(&id) { break } tokio::time::sleep(std::time::Duration::from_millis(250)).await }
        }
        fix::apply(&t, &instances::get(&id)?).await
    })
}
/// Which Modrinth project each of these files is: sha1 -> {project, version}.
#[tauri::command]
async fn content_projects(sha1: Vec<String>) -> R { say(modrinth::identify(&sha1).await) }

#[tauri::command]
async fn worlds(id: String) -> R { work(move || Ok(json!(game::worlds(&game_of(&id)?)))).await }
#[tauri::command]
async fn world_delete(id: String, world: String) -> R<()> { work(move || { if instances::is_running(&id) { bail!("Close the game first") } game::world_delete(&game_of(&id)?, &world) }).await }
#[tauri::command]
fn world_backup(id: String, world: String) -> u64 { task::start("backup", world.clone(), None, move |t| async move { t.status("Packing the world"); task::blocking(move || Ok(json!(game::world_backup(&game_of(&id)?, &world)?))).await }) }
#[tauri::command]
async fn servers(id: String) -> R { work(move || Ok(json!(game::servers(&game_of(&id)?)?))).await }
#[tauri::command]
async fn server_set(id: String, index: Option<usize>, was: String, name: String, address: Option<String>) -> R<()> { work(move || { if instances::is_running(&id) { bail!("Close the game first: it writes its own list") } game::server_set(&game_of(&id)?, index, &was, &name, address.as_deref()) }).await }
#[tauri::command]
async fn server_ping(address: String) -> R { say(game::ping(&address).await) }
#[tauri::command]
async fn logs(id: String) -> R { work(move || Ok(json!(game::logs(&game_of(&id)?)))).await }
#[tauri::command]
async fn log_read(id: String, file: String) -> R<String> { work(move || game::log(&game_of(&id)?, &file, 400_000)).await }

/// Screenshots or replays of every instance, the newest first.
#[tauri::command]
async fn media_list(kind: String) -> R {
    work(move || {
        let mut out = vec![];
        for i in instances::list()?.iter().filter(|i| i.ready()) {
            let Some(g) = i.game() else { continue };
            for mut v in if kind == "replays" { game::replays(&g) } else { game::screenshots(&g) } { v["id"] = json!(i.id); v["instance"] = json!(i.name); out.push(v) }
        }
        out.sort_by_key(|v| -v["time"].as_i64().unwrap_or(0));
        Ok(json!(out))
    }).await
}
#[tauri::command]
async fn media_small(path: PathBuf) -> R {
    // only pictures the launcher shows anyway
    work(move || { if !path.starts_with(modrinth_app::profiles()) { bail!("Unknown picture") } Ok(json!(game::small(&path, media::TILE)?)) }).await
}
#[tauri::command]
async fn media_delete(id: String, kind: String, file: String) -> R<()> { work(move || util::bin(&game::media(&game_of(&id)?, &kind, &file)?)).await }
#[tauri::command]
async fn media_rename(id: String, kind: String, file: String, to: String) -> R<()> {
    work(move || {
        let p = game::media(&game_of(&id)?, &kind, &file)?;
        let end = file.rsplit_once('.').map(|x| x.1).unwrap_or("");
        let name = format!("{}.{end}", to.trim().trim_end_matches(&format!(".{end}")));
        if !paths::plain(&name) || name.contains(['<', '>', '"', '|', '?', '*']) || to.trim().is_empty() { bail!("This name can't be used for a file") }
        let t = p.with_file_name(name);
        if t.exists() { bail!("This name is taken") }
        Ok(util::retry(|| std::fs::rename(&p, &t))?)
    }).await
}
#[tauri::command]
async fn media_show(id: String, kind: String, file: String) -> R<()> {
    work(move || {
        let p = game::media(&game_of(&id)?, &kind, &file)?;
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            std::process::Command::new("explorer.exe").raw_arg(format!("/select,\"{}\"", p.display())).spawn()?;
            return Ok(());
        }
        #[cfg(not(windows))]
        { open::that_detached(p.parent().unwrap_or(&p))?; Ok(()) }
    }).await
}

// ---------- Modrinth ----------

#[tauri::command]
async fn search(query: modrinth::Search) -> R { say(modrinth::search(&query).await) }
#[tauri::command]
async fn project(id: String) -> R { say(modrinth::project(&id).await) }
#[tauri::command]
async fn projects(ids: Vec<String>) -> R { say(modrinth::projects(&ids).await) }
#[tauri::command]
async fn categories() -> R { say(modrinth::categories().await) }
#[tauri::command]
async fn project_versions(id: String, mc: String, loaders: Vec<String>) -> R { say(async { plain(modrinth::versions(&id, &mc, &loaders.iter().map(String::as_str).collect::<Vec<_>>()).await?) }.await) }
#[tauri::command]
async fn minecraft_versions() -> R { say(modrinth::minecraft().await) }
#[tauri::command]
async fn loader_versions(loader: String, mc: String) -> R { say(async { plain(modrinth::loaders(&loader, &mc).await?) }.await) }
#[tauri::command]
async fn pack_info(file: PathBuf) -> R { work(move || instances::pack_index(&file)).await }

// ---------- wardrobe and themes ----------

#[tauri::command]
async fn lib_list(kind: String) -> R { work(move || Ok(json!(library::list(&kind)?))).await }
#[tauri::command]
async fn lib_thumb(kind: String, id: String) -> R { work(move || Ok(json!(media::thumb(&kind, &id)?))).await }
#[tauri::command]
async fn lib_still(kind: String, id: String) -> R { work(move || Ok(json!(media::still(&kind, &id)?))).await }
#[tauri::command]
fn lib_preview(kind: String, id: String) -> u64 { task::start("preview", "Theme video", None, move |t| async move { Ok(json!(media::preview(&t, &kind, &id).await?)) }) }
#[tauri::command]
fn lib_save(item: media::Save) -> u64 { task::start("save", item.name.clone(), None, move |t| async move { Ok(json!(media::save(&t, item).await?)) }) }
#[tauri::command]
fn lib_edit(app: AppHandle, kind: String, id: String) -> u64 {
    task::start("edit", "Editor", None, move |t| async move {
        let v = media::edit(&t, &kind, &id).await?;
        for p in [&v["video"]["path"], &v["image"]] { if let Some(p) = p.as_str() { let _ = app.asset_protocol_scope().allow_file(p); } }
        Ok(v)
    })
}
#[tauri::command]
async fn lib_rename(kind: String, id: String, name: String) -> R<()> { work(move || library::rename(&kind, &id, &name)).await }
#[tauri::command]
async fn lib_delete(kind: String, id: String) -> R<()> { work(move || library::delete(&kind, &id)).await }
#[tauri::command]
async fn skin_save(id: Option<String>, name: String, slim: bool, png: Option<PathBuf>) -> R<String> { work(move || library::save_skin(id.as_deref(), &name, slim, png.as_deref())).await }
#[tauri::command]
async fn skin_slim(png: PathBuf) -> R<bool> { work(move || library::looks_slim(&png)).await }
/// A copy of a skin where the browser's upload window finds it at once.
#[tauri::command]
async fn skin_export(id: String, to: PathBuf) -> R<()> { work(move || { let s = library::item("skins", &id)?; std::fs::copy(s["source"].as_str().unwrap_or(""), to)?; Ok(()) }).await }
/// Puts the picked vanilla theme and shield into every instance that wants them.
// ---------- pictures on parts of the look ----------

#[tauri::command]
async fn look_picture(app: AppHandle, name: String) -> R { work(move || { let (file, width) = looks::picture(&name)?; let _ = app.asset_protocol_scope().allow_file(&file); Ok(json!({"file": file, "width": width, "video": looks::is_video(&name)})) }).await }
#[tauri::command]
fn look_moving(app: AppHandle, name: String) -> u64 { task::start("preview", "Video of the look", None, move |t| async move { let f = looks::moving(&t, &name).await?; let _ = app.asset_protocol_scope().allow_file(&f); Ok(json!(f)) }) }
#[tauri::command]
fn look_save(item: looks::Save) -> u64 { task::start("save", "Look", None, move |t| async move { Ok(json!(looks::save(&t, item).await?)) }) }
#[tauri::command]
fn look_edit(app: AppHandle, name: String) -> u64 {
    task::start("edit", "Editor", None, move |t| async move {
        let v = looks::edit(&t, &name).await?;
        for p in [&v["video"]["path"], &v["image"]] { if let Some(p) = p.as_str() { let _ = app.asset_protocol_scope().allow_file(p); } }
        Ok(v)
    })
}
/// The fonts that are installed on this computer, by the names the client uses for them.
#[tauri::command]
async fn fonts() -> R<Vec<String>> { work(|| Ok(fonts::names())).await }
#[tauri::command]
async fn look_take(names: Vec<String>) -> R<()> { work(move || looks::take(&names)).await }
#[tauri::command]
async fn look_send(names: Vec<String>) -> R<()> { work(move || looks::send(&names)).await }

#[tauri::command]
async fn vanilla_apply() -> R {
    work(|| {
        let mut bad = vec![];
        for i in instances::list()?.iter().filter(|i| i.ready() && i.vanilla_look && !instances::is_running(&i.id)) { if let Err(e) = vanilla_look::apply(i) { bad.push(json!({"name": i.name, "error": task::text(&e)})) } }
        Ok(json!(bad))
    }).await
}

#[tauri::command]
async fn tools() -> R { work(|| Ok(media::tools())).await }
#[tauri::command]
fn tools_get(youtube: bool) -> u64 { task::start("tools", "Video tools", None, move |t| async move { media::get_tools(&t, youtube).await?; Ok(Value::Null) }) }
#[tauri::command]
fn video_open(app: AppHandle, path: PathBuf) -> u64 { task::start("open", "Video", None, move |t| async move { let _ = app.asset_protocol_scope().allow_file(&path); plain(media::probe(&t, &path).await?) }) }
#[tauri::command]
fn video_youtube(url: String) -> R<u64> {
    let u = media::youtube_url(&url).ok_or("This is not the address of a YouTube video")?;
    Ok(task::start("open", "YouTube video", None, move |t| async move { plain(media::youtube(&t, &u).await?) }))
}
#[tauri::command]
fn video_playable(video: media::Video) -> u64 { task::start("open", "Preview", None, move |t| async move { Ok(json!(media::playable(&t, &video).await?)) }) }

// ---------- saved settings and import ----------

#[tauri::command]
async fn saved_list() -> R { work(|| Ok(json!(sync::saved()))).await }
#[tauri::command]
async fn saved_restore(part: String, time: i64) -> R<()> { work(move || sync::restore(&part, time)).await }
#[tauri::command]
async fn saved_forget(part: String) -> R<()> { work(move || sync::forget(&part)).await }
#[tauri::command]
async fn sync_now() -> R<()> { work(|| { sync::all(); Ok(()) }).await }
/// What was made in the client since the last time comes into the library.
#[tauri::command]
async fn lib_gather() -> R<()> { work(|| { sync::gather_all(); Ok(()) }).await }
/// The skin and cape of the account, as everybody sees them.
#[tauri::command]
async fn account_look() -> R { say(account::look().await) }
#[tauri::command]
async fn import_sources() -> R { work(|| Ok(json!(import::sources()))).await }
#[tauri::command]
async fn import_look(path: PathBuf) -> R {
    work(move || {
        let p = import::game_folder(&path);
        let d = import::detect(&p);
        Ok(json!({"path": p, "name": path.file_name().map(|n| n.to_string_lossy().to_string()), "sizes": import::sizes(&p), "mc": d.as_ref().map(|x| &x.0), "loader": d.as_ref().map(|x| &x.1), "loaderVersion": d.as_ref().map(|x| &x.2)}))
    }).await
}
#[tauri::command]
fn import_take(id: String, from: PathBuf, take: Vec<String>) -> u64 {
    task::start("import", "Import", Some(id.clone()), move |t| async move {
        if instances::is_running(&id) { bail!("Close the game first") }
        let i = instances::get(&id)?;
        let g = i.folder()?;
        t.status("Bringing your data over");
        let (f, mut what) = (from.clone(), take.clone());
        let same = { let f = from.clone(); task::blocking(move || Ok(import::detect(&f))).await?.is_some_and(|d| d.0 == i.mc && d.1 == i.loader) };
        let other_mods = !same && what.iter().any(|x| x == "mods");
        if other_mods { what.retain(|x| x != "mods") }
        let (t2, g2) = (t.clone(), g.clone());
        task::blocking(move || import::take(&f, &g2, &what, Some(&t2))).await?;
        if other_mods { import::mods(&t, &from, &g, &i.mc, &i.loader).await?; }
        sync::soon();
        task::changed("content");
        Ok(Value::Null)
    })
}
#[tauri::command]
async fn import_cosmetics(path: PathBuf) -> R<u64> { work(move || import::cosmetics(Path::new(&path))).await }

/// Only in test builds: a script drives the window, and says here what it found.
#[cfg(feature = "devtest")]
#[tauri::command]
fn test_say(text: String) {
    use std::io::Write;
    if let Some(f) = std::env::var_os("COMPETENT_TEST_LOG") { if let Ok(mut f) = std::fs::File::options().create(true).append(true).open(f) { let _ = writeln!(f, "{text}"); } }
    println!("{text}");
    let _ = std::io::stdout().flush();
}
#[cfg(not(feature = "devtest"))]
#[tauri::command]
fn test_say() {}

#[cfg(feature = "devtest")]
fn test_script(app: &AppHandle) {
    let Some(f) = std::env::var_os("COMPETENT_TEST_SCRIPT") else { return };
    let a = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(3)).await;
        if let (Some(w), Ok(s)) = (a.get_webview_window("main"), std::fs::read_to_string(f)) { let _ = w.eval(&s); }
    });
}

fn main() {
    // in front of Java, for an instance with a version of one's own: no window, only passing on
    let mut a = std::env::args_os().skip(1);
    if a.next().is_some_and(|x| x == custom::FLAG) { std::process::exit(custom::run(a.map(|x| x.to_string_lossy().into_owned()).collect())) }
    util::log(&format!("start {} {}", net::VERSION, std::env::consts::OS));
    // with panic = abort this is the only trace of a mistake
    std::panic::set_hook(Box::new(|i| util::log(&format!("broke: {i}"))));
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| window::open(app, true)))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            test_say, start_info, settings_patch, tasks, task_stop, window_ready, window_mini, window_max, window_cover, quit, spotify_now, spotify_do, spotify_open, update_look, update_install, open_url, open_folder, pick,
            inst_list, inst_create, version_look, inst_edit, inst_delete, inst_duplicate, inst_export, inst_play, inst_kill, inst_state, modrinth_show,
            client_versions, client_release, client_install, client_remove, client_get, client_set,
            content_list, content_toggle, content_remove, content_add, content_install, content_updates, content_projects, mods_check, mods_plan, mods_apply,
            worlds, world_delete, world_backup, servers, server_set, server_ping, logs, log_read, media_list, media_small, media_delete, media_rename, media_show,
            search, project, projects, categories, project_versions, minecraft_versions, loader_versions, pack_info,
            lib_list, lib_thumb, lib_still, lib_preview, lib_save, lib_edit, lib_rename, lib_delete, skin_save, skin_slim, skin_export, fonts, look_edit, look_moving, look_picture, look_save, look_take, look_send, vanilla_apply,
            tools, tools_get, video_open, video_youtube, video_playable,
            saved_list, saved_restore, saved_forget, sync_now, lib_gather, account_look, import_sources, import_look, import_take, import_cosmetics
        ])
        .setup(|app| {
            let h = app.handle().clone();
            let _ = task::APP.set(h.clone());
            std::fs::create_dir_all(paths::root())?;
            window::tray(&h)?;
            window::open(&h, true);
            tauri::async_runtime::spawn_blocking(|| {
                library::tidy();
                looks::tidy();
                media::tidy();
                let _ = instances::look();
                instances::resume();
                sync::all();
            });
            #[cfg(all(windows, not(feature = "devtest")))]
            shortcuts::symbol();
            update::start();
            window::leave_when_done();
            #[cfg(feature = "devtest")]
            { test_script(app.handle()); standin::start(); }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("the window system did not start");
    app.run(|_, e| match e {
        tauri::RunEvent::ExitRequested { api, code, .. } => {
            let stay = code.is_none() && window::stays();
            util::log(&format!("exit asked: {code:?}{}", if stay { ", stays" } else { "" }));
            if stay { api.prevent_exit() }
        }
        tauri::RunEvent::Exit => window::ending(),
        _ => {}
    });
}
