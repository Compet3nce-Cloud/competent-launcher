//! Minecraft's own file format, as far as servers.dat and level.dat need it.
use anyhow::{anyhow, bail, Result};
use std::io::Read;

#[derive(Clone, Debug, PartialEq)]
pub enum Tag {
    Byte(i8), Short(i16), Int(i32), Long(i64), Float(f32), Double(f64),
    Bytes(Vec<u8>), Text(String), List(u8, Vec<Tag>), Map(Vec<(String, Tag)>), Ints(Vec<i32>), Longs(Vec<i64>),
}

impl Tag {
    pub fn get(&self, k: &str) -> Option<&Tag> { if let Tag::Map(m) = self { m.iter().find(|x| x.0 == k).map(|x| &x.1) } else { None } }
    pub fn set(&mut self, k: &str, v: Tag) {
        if let Tag::Map(m) = self {
            if let Some(x) = m.iter_mut().find(|x| x.0 == k) { x.1 = v } else { m.push((k.into(), v)) }
        }
    }
    pub fn text(&self, k: &str) -> Option<&str> { if let Some(Tag::Text(s)) = self.get(k) { Some(s) } else { None } }
    pub fn number(&self, k: &str) -> Option<i64> {
        match self.get(k)? { Tag::Byte(x) => Some(*x as i64), Tag::Short(x) => Some(*x as i64), Tag::Int(x) => Some(*x as i64), Tag::Long(x) => Some(*x), _ => None }
    }
    pub fn list(&self, k: &str) -> &[Tag] { if let Some(Tag::List(_, l)) = self.get(k) { l } else { &[] } }
    fn id(&self) -> u8 {
        match self { Tag::Byte(_) => 1, Tag::Short(_) => 2, Tag::Int(_) => 3, Tag::Long(_) => 4, Tag::Float(_) => 5, Tag::Double(_) => 6, Tag::Bytes(_) => 7, Tag::Text(_) => 8, Tag::List(..) => 9, Tag::Map(_) => 10, Tag::Ints(_) => 11, Tag::Longs(_) => 12 }
    }
}

struct In<'a>(&'a [u8]);

impl In<'_> {
    fn take(&mut self, n: usize) -> Result<&[u8]> {
        if n > self.0.len() { bail!("The file ends too early") }
        let (a, b) = self.0.split_at(n);
        self.0 = b;
        Ok(a)
    }
    fn int(&mut self) -> Result<i32> { Ok(i32::from_be_bytes(self.take(4)?.try_into()?)) }
    fn size(&mut self, each: usize) -> Result<usize> {
        let n = self.int()?;
        if n < 0 || n as usize * each > self.0.len() { bail!("The file is damaged") }
        Ok(n as usize)
    }
    fn text(&mut self) -> Result<String> {
        let n = u16::from_be_bytes(self.take(2)?.try_into()?) as usize;
        Ok(java_text(self.take(n)?))
    }
    fn tag(&mut self, id: u8, deep: u32) -> Result<Tag> {
        if deep > 200 { bail!("The file is damaged") }
        Ok(match id {
            1 => Tag::Byte(self.take(1)?[0] as i8),
            2 => Tag::Short(i16::from_be_bytes(self.take(2)?.try_into()?)),
            3 => Tag::Int(self.int()?),
            4 => Tag::Long(i64::from_be_bytes(self.take(8)?.try_into()?)),
            5 => Tag::Float(f32::from_be_bytes(self.take(4)?.try_into()?)),
            6 => Tag::Double(f64::from_be_bytes(self.take(8)?.try_into()?)),
            7 => { let n = self.size(1)?; Tag::Bytes(self.take(n)?.to_vec()) }
            8 => Tag::Text(self.text()?),
            9 => {
                let of = self.take(1)?[0];
                let n = self.size(if of == 0 { 0 } else { 1 })?;
                if of == 0 { return Ok(Tag::List(0, vec![])) }
                let mut l = Vec::with_capacity(n.min(4096));
                for _ in 0..n { l.push(self.tag(of, deep + 1)?) }
                Tag::List(of, l)
            }
            10 => {
                let mut m = vec![];
                loop {
                    let id = self.take(1)?[0];
                    if id == 0 { break }
                    let name = self.text()?;
                    m.push((name, self.tag(id, deep + 1)?));
                }
                Tag::Map(m)
            }
            11 => { let n = self.size(4)?; let mut v = Vec::with_capacity(n); for _ in 0..n { v.push(self.int()?) } Tag::Ints(v) }
            12 => { let n = self.size(8)?; let mut v = Vec::with_capacity(n); for _ in 0..n { v.push(i64::from_be_bytes(self.take(8)?.try_into()?)) } Tag::Longs(v) }
            x => bail!("Unknown kind of data ({x})"),
        })
    }
}

