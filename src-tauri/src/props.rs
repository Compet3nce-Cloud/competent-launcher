//! Java's .properties files, as the client writes its settings. What is not understood stays as it was.
use std::collections::BTreeMap;

pub type Props = BTreeMap<String, String>;

pub fn parse(text: &str) -> Props {
    let mut out = Props::new();
    let mut lines = text.lines();
    while let Some(line) = lines.next() {
        let mut s = line.trim_start().to_string();
        if s.is_empty() || s.starts_with('#') || s.starts_with('!') { continue }
        // a line goes on when it ends with an odd number of backslashes
        while s.chars().rev().take_while(|c| *c == '\\').count() % 2 == 1 {
            s.pop();
            match lines.next() {
                Some(l) => s.push_str(l.trim_start()),
                None => break,
            }
        }
        let c: Vec<char> = s.chars().collect();
        let mut i = 0;
        while i < c.len() {
            if c[i] == '\\' { i += 2; continue }
            if c[i] == '=' || c[i] == ':' || c[i].is_whitespace() { break }
            i += 1;
        }
        let end = i.min(c.len());
        let mut j = end;
        while j < c.len() && c[j].is_whitespace() { j += 1 }
        if j < c.len() && (c[j] == '=' || c[j] == ':') { j += 1 }
        while j < c.len() && c[j].is_whitespace() { j += 1 }
        out.insert(unescape(&c[..end]), unescape(&c[j.min(c.len())..]));
    }
    out
}

fn unescape(c: &[char]) -> String {
    let mut units: Vec<u16> = Vec::new();
    let mut buf = [0u16; 2];
    let mut i = 0;
    while i < c.len() {
        let mut ch = c[i];
        if ch == '\\' && i + 1 < c.len() {
            i += 1;
            ch = match c[i] {
                't' => '\t',
                'n' => '\n',
                'r' => '\r',
                'f' => '\u{c}',
                'u' if i + 4 < c.len() => {
                    let h: String = c[i + 1..=i + 4].iter().collect();
                    if let Ok(u) = u16::from_str_radix(&h, 16) {
                        units.push(u);
                        i += 5;
                        continue;
                    }
                    'u'
                }
                x => x,
            };
        }
        units.extend_from_slice(ch.encode_utf16(&mut buf));
        i += 1;
    }
    String::from_utf16_lossy(&units)
}

fn escape(s: &str, key: bool, out: &mut String) {
    for (i, c) in s.chars().enumerate() {
        match c {
            ' ' if key || i == 0 => out.push_str("\\ "),
            '\t' => out.push_str("\\t"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\u{c}' => out.push_str("\\f"),
            '\\' | '=' | ':' | '#' | '!' => { out.push('\\'); out.push(c) }
            c => out.push(c), // (the client reads the file as UTF-8)
        }
    }
}

pub fn write(p: &Props) -> String {
    let mut s = String::from("#Competent Client settings (kept outside the jar: replacing or updating the jar keeps them)\n");
    for (k, v) in p {
        escape(k, true, &mut s);
        s.push('=');
        escape(v, false, &mut s);
        s.push('\n');
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn there_and_back() {
        let text = "#c\n!d\naccent=solid;100;\\#4F8CFF\nmylooks.kept=accent\\=solid%3B|x\\:y\na\\ b = c d \\\n   e\nempty=\nu=\\u00e4\\\\x\nplain value\nz=1\\u00e4";
        let p = parse(text);
        assert_eq!(p["accent"], "solid;100;#4F8CFF");
        assert_eq!(p["mylooks.kept"], "accent=solid%3B|x:y");
        assert_eq!(p["a b"], "c d e");
        assert_eq!(p["empty"], "");
        assert_eq!(p["u"], "ä\\x");
        assert_eq!(p["z"], "1ä");
        assert_eq!(p["plain"], "value");
        assert_eq!(parse(&write(&p)), p);
    }
}
