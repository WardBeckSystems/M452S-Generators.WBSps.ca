// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The NRC (National Research Council Canada time service) time signal: the pips before the mark, ten seconds of silence, then the long tone on the mark.
//!
//! Why: the user asked for it (user, 2026-12-17: "in the timing module, I would like a NRC tone generator. how it
//! worked was at the top of the hour or at the next top of the minute a tone would beep 20..10 then ten seconds of
//! silence then a TONE on the hour. This should be on by default for the hour", "this can be wasm", "then there can
//! be an MXL flow of it", "and a MUTE to local speakers").
//!
//! - The mark: the top of each hour (the default), or of each minute.
//! - In the minute before the mark, a pip at seconds 40 … 49 (20 … 11 seconds to go), PIP_SECONDS long.
//! - Seconds 50 … 59: silence.
//! - On the mark (second 0): the long tone, DASH_SECONDS long. Its start is the mark.
//! - The ten pips at PIP_HERTZ (785 hertz), the tone on the mark at DASH_HERTZ (A5, 880 hertz), both at LEVEL, each with
//!   RAMP_SECONDS edges (no clicks). Why two pitches: the user, 2026-12-20: "there 10 tones before and 1 after are
//!   different pitches 785hz for the 10 and then whatever frequency A5 is".
//!
//! Each sample is a function of its time of day only, so the Tap's MXL (Media eXchange Layer) flow (LTC.WBSps.ca nrc.rs) and the browser's
//! speakers (Ward-Beck-Plugin-Core web-dsp, WebAssembly) make the same signal from the same code.

/// The pitch of the ten pips before the mark, hertz.
pub const PIP_HERTZ: f64 = 785.0;
/// The pitch of the long tone on the mark, hertz: A5 (the A above concert A).
pub const DASH_HERTZ: f64 = 880.0;
/// The level of the tone, linear (−12 dBFS). Why: loud enough to hear, room under full scale.
pub const LEVEL: f64 = 0.25;
/// The length of each pip, seconds.
pub const PIP_SECONDS: f64 = 0.3;
/// The length of the tone on the mark, seconds.
pub const DASH_SECONDS: f64 = 1.0;
/// The rise and the fall of each pip and of the tone, seconds.
pub const RAMP_SECONDS: f64 = 0.003;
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

/// Gives the part of the signal at `time_of_day` seconds of the (local) day, with marks each hour or, `every_minute`, each minute.
pub fn part(time_of_day: f64, every_minute: bool) -> Part {
    let time_of_day = time_of_day.rem_euclid(86_400.0);
    let whole = time_of_day.floor();
    let (second, minute) = (whole as u64 % 60, (whole as u64 / 60) % 60);
    let fraction = time_of_day - whole;
    // The minute that ends at the mark, and the minute that starts with it.
    let before = every_minute || minute == 59;
    let on = every_minute || minute == 0;
    if on && second == 0 && fraction < DASH_SECONDS {
        Part::Dash
    } else if before && (FIRST_PIP..=LAST_PIP).contains(&second) {
        if fraction < PIP_SECONDS { Part::Pip } else { Part::Gap }
    } else if before && second > LAST_PIP {
        Part::Silence
    } else {
        Part::Idle
    }
}

/// Gives the loudness of the tone at `time_of_day` (0 … 1): 1 in a pip or the tone, the ramps at their edges, else 0.
pub fn envelope(time_of_day: f64, every_minute: bool) -> f64 {
    let fraction = time_of_day.rem_euclid(1.0);
    let length = match part(time_of_day, every_minute) {
        Part::Pip => PIP_SECONDS,
        Part::Dash => DASH_SECONDS,
        _ => return 0.0,
    };
    (fraction / RAMP_SECONDS).min((length - fraction) / RAMP_SECONDS).clamp(0.0, 1.0)
}

/// Gives the sample at `time_of_day` seconds of the day. Why: one value, the same wherever it is made.
pub fn sample(time_of_day: f64, every_minute: bool) -> f64 {
    let loudness = envelope(time_of_day, every_minute);
    if loudness == 0.0 { return 0.0; }
    let hertz = if part(time_of_day, every_minute) == Part::Dash { DASH_HERTZ } else { PIP_HERTZ };
    // The phase from the start of the second: the same at the same instant, whatever block it falls in (each pip and the
    // tone start on a whole second, so each starts at phase zero).
    loudness * LEVEL * (std::f64::consts::TAU * hertz * time_of_day.rem_euclid(1.0)).sin()
}

