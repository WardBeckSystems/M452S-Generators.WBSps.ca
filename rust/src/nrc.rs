// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The NRC time signal: the pips before the mark, ten seconds of silence, then the long tone on the mark.
//!
//! Why: the user asked for it (user, 2026-12-17: "in the timing module, I would like a NRC tone generator. how it
//! worked was at the top of the hour or at the next top of the minute a tone would beep 20..10 then ten seconds of
//! silence then a TONE on the hour. This should be on by default for the hour", "this can be wasm", "then there can
//! be an MXL flow of it", "and a MUTE to local speakers").
//!
//! - The mark: the top of each hour (the default), or of each minute.
//! - In the minute before the mark, a pip at seconds 40 … 49 (20 … 11 seconds to go), PIP_S long.
//! - Seconds 50 … 59: silence.
//! - On the mark (second 0): the long tone, DASH_S long. Its start is the mark.
//! - 1000 Hz at LEVEL, each pip and the tone with RAMP_S edges (no clicks).
//!
//! Each sample is a function of its time of day only, so the Tap's MXL flow (LTC.WBSps.ca nrc.rs) and the browser's
//! speakers (Ward-Beck-Plugin-Core web-dsp, WebAssembly) make the same signal from the same code.

/// The tone, Hz. Why: the pitch of the time signal.
pub const HZ: f64 = 1000.0;
/// The level of the tone, linear (−12 dBFS). Why: loud enough to hear, room under full scale.
pub const LEVEL: f64 = 0.25;
/// The length of each pip, s.
pub const PIP_S: f64 = 0.3;
/// The length of the tone on the mark, s.
pub const DASH_S: f64 = 1.0;
/// The rise and the fall of each pip and of the tone, s.
pub const RAMP_S: f64 = 0.003;
/// The pips: seconds 40 … 49 of the minute before the mark. Why: "20..10" to go, then ten seconds of silence.
pub const FIRST_PIP: u64 = 40;
pub const LAST_PIP: u64 = 49;

/// Where the signal is at a time of day. Why: the face lights its lamp and counts down by it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Part {
    /// Nothing to hear: before the pips.
    Idle,
    /// A pip sounds.
    Pip,
    /// Between two pips.
    Gap,
    /// The ten seconds of silence before the mark.
    Silence,
    /// The long tone on the mark.
    Dash,
}

/// Gives the part of the signal at `t` seconds of the (local) day, with marks each hour or, `every_minute`, each minute.
pub fn part(t: f64, every_minute: bool) -> Part {
    let t = t.rem_euclid(86_400.0);
    let whole = t.floor();
    let (s, m) = (whole as u64 % 60, (whole as u64 / 60) % 60);
    let f = t - whole;
    // The minute that ends at the mark, and the minute that starts with it.
    let before = every_minute || m == 59;
    let on = every_minute || m == 0;
    if on && s == 0 && f < DASH_S {
        Part::Dash
    } else if before && (FIRST_PIP..=LAST_PIP).contains(&s) {
        if f < PIP_S { Part::Pip } else { Part::Gap }
    } else if before && s > LAST_PIP {
        Part::Silence
    } else {
        Part::Idle
    }
}

/// Gives the loudness of the tone at `t` (0 … 1): 1 in a pip or the tone, the ramps at their edges, else 0.
pub fn envelope(t: f64, every_minute: bool) -> f64 {
    let f = t.rem_euclid(1.0);
    let len = match part(t, every_minute) {
        Part::Pip => PIP_S,
        Part::Dash => DASH_S,
        _ => return 0.0,
    };
    (f / RAMP_S).min((len - f) / RAMP_S).clamp(0.0, 1.0)
}

/// Gives the sample at `t` seconds of the day. Why: one value, the same wherever it is made.
pub fn sample(t: f64, every_minute: bool) -> f64 {
    let e = envelope(t, every_minute);
    if e == 0.0 { return 0.0; }
    // The phase of the day's tone: the same at the same instant, whatever block it falls in.
    e * LEVEL * (std::f64::consts::TAU * HZ * t.rem_euclid(1.0)).sin()
}

/// Fills `out` from `t0` seconds of the day, `rate` samples a second. Why: the Tap's writer and the browser's worklet.
pub fn fill(t0: f64, rate: u32, every_minute: bool, out: &mut [f32]) {
    let dt = 1.0 / f64::from(rate.max(1));
    for (i, o) in out.iter_mut().enumerate() {
        *o = sample(t0 + i as f64 * dt, every_minute) as f32;
    }
}

/// Gives the seconds from `t` to the next mark (the next top of the hour or minute).
pub fn to_mark(t: f64, every_minute: bool) -> f64 {
    let period = if every_minute { 60.0 } else { 3600.0 };
    let r = period - t.rem_euclid(period);
    if r >= period { 0.0 } else { r }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pips_the_silence_and_the_tone_on_the_hour() {
        let h = 13.0 * 3600.0; // 13:00:00
        assert_eq!(part(h - 21.0, false), Part::Idle); // 12:59:39
        assert_eq!(part(h - 20.0, false), Part::Pip); // 12:59:40, 20 to go
        assert_eq!(part(h - 19.5, false), Part::Gap);
        assert_eq!(part(h - 11.0 + 0.1, false), Part::Pip); // 12:59:49, the last pip
        assert_eq!(part(h - 10.0, false), Part::Silence); // 12:59:50 … 59: silence
        assert_eq!(part(h - 0.01, false), Part::Silence);
        assert_eq!(part(h, false), Part::Dash); // 13:00:00: the tone, on the hour
        assert_eq!(part(h + 0.99, false), Part::Dash);
        assert_eq!(part(h + 1.0, false), Part::Idle);
        // Only the hour by default: nothing at the top of another minute.
        assert_eq!(part(h + 600.0, false), Part::Idle);
        assert_eq!(part(h + 600.0 - 15.0 + 0.1, false), Part::Idle);
        // Each minute.
        assert_eq!(part(h + 600.0, true), Part::Dash);
        assert_eq!(part(h + 600.0 - 15.0 + 0.1, true), Part::Pip);
        // Midnight: the tone at 00:00:00, the pips at 23:59:40.
        assert_eq!(part(0.0, false), Part::Dash);
        assert_eq!(part(86_400.0 - 20.0, false), Part::Pip);
        assert_eq!((to_mark(h - 20.0, false), to_mark(h + 1.0, true)), (20.0, 59.0));
    }

    #[test]
    fn ten_pips_one_second_of_tone_and_no_clicks() {
        let rate = 48_000u32;
        let h = 3600.0;
        let mut out = vec![0f32; rate as usize * 25];
        fill(h - 22.0, rate, false, &mut out);
        let loud = |a: &[f32]| a.iter().any(|v| v.abs() > 0.1);
        let pips = (0..22).filter(|s| loud(&out[*s * rate as usize..(*s * rate as usize) + (rate as usize) / 2])).count();
        assert_eq!(pips, 10, "ten pips");
        assert!(!loud(&out[12 * rate as usize..22 * rate as usize]), "ten seconds of silence");
        assert!(loud(&out[22 * rate as usize..22 * rate as usize + rate as usize / 2]), "the tone on the hour");
        let peak = out.iter().fold(0f32, |a, v| a.max(v.abs()));
        assert!((peak - LEVEL as f32).abs() < 0.01);
        // No step bigger than one sample of a full-level 1 kHz sine.
        let step = out.windows(2).map(|w| (w[1] - w[0]).abs()).fold(0f32, f32::max);
        assert!(step < 0.04, "a click: {step}");
    }
}
