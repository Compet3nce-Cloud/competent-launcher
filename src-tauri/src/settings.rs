//! launcher.json: the launcher's settings and its look. The windows own most of it; here it is only kept.
use crate::{paths, util};
use anyhow::Result;
use serde_json::{json, Map, Value};
use std::sync::Mutex;

static NOW: Mutex<Option<Value>> = Mutex::new(None);

fn file() -> std::path::PathBuf { paths::root().join("launcher.json") }

fn with<T>(f: impl FnOnce(&mut Value) -> T) -> T {
    let mut g = NOW.lock().unwrap();
    let v = g.get_or_insert_with(|| {
        let f = file();
        match util::load_json::<Value>(&f) {
            Ok(v) if v.is_object() => v,
            _ => {
                // damaged: keep it for a look, and start with the copy of the last good one
                if f.exists() { let _ = std::fs::rename(&f, f.with_extension("json.damaged")); }
                util::load_json::<Value>(&f.with_extension("json.bak")).ok().filter(Value::is_object).unwrap_or_else(|| json!({}))
            }
        }
    });
    f(v)
}

pub fn all() -> Value { with(|v| v.clone()) }

/// Changes single settings; null removes one (so that it has its standard value again).
pub fn patch(p: &Map<String, Value>) -> Result<()> {
    let v = with(|v| {
        let o = v.as_object_mut().unwrap();
        for (k, x) in p {
            if x.is_null() { o.remove(k); } else { o.insert(k.clone(), x.clone()); }
        }
        v.clone()
    });
    let f = file();
    if f.exists() { let _ = util::copy(&f, &f.with_extension("json.bak")); }
    util::save_json(&f, &v)
}

pub fn set(k: &str, x: Value) -> Result<()> {
    let mut m = Map::new();
    m.insert(k.into(), x);
    patch(&m)
}

pub fn flag(k: &str, standard: bool) -> bool { with(|v| v.get(k).and_then(Value::as_bool)).unwrap_or(standard) }
pub fn text(k: &str, standard: &str) -> String { with(|v| v.get(k).and_then(Value::as_str).map(str::to_string)).unwrap_or_else(|| standard.into()) }
pub fn number(k: &str, standard: f64) -> f64 { with(|v| v.get(k).and_then(Value::as_f64)).unwrap_or(standard) }