/// Fills `out` from `start_time` seconds of the day, `rate` samples a second. Why: the Tap's writer and the browser's worklet.
pub fn fill(start_time: f64, rate: u32, every_minute: bool, out: &mut [f32]) {
    let sample_period = 1.0 / f64::from(rate.max(1));
    for (sample_index, output) in out.iter_mut().enumerate() {
        *output = sample(start_time + sample_index as f64 * sample_period, every_minute) as f32;
    }
}

/// Gives the seconds from `time_of_day` to the next mark (the next top of the hour or minute).
pub fn to_mark(time_of_day: f64, every_minute: bool) -> f64 {
    let period = if every_minute { 60.0 } else { 3600.0 };
    let remaining = period - time_of_day.rem_euclid(period);
    if remaining >= period { 0.0 } else { remaining }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_pips_the_silence_and_the_tone_on_the_hour() {
        let hour_mark = 13.0 * 3600.0; // 13:00:00
        assert_eq!(part(hour_mark - 21.0, false), Part::Idle); // 12:59:39
        assert_eq!(part(hour_mark - 20.0, false), Part::Pip); // 12:59:40, 20 to go
        assert_eq!(part(hour_mark - 19.5, false), Part::Gap);
        assert_eq!(part(hour_mark - 11.0 + 0.1, false), Part::Pip); // 12:59:49, the last pip
        assert_eq!(part(hour_mark - 10.0, false), Part::Silence); // 12:59:50 … 59: silence
        assert_eq!(part(hour_mark - 0.01, false), Part::Silence);
        assert_eq!(part(hour_mark, false), Part::Dash); // 13:00:00: the tone, on the hour
        assert_eq!(part(hour_mark + 0.99, false), Part::Dash);
        assert_eq!(part(hour_mark + 1.0, false), Part::Idle);
        // Only the hour by default: nothing at the top of another minute.
        assert_eq!(part(hour_mark + 600.0, false), Part::Idle);
        assert_eq!(part(hour_mark + 600.0 - 15.0 + 0.1, false), Part::Idle);
        // Each minute.
        assert_eq!(part(hour_mark + 600.0, true), Part::Dash);
        assert_eq!(part(hour_mark + 600.0 - 15.0 + 0.1, true), Part::Pip);
        // Midnight: the tone at 00:00:00, the pips at 23:59:40.
        assert_eq!(part(0.0, false), Part::Dash);
        assert_eq!(part(86_400.0 - 20.0, false), Part::Pip);
        assert_eq!((to_mark(hour_mark - 20.0, false), to_mark(hour_mark + 1.0, true)), (20.0, 59.0));
    }

    #[test]
    fn ten_pips_one_second_of_tone_and_no_clicks() {
        let rate = 48_000u32;
        let hour_mark = 3600.0;
        let mut out = vec![0f32; rate as usize * 25];
        fill(hour_mark - 22.0, rate, false, &mut out);
        let loud = |samples: &[f32]| samples.iter().any(|sample| sample.abs() > 0.1);
        let pips = (0..22).filter(|second| loud(&out[*second * rate as usize..(*second * rate as usize) + (rate as usize) / 2])).count();
        assert_eq!(pips, 10, "ten pips");
        assert!(!loud(&out[12 * rate as usize..22 * rate as usize]), "ten seconds of silence");
        assert!(loud(&out[22 * rate as usize..22 * rate as usize + rate as usize / 2]), "the tone on the hour");
        let peak = out.iter().fold(0f32, |largest, sample| largest.max(sample.abs()));
        assert!((peak - LEVEL as f32).abs() < 0.01);
        // No step bigger than one sample of a full-level 1 kilohertz sine.
        let step = out.windows(2).map(|pair| (pair[1] - pair[0]).abs()).fold(0f32, f32::max);
        assert!(step < 0.04, "a click: {step}");
    }

    #[test]
    fn the_pips_at_785_hertz_and_the_tone_on_the_mark_at_a5() {
        let rate = 48_000u32;
        // Rising zero crossings in a quarter second, times four: the pitch to within four hertz.
        let pitch = |start_time: f64| {
            let mut out = vec![0f32; rate as usize / 4];
            fill(start_time, rate, false, &mut out);
            out.windows(2).filter(|pair| pair[0] <= 0.0 && pair[1] > 0.0).count() * 4
        };
        let hour_mark = 7.0 * 3600.0;
        assert!(pitch(hour_mark - 20.0).abs_diff(785) <= 4, "pip: {}", pitch(hour_mark - 20.0));
        assert!(pitch(hour_mark - 11.0).abs_diff(785) <= 4, "last pip: {}", pitch(hour_mark - 11.0));
        assert!(pitch(hour_mark).abs_diff(880) <= 4, "tone on the mark: {}", pitch(hour_mark));
    }
}