/// Java writes characters beyond the basic ones as two halves.
fn java_text(b: &[u8]) -> String {
    if let Ok(s) = std::str::from_utf8(b) { return s.to_string() }
    let mut u: Vec<u16> = vec![];
    let mut i = 0;
    while i < b.len() {
        let x = b[i] as u16;
        let n = |k: usize| b.get(i + k).map(|y| (*y & 0x3F) as u16).unwrap_or(0);
        if x < 0x80 { u.push(x); i += 1 } else if x >> 5 == 6 { u.push((x & 0x1F) << 6 | n(1)); i += 2 } else { u.push((x & 0xF) << 12 | n(1) << 6 | n(2)); i += 3 }
    }
    String::from_utf16_lossy(&u)
}

fn put_text(s: &str, out: &mut Vec<u8>) {
    let mut b = vec![];
    for u in s.encode_utf16() {
        if u != 0 && u < 0x80 { b.push(u as u8) } else if u < 0x800 { b.extend([0xC0 | (u >> 6) as u8, 0x80 | (u & 0x3F) as u8]) } else { b.extend([0xE0 | (u >> 12) as u8, 0x80 | (u >> 6 & 0x3F) as u8, 0x80 | (u & 0x3F) as u8]) }
    }
    b.truncate(u16::MAX as usize);
    out.extend((b.len() as u16).to_be_bytes());
    out.extend(b);
}

fn put(t: &Tag, out: &mut Vec<u8>) {
    match t {
        Tag::Byte(x) => out.push(*x as u8),
        Tag::Short(x) => out.extend(x.to_be_bytes()),
        Tag::Int(x) => out.extend(x.to_be_bytes()),
        Tag::Long(x) => out.extend(x.to_be_bytes()),
        Tag::Float(x) => out.extend(x.to_be_bytes()),
        Tag::Double(x) => out.extend(x.to_be_bytes()),
        Tag::Bytes(v) => { out.extend((v.len() as i32).to_be_bytes()); out.extend(v) }
        Tag::Text(s) => put_text(s, out),
        Tag::List(id, l) => { out.push(l.first().map(Tag::id).unwrap_or(*id)); out.extend((l.len() as i32).to_be_bytes()); for x in l { put(x, out) } }
        Tag::Map(m) => { for (k, v) in m { out.push(v.id()); put_text(k, out); put(v, out) } out.push(0) }
        Tag::Ints(v) => { out.extend((v.len() as i32).to_be_bytes()); for x in v { out.extend(x.to_be_bytes()) } }
        Tag::Longs(v) => { out.extend((v.len() as i32).to_be_bytes()); for x in v { out.extend(x.to_be_bytes()) } }
    }
}

pub fn read(b: &[u8]) -> Result<Tag> {
    let mut plain = vec![];
    let b = if b.starts_with(&[0x1F, 0x8B]) { flate2::read::GzDecoder::new(b).take(64 << 20).read_to_end(&mut plain)?; &plain[..] } else { b };
    let mut i = In(b);
    if i.take(1)?[0] != 10 { bail!("This is not a Minecraft data file") }
    i.text()?;
    i.tag(10, 0).map_err(|e| anyhow!("The file is damaged: {e}"))
}

/// Not packed, as servers.dat is.
pub fn write(t: &Tag) -> Vec<u8> {
    let mut out = vec![10, 0, 0];
    put(t, &mut out);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn there_and_back() {
        let t = Tag::Map(vec![("a".into(), Tag::Text("ä 😀 x".into())), ("l".into(), Tag::List(10, vec![Tag::Map(vec![("n".into(), Tag::Long(-5))])])), ("e".into(), Tag::List(0, vec![])), ("i".into(), Tag::Ints(vec![1, 2])), ("b".into(), Tag::Byte(1))]);
        assert_eq!(read(&write(&t)).unwrap(), t);
        assert!(read(&write(&t)[..20]).is_err());
        assert_eq!(t.number("b"), Some(1));
    }
}
