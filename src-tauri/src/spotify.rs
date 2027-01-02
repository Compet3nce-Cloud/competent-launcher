//! What plays in the Spotify app. Windows knows it (it is what the volume pop-up and the media keys use), so there is no sign-in and no
//! request to Spotify. Only Spotify's own entry is looked at, not what a browser or another player has.
use anyhow::Result;
#[cfg(windows)]
use serde_json::json;
use serde_json::Value;

/// The picture as an address the window can show, and the colour it is mostly made of, dark enough for white text.
/// Spotify puts its pictures into a frame with its name below; only the picture itself is used.
#[cfg_attr(not(windows), allow(dead_code))]
fn cover(bytes: &[u8]) -> Result<(String, String)> {
    use base64::Engine;
    let mut i = image::load_from_memory(bytes)?.to_rgba8();
    if i.dimensions() == (300, 300) {
        let p = *i.get_pixel(0, 0);
        if (0..300).all(|y| (0..30).chain(270..300).all(|x| *i.get_pixel(x, y) == p)) { i = image::imageops::crop_imm(&i, 33, 0, 234, 234).to_image() }
    }
    let i = image::DynamicImage::ImageRgba8(i).thumbnail(240, 240).to_rgb8();
    // strong colours count more than grey ones
    let (mut sum, mut all) = ([0f64; 3], 0f64);
    for p in i.pixels() {
        let (hi, lo) = (*p.0.iter().max().unwrap() as f64, *p.0.iter().min().unwrap() as f64);
        let w = 0.08 + (hi - lo) / 255.;
        for (s, c) in sum.iter_mut().zip(p.0) { *s += c as f64 * w }
        all += w;
    }
    let c = sum.map(|s| s / all.max(1e-9));
    let bright = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    let k = if bright > 72. { 72. / bright } else { 1. };
    let c = c.map(|x| (x * k + 8.).clamp(0., 255.) as u8);
    let mut png = std::io::Cursor::new(vec![]);
    i.write_to(&mut png, image::ImageFormat::Jpeg)?;
    Ok((format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(png.into_inner())), format!("{:02X}{:02X}{:02X}", c[0], c[1], c[2])))
}

#[cfg(windows)]
mod system {
    use super::*;
    use std::sync::Mutex;
    use windows::{Media::Control::{GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status}, Storage::Streams::{DataReader, IRandomAccessStreamReference}};

    static MANAGER: Mutex<Option<Manager>> = Mutex::new(None);
    /// The last picture as Spotify gave it, and what was made of it.
    static LAST: Mutex<Option<(Vec<u8>, (String, String))>> = Mutex::new(None);
    fn session() -> Result<Option<Session>> {
        let mut m = MANAGER.lock().unwrap_or_else(|e| e.into_inner());
        if m.is_none() { *m = Some(Manager::RequestAsync()?.join()?) }
        let l = match m.as_ref().unwrap().GetSessions() { Ok(l) => l, Err(e) => { *m = None; return Err(e.into()) } };
        for s in &l { if s.SourceAppUserModelId().is_ok_and(|n| n.to_string().to_lowercase().contains("spotify")) { return Ok(Some(s)) } }
        Ok(None)
    }

    fn picture(r: IRandomAccessStreamReference) -> Result<(String, String)> {
        let s = r.OpenReadAsync()?.join()?;
        let n = u32::try_from(s.Size()?)?;
        anyhow::ensure!(n > 0 && n < 20_000_000, "no picture");
        let d = DataReader::CreateDataReader(&s)?;
        let n = d.LoadAsync(n)?.join()?;
        let mut b = vec![0; n as usize];
        d.ReadBytes(&mut b)?;
        // it is asked for a few times after a new song, mostly it is the same one: only a new one is worked on
        let mut last = LAST.lock().unwrap_or_else(|e| e.into_inner());
        if let Some((bytes, done)) = last.as_ref() { if *bytes == b { return Ok(done.clone()) } }
        let done = cover(&b)?;
        *last = Some((b, done.clone()));
        Ok(done)
    }

