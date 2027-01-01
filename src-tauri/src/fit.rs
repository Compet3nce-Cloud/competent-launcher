//! Do these mods fit together? Worked out the way the loaders do it: Fabric takes one mod for every id, and that can also be one that
//! is packed inside another; Forge and NeoForge take the newest one they find.
use crate::needs::{self, Mod};
use std::collections::{HashMap, HashSet};

pub struct World { pub mc: String, pub loader: String, pub loader_version: String }

impl World {
    /// What is there besides mods: None when it is no such thing, Some("") when its version is not known here.
    fn own(&self, id: &str) -> Option<&str> {
        match id {
            // snapshots count differently inside the game
            "minecraft" => Some(if self.mc.split('.').all(|x| !x.is_empty() && x.bytes().all(|b| b.is_ascii_digit())) { &self.mc } else { "" }),
            "fabricloader" | "fabric-loader" => Some(if self.loader == "fabric" { &self.loader_version } else { "" }),
            "forge" | "neoforge" => Some(if self.loader == id { &self.loader_version } else { "" }),
            "java" | "quilt_loader" | "quilted_loader" | "javafml" | "lowcodefml" | "mixinextras" | "mixin" => Some(""),
            _ => None,
        }
    }
    /// Forge and NeoForge let mods in that were made for the version just before, for a few versions of the game.
    fn lets_in(&self, id: &str, any: &[String]) -> bool {
        let also = match (self.loader.as_str(), self.mc.as_str(), id) {
            ("neoforge", "1.21.1", "minecraft") => "1.21", ("neoforge", "1.21.1", "neoforge") => "21.0.166",
            ("neoforge", "1.21.8", "minecraft") => "1.21.7", ("neoforge", "1.21.8", "neoforge") => "21.7.26-beta",
            ("forge", "1.20.1", "forge") => "47.1.79",
            ("forge", "1.19.2", "minecraft") => "1.19.1", ("forge", "1.19.2", "forge") => "42.0.9",
            _ => return false,
        };
        needs::fits(also, any, true)
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind { Missing, Version, Never }

/// a needs id or can't be with it; b is the one that is there instead.
#[derive(Clone, Debug)]
pub struct Problem { pub kind: Kind, pub a: usize, pub b: Option<usize>, pub id: String, pub any: Vec<String>, pub have: String }

pub fn check(on: &[(usize, &Mod)], w: &World) -> Vec<Problem> {
    if needs::maven(&w.loader) { forge(on, w) } else { Fabric::new(on, w).solve() }
}

fn forge(on: &[(usize, &Mod)], w: &World) -> Vec<Problem> {
    let mut out = vec![];
    for (a, m) in on {
        for d in &m.needs {
            let p = |kind, b, have: &str| Problem { kind, a: *a, b, id: d.id.clone(), any: d.any.clone(), have: have.into() };
            if let Some(v) = w.own(&d.id) {
                if !needs::fits(v, &d.any, true) && !w.lets_in(&d.id, &d.any) { out.push(p(Kind::Version, None, v)) }
                continue;
            }
            let there: Vec<(usize, &str)> = on.iter().flat_map(|(i, o)| o.has(&d.id).into_iter().chain(o.packed(&d.id)).map(move |v| (*i, v))).collect();
            if there.iter().any(|(i, v)| i == a || needs::fits(v, &d.any, true)) { continue }
            out.push(match there.first() { Some((i, v)) => p(Kind::Version, Some(*i), v), None => p(Kind::Missing, None, "") });
        }
        for d in &m.never {
            let p = |b, have: &str| Problem { kind: Kind::Never, a: *a, b, id: d.id.clone(), any: d.any.clone(), have: have.into() };
            if let Some(v) = w.own(&d.id) { if !v.is_empty() && needs::fits(v, &d.any, true) { out.push(p(None, v)) } continue }
            for (i, o) in on { if i != a { if let Some(v) = o.has(&d.id).filter(|v| !v.is_empty() && needs::fits(v, &d.any, true)) { out.push(p(Some(*i), v)) } } }
        }
    }
    out
}

struct Node<'a> { part: usize, root: bool, m: &'a Mod }
/// Which mod stands for an id. A mod is used when it stands for its own.
type Used<'a> = HashMap<&'a str, usize>;
struct Fabric<'a> { w: &'a World, nodes: Vec<Node<'a>>, by: HashMap<&'a str, Vec<usize>>, host: HashMap<usize, usize>, server: HashSet<&'a str> }

impl<'a> Fabric<'a> {
    fn new(on: &[(usize, &'a Mod)], w: &'a World) -> Self {
        let mut f = Fabric { w, nodes: vec![], by: HashMap::new(), host: HashMap::new(), server: HashSet::new() };
        for (part, m) in on {
            if m.id.is_empty() { continue }
            if m.server { f.server.insert(&m.id); continue }
            f.host.insert(*part, f.nodes.len());
            for (root, m) in [(true, *m)].into_iter().chain(m.inside.iter().map(|m| (false, m))) {
                if m.id.is_empty() || m.server { continue }
                f.nodes.push(Node { part: *part, root, m });
                for id in m.ids() { f.by.entry(id).or_default().push(f.nodes.len() - 1) }
            }
        }
        // as the loader sorts them: those of the folder first, then the newest
        let nodes = &f.nodes;
        for (id, l) in f.by.iter_mut() { l.sort_by(|a, b| nodes[*b].root.cmp(&nodes[*a].root).then_with(|| needs::maven_cmp(nodes[*b].m.has(id).unwrap_or(""), nodes[*a].m.has(id).unwrap_or("")))) }
        f
    }
    fn used(&self, u: &Used, k: usize) -> bool { u.get(self.nodes[k].m.id.as_str()) == Some(&k) }
    fn can(&self, u: &Used, k: usize) -> bool { self.nodes[k].root || self.used(u, self.host[&self.nodes[k].part]) }

    /// From now on this one is used, and whoever had its ids is not.
    fn take(&self, u: &mut Used<'a>, k: usize) {
        for id in self.nodes[k].m.ids() {
            let own = id == self.nodes[k].m.id;
            if let Some(old) = u.get(id).copied().filter(|o| *o != k) {
                if self.nodes[old].m.id == id { u.retain(|_, v| *v != old) } else if !own { continue }
            }
            u.insert(id, k);
        }
    }

    /// Packed mods that it needs come along.
    fn fill(&self, u: &mut Used<'a>, k: usize, deep: u8) {
        for d in &self.nodes[k].m.needs {
            if deep > 8 || u.contains_key(d.id.as_str()) || self.w.own(&d.id).is_some() { continue }
            let Some(l) = self.by.get(d.id.as_str()) else { continue };
            if let Some(o) = l.iter().copied().find(|o| self.can(u, *o) && needs::fits(self.nodes[*o].m.has(&d.id).unwrap_or(""), &d.any, false)) { self.take(u, o); self.fill(u, o, deep + 1) }
        }
    }

    fn problems(&self, u: &Used) -> Vec<(usize, Problem)> {
        let mut out = vec![];
        for (k, n) in self.nodes.iter().enumerate() {
            if !self.used(u, k) { continue }
            for (d, never) in n.m.needs.iter().map(|d| (d, false)).chain(n.m.never.iter().map(|d| (d, true))) {
                let mut bad = |kind, b: Option<usize>, have: &str| out.push((k, Problem { kind, a: n.part, b: b.filter(|b| *b != n.part), id: d.id.clone(), any: d.any.clone(), have: have.into() }));
                if let Some(v) = self.w.own(&d.id) {
                    if !v.is_empty() && needs::fits(v, &d.any, false) == never { bad(if never { Kind::Never } else { Kind::Version }, None, v) }
                    continue;
                }
                let there = u.get(d.id.as_str()).copied();
                if never {
                    if let Some(o) = there.map(|o| &self.nodes[o]).filter(|o| o.part != n.part) { let v = o.m.has(&d.id).unwrap_or(""); if needs::fits(v, &d.any, false) { bad(Kind::Never, Some(o.part), v) } }
                    continue;
                }
                match there.or_else(|| self.by.get(d.id.as_str()).and_then(|l| l.first().copied())) {
                    Some(o) if o == k => {}
                    Some(o) => { let v = self.nodes[o].m.has(&d.id).unwrap_or(""); if there.is_none() || !needs::fits(v, &d.any, false) { bad(Kind::Version, Some(self.nodes[o].part), v) } }
                    None => if !self.server.contains(d.id.as_str()) { bad(Kind::Missing, None, "") }
                }
            }
        }
        out
    }

    /// One other choice after which less is wrong.
    fn better(&self, u: &Used<'a>, left: &[(usize, Problem)]) -> Option<(Used<'a>, Vec<(usize, Problem)>)> {
        for (k, p) in left {
            for id in [p.id.as_str(), self.nodes[*k].m.id.as_str()] {
                for o in self.by.get(id).into_iter().flatten().copied().filter(|o| !self.used(u, *o) && self.can(u, *o)) {
                    let mut x = u.clone();
                    self.take(&mut x, o);
                    self.fill(&mut x, o, 0);
                    let l = self.problems(&x);
                    if l.len() < left.len() { return Some((x, l)) }
                }
            }
        }
        None
    }

    fn solve(&self) -> Vec<Problem> {
        let mut u = Used::new();
        let mut roots: Vec<usize> = (0..self.nodes.len()).filter(|k| self.nodes[*k].root).collect();
        // of the same mod twice, the newest
        roots.retain(|k| self.by[self.nodes[*k].m.id.as_str()].iter().find(|o| self.nodes[**o].root && self.nodes[**o].m.id == self.nodes[*k].m.id) == Some(k));
        for k in &roots { if !u.contains_key(self.nodes[*k].m.id.as_str()) { self.take(&mut u, *k) } }
        for k in &roots { if self.used(&u, *k) { self.fill(&mut u, *k, 0) } }
        let mut left = self.problems(&u);
        while let Some((x, l)) = self.better(&u, &left) { u = x; left = l }
        left.into_iter().map(|x| x.1).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::needs::Need;
    fn need(l: &[(&str, &str)]) -> Vec<Need> { l.iter().map(|(i, r)| Need { id: i.to_string(), any: vec![r.to_string()] }).collect() }
    fn m(id: &str, v: &str, needs: &[(&str, &str)]) -> Mod { Mod { id: id.into(), name: id.into(), version: v.into(), needs: need(needs), ..Default::default() } }
    fn with(mut a: Mod, inside: Vec<Mod>) -> Mod { a.inside = inside; a }
    fn kinds(w: &World, l: &[&Mod]) -> Vec<Kind> { check(&l.iter().enumerate().map(|(i, m)| (i, *m)).collect::<Vec<_>>(), w).iter().map(|p| p.kind).collect() }
    #[test]
    fn fabric() {
        let w = World { mc: "1.21.11".into(), loader: "fabric".into(), loader_version: "0.18.4".into() };
        let api = with(m("fabric-api", "0.140.0+1.21.11", &[("minecraft", ">=1.21.11 <1.21.12"), ("java", ">=21")]), vec![m("fabric-rendering-v1", "16.0.0", &[])]);
        let (sodium, iris) = (m("sodium", "0.8.1", &[("fabric-rendering-v1", ">=2"), ("fabricloader", ">=0.16")]), m("iris", "1.9", &[("sodium", "0.7.x")]));
        assert!(kinds(&w, &[&api, &sodium]).is_empty());
        assert_eq!(kinds(&w, &[&api, &sodium, &iris]), [Kind::Version]);
        assert_eq!(kinds(&w, &[&sodium]), [Kind::Missing]);
        assert_eq!(kinds(&w, &[&m("x", "1", &[("minecraft", "1.21.10"), ("fabricloader", ">=0.19")])]), [Kind::Version, Kind::Version]);
        let mut old = m("old", "1", &[]);
        old.never = need(&[("sodium", ">=0.8")]);
        assert_eq!(kinds(&w, &[&api, &sodium, &old]), [Kind::Never]);
        // twice in the folder: the loader takes the newest
        assert!(kinds(&w, &[&m("a", "1", &[("gone", "*")]), &m("a", "2", &[])]).is_empty());
    }
    #[test]
    fn fabric_takes_packed_ones() {
        let w = World { mc: "26.2".into(), loader: "fabric".into(), loader_version: "0.20.1".into() };
        // an older one in the folder gives way to the one inside
        let (kotlin, ess) = (m("kotlin", "1.13.13+kotlin.2.4.10", &[]), with(m("ess", "0", &[("kotlin", ">=1.14.2+kotlin.2.4.21")]), vec![m("kotlin", "1.14.2+kotlin.2.4.21", &[])]));
        assert!(kinds(&w, &[&kotlin, &ess]).is_empty() && kinds(&w, &[&ess, &kotlin]).is_empty());
        // several that need each other
        let cyclone = with(m("cyclone", "1", &[("sodium", "0.9.2+mc26.2"), ("iris", ">=1.11.4"), ("sodium-extra", "*")]), vec![m("iris", "1.11.4", &[("sodium", "0.9.2")]), m("sodium", "0.9.2+mc26.2", &[]), m("sodium-extra", "0.9.4", &[("sodium", ">=0.9.2")])]);
        assert!(kinds(&w, &[&m("sodium", "0.9.1+mc26.2", &[]), &cyclone]).is_empty());
        // but not when somebody else needs the old one
        assert_eq!(kinds(&w, &[&m("sodium", "0.9.1+mc26.2", &[]), &cyclone, &m("fixed", "1", &[("sodium", "0.9.1")])]).len(), 1);
        // a mod that stands for an older one replaces it
        let mut sodium = m("sodium", "0.6.13", &[]);
        sodium.also.push(("indium".into(), "0.6.13".into()));
        let indium = m("indium", "1.0.35", &[("sodium", "0.5.11")]);
        assert!(kinds(&w, &[&sodium, &indium]).is_empty() && kinds(&w, &[&indium, &sodium]).is_empty());
    }
    #[test]
    fn forge_takes_packed_ones() {
        let w = World { mc: "1.20.1".into(), loader: "forge".into(), loader_version: "47.4.0".into() };
        let (kff, dice) = (with(Mod::default(), vec![m("kotlinforforge", "4.12.0", &[])]), m("sliceanddice", "3.6.0", &[("kotlinforforge", "[4.3.0,)"), ("minecraft", "[1.20.1]")]));
        assert!(kinds(&w, &[&kff, &dice]).is_empty());
        assert_eq!(kinds(&w, &[&dice]), [Kind::Missing]);
        assert!(kinds(&w, &[&with(Mod::default(), vec![m("connectormod", "", &[])]), &m("continuity", "3", &[("connectormod", "[1,)")])]).is_empty());
        assert_eq!(kinds(&w, &[&kff, &m("x", "1", &[("kotlinforforge", "[5,)")])]), [Kind::Version]);
    }
}
