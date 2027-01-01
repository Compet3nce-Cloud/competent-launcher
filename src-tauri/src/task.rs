//! Work that takes a while: shown in the launcher with its progress, and can be stopped.
use anyhow::{bail, Result};
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::future::Future;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;
use tauri::{AppHandle, Emitter};

pub static APP: OnceLock<AppHandle> = OnceLock::new();
static TASKS: Mutex<BTreeMap<u64, Arc<Task>>> = Mutex::new(BTreeMap::new());
static NEXT: AtomicU64 = AtomicU64::new(1);

/// Tells every window. Nobody listening is fine.
pub fn emit(event: &str, v: impl Serialize + Clone) {
    if let Some(a) = APP.get() { let _ = a.emit(event, v); }
}

/// Everything that shows instances or the library looks again.
pub fn changed(what: &str) { emit("changed", what.to_string()) }

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub id: u64,
    pub kind: String,
    pub title: String,
    pub status: String,
    /// 0..1, or none while it can't be known.
    pub progress: Option<f32>,
    pub done: bool,
    pub stopped: bool,
    pub error: Option<String>,
    pub result: Value,
    pub instance: Option<String>,
}

pub struct Task {
    stop: AtomicBool,
    state: Mutex<State>,
    told: Mutex<Instant>,
    /// Who is told the progress instead of the list of running work.
    ear: Option<fn(f32)>,
}

impl Task {
    fn tell(&self, always: bool) {
        let mut t = self.told.lock().unwrap();
        if !always && t.elapsed().as_millis() < 90 { return }
        *t = Instant::now();
        let s = self.state.lock().unwrap().clone();
        drop(t);
        emit("task", s);
    }
    pub fn status(&self, s: impl Into<String>) {
        {
            let mut st = self.state.lock().unwrap();
            st.status = s.into();
            st.progress = None;
        }
        self.tell(true);
    }
    pub fn progress(&self, p: f32) {
        if let Some(f) = self.ear { return f(p.clamp(0.0, 1.0)) }
        self.state.lock().unwrap().progress = Some(p.clamp(0.0, 1.0));
        self.tell(false);
    }
    pub fn link(&self, instance: &str) {
        self.state.lock().unwrap().instance = Some(instance.into());
        self.tell(true);
    }
    pub fn stopped(&self) -> bool { self.stop.load(Ordering::Relaxed) }
    /// Ends the work here when it was stopped.
    pub fn check(&self) -> Result<()> {
        if self.stopped() { bail!("Stopped") }
        Ok(())
    }
}

/// A task nobody sees, for work inside something else and for tests.
pub fn silent() -> Arc<Task> { with_ear(None) }

pub fn with_ear(ear: Option<fn(f32)>) -> Arc<Task> {
    Arc::new(Task {
        ear,
        stop: AtomicBool::new(false),
        told: Mutex::new(Instant::now()),
        state: Mutex::new(State { id: 0, kind: String::new(), title: String::new(), status: String::new(), progress: None, done: false, stopped: false, error: None, result: Value::Null, instance: None }),
    })
}

pub fn start<F, Fut>(kind: &str, title: impl Into<String>, instance: Option<String>, work: F) -> u64
where
    F: FnOnce(Arc<Task>) -> Fut + Send + 'static,
    Fut: Future<Output = Result<Value>> + Send + 'static,
{
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let t = silent();
    {
        let mut s = t.state.lock().unwrap();
        s.id = id;
        s.kind = kind.into();
        s.title = title.into();
        s.instance = instance;
    }
    TASKS.lock().unwrap().insert(id, t.clone());
    t.tell(true);
    tauri::async_runtime::spawn(async move {
        // its own task, so that even a panic ends it properly
        let r = match tauri::async_runtime::spawn(work(t.clone())).await {
            Ok(r) => r,
            Err(_) => Err(anyhow::anyhow!("Something went wrong inside the launcher")),
        };
        {
            let mut s = t.state.lock().unwrap();
            s.done = true;
            s.progress = None;
            match r {
                Ok(v) => s.result = v,
                Err(_) if t.stopped() => s.stopped = true,
                Err(e) => s.error = Some(text(&e)),
            }
        }
        TASKS.lock().unwrap().remove(&id);
        t.tell(true);
    });
    id
}

pub fn stop(id: u64) {
    if let Some(t) = TASKS.lock().unwrap().get(&id) { t.stop.store(true, Ordering::Relaxed); }
}

pub fn list() -> Value {
    json!(TASKS.lock().unwrap().values().map(|t| t.state.lock().unwrap().clone()).collect::<Vec<_>>())
}

/// Work of this kind that is still going on, for this instance.
pub fn busy(instance: &str) -> bool {
    TASKS.lock().unwrap().values().any(|t| t.state.lock().unwrap().instance.as_deref() == Some(instance))
}

/// An error for people: what failed, then why.
pub fn text(e: &anyhow::Error) -> String {
    let mut out: Vec<String> = Vec::new();
    for c in e.chain() {
        let s = c.to_string();
        if !out.iter().any(|o| o.contains(&s)) { out.push(s) }
    }
    out.join(": ")
}

/// Runs work that blocks (files, zips) away from the threads that answer the window.
pub async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T> + Send + 'static) -> Result<T> {
    match tauri::async_runtime::spawn_blocking(f).await {
        Ok(r) => r,
        Err(_) => bail!("Something went wrong inside the launcher"),
    }
}