    pub fn now(with_cover: bool) -> Result<Value> {
        let Some(s) = session()? else { return Ok(Value::Null) };
        let (p, i) = (s.TryGetMediaPropertiesAsync()?.join()?, s.GetPlaybackInfo()?);
        let playing = i.PlaybackStatus()? == Status::Playing;
        let c = i.Controls()?;
        let mut v = json!({
            "title": p.Title()?.to_string(), "artist": p.Artist()?.to_string(), "album": p.AlbumTitle()?.to_string(), "playing": playing, "at": 0, "length": 0,
            "prev": c.IsPreviousEnabled().unwrap_or(true), "next": c.IsNextEnabled().unwrap_or(true), "seek": c.IsPlaybackPositionEnabled().unwrap_or(false),
        });
        // Spotify only says now and then where it is; since then it went on. Times are in 100 ns, dates from 1601.
        if let Ok(t) = s.GetTimelineProperties() {
            let length = (t.EndTime()?.Duration - t.StartTime()?.Duration) / 10_000;
            let today = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)?.as_millis() as i64 + 11_644_473_600_000;
            let since = today - t.LastUpdatedTime()?.UniversalTime / 10_000;
            let at = t.Position()?.Duration / 10_000 + if playing && since > 0 && since < 86_400_000 { since } else { 0 };
            if length > 0 { v["length"] = json!(length); v["at"] = json!(at.clamp(0, length)) }
        }
        if with_cover {
            let x = p.Thumbnail().map_err(anyhow::Error::from).and_then(picture).ok();
            v["cover"] = json!(x.as_ref().map(|x| &x.0));
            v["colour"] = json!(x.as_ref().map(|x| &x.1));
        }
        Ok(v)
    }

    pub fn press(what: &str, at: Option<i64>) -> Result<()> {
        let Some(s) = session()? else { anyhow::bail!("Spotify is closed") };
        let ok = match (what, at) {
            ("toggle", _) => s.TryTogglePlayPauseAsync()?.join()?,
            ("next", _) => s.TrySkipNextAsync()?.join()?,
            ("prev", _) => s.TrySkipPreviousAsync()?.join()?,
            ("seek", Some(ms)) => s.TryChangePlaybackPositionAsync(ms.max(0).saturating_mul(10_000) + s.GetTimelineProperties()?.StartTime()?.Duration)?.join()?,
            _ => anyhow::bail!("Unknown button"),
        };
        anyhow::ensure!(ok, "Spotify did not take it");
        Ok(())
    }
}
#[cfg(windows)]
pub use system::{now, press};

#[cfg(not(windows))]
pub fn now(_: bool) -> Result<Value> { Ok(Value::Null) }
#[cfg(not(windows))]
pub fn press(_: &str, _: Option<i64>) -> Result<()> { Ok(()) }

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};
    fn png(i: RgbaImage) -> Vec<u8> { let mut c = std::io::Cursor::new(vec![]); i.write_to(&mut c, image::ImageFormat::Png).unwrap(); c.into_inner() }
    fn size(url: &str) -> (u32, u32) { use base64::Engine; let b = base64::engine::general_purpose::STANDARD.decode(url.split_once(',').unwrap().1).unwrap(); let i = image::load_from_memory(&b).unwrap(); (i.width(), i.height()) }

    #[test]
    fn spotifys_frame_is_cut_off() {
        let framed = RgbaImage::from_fn(300, 300, |x, y| if (33..267).contains(&x) && y < 234 { Rgba([200, 30, 40, 255]) } else { Rgba([0, 0, 0, 0]) });
        let (url, colour) = cover(&png(framed)).unwrap();
        let (w, h) = size(&url);
        assert_eq!(w, h);
        assert!(u8::from_str_radix(&colour[..2], 16).unwrap() > 100 && u8::from_str_radix(&colour[2..4], 16).unwrap() < 60, "{colour}");
        // a picture that fills everything stays whole
        let full = RgbaImage::from_fn(300, 300, |x, _| Rgba([x as u8, 90, 90, 255]));
        assert_eq!(size(&cover(&png(full)).unwrap().0), (240, 240));
    }
    #[test]
    fn colour_is_dark_enough() {
        let (_, c) = cover(&png(RgbaImage::from_pixel(64, 64, Rgba([255, 255, 255, 255])))).unwrap();
        assert!(u8::from_str_radix(&c[..2], 16).unwrap() < 90, "{c}");
        assert!(cover(b"nothing").is_err());
    }
}
