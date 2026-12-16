// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The Shepard tone as two diagonals: eight channels, one voice on each, one octave between neighbours.
//!
//! - ASCENDING: each voice climbs from `LOW_HZ` through eight octaves. Its level climbs with its pitch, by `SPAN_DB`.
//! - DESCENDING: the exact mirror in time. Pitch and level go down together.
//! - A voice at the end of its path fades in the last octave (`TOP_FADE`) and starts again at the other end. The other
//!   seven voices hide that, so the tone seems to climb (or fall) for ever.
//!
//! On eight bars the levels are one diagonal, and the diagonal moves along the channels.
//!
//! The place of each voice comes from an absolute sample index ([`Shepard::set_position`], from TAI). The phase is the
//! sum of the frequency, so a change of speed or level gives no click.
//!
//! Why a separate file: the signal has its own law of pitch and level. Used by: the Tap's two Shepard flows.

use std::f64::consts::PI;

/// The voices, one for each channel. Why: one octave for each channel of an 8-channel flow.
pub const VOICES: usize = 8;
/// The lowest pitch. Why: eight octaves above it is 10 240 Hz, in the range of each loudspeaker and each ear.
pub const LOW_HZ: f64 = 40.0;
/// The level that a voice gains on its way up. Why: the eight bars then draw a clear diagonal.
pub const SPAN_DB: f64 = 35.0;
/// The part of the path, at the high end, in which a voice fades (one octave of eight). Why: no voice stops suddenly.
pub const TOP_FADE: f64 = 1.0 / VOICES as f64;
/// The part of the path, at the low end, in which a voice fades. Why: it is already `SPAN_DB` down, so it is short.
pub const LOW_FADE: f64 = TOP_FADE / 4.0;
/// The range of the level of the loudest voice, dBFS. Why: the API and the face use the same limits.
pub const LEVEL_RANGE: (f64, f64) = (-60.0, 0.0);
/// The range of the time of one octave, seconds. Why: as for the level.
pub const OCTAVE_S_RANGE: (f64, f64) = (0.5, 60.0);
/// The time constant of a level change, seconds. Why: a step of the knob gives no click.
const SMOOTH_S: f64 = 0.02;

/// The way that the tone seems to go. Why: there is one generator for each.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Direction {
    Up,
    Down,
}

/// Gives the pitch at `place` (0 = low end, 1 = high end). Why: equal times give equal musical intervals.
pub fn pitch_hz(place: f64) -> f64 {
    LOW_HZ * (place * VOICES as f64).exp2()
}

/// Gives the gain at `place`, where 1.0 is the level set. It climbs in dB with the pitch; each end has a fade.
/// Why: the level and the pitch go together, and a voice comes and goes without a click.
pub fn gain(place: f64) -> f64 {
    let climb = (place / (1.0 - TOP_FADE)).min(1.0);
    let edge = (place / LOW_FADE).min((1.0 - place) / TOP_FADE).clamp(0.0, 1.0);
    10f64.powf((climb - 1.0) * SPAN_DB / 20.0) * (0.5 - 0.5 * (PI * edge).cos())
}

/// The generator of one direction. Why: each Shepard flow owns one.
pub struct Shepard {
    rate: f64,
    direction: Direction,
    /// The time on the path, 0 … 1, of voice 1. The other voices are each 1/8 further.
    time: f64,
    phase: [f64; VOICES],
    octave_s: f64,
    /// The amplitude now and the amplitude set.
    amp: f64,
    want: f64,
}

impl Shepard {
    /// Makes the generator. Why: the flow's rate and direction do not change.
    pub fn new(rate: u32, direction: Direction, level_dbfs: f64, octave_s: f64) -> Self {
        let mut s = Shepard { rate: rate.max(1) as f64, direction, time: 0.0, phase: [0.0; VOICES], octave_s: 1.0, amp: 0.0, want: 0.0 };
        s.set(level_dbfs, octave_s);
        s.amp = s.want;
        s
    }

    /// Sets the level of the loudest voice (dBFS) and the time of one octave (seconds). Why: the LEVEL and SPEED knobs.
    pub fn set(&mut self, level_dbfs: f64, octave_s: f64) {
        self.want = 10f64.powf(level_dbfs.clamp(LEVEL_RANGE.0, LEVEL_RANGE.1) / 20.0);
        self.octave_s = octave_s.clamp(OCTAVE_S_RANGE.0, OCTAVE_S_RANGE.1);
    }

    /// Sets the absolute sample index of the next sample. Why: two Taps on the same TAI play the same place.
    pub fn set_position(&mut self, index: u64) {
        self.time = (index as f64 / (self.rate * self.octave_s * VOICES as f64)).fract();
    }

    /// Gives the place (0 = low, 1 = high) of voice `ch` now. Why: the tests and the fill use one law.
    pub fn place(&self, ch: usize) -> f64 {
        let t = (self.time + ch as f64 / VOICES as f64).fract();
        // Down is the mirror: on the bars the one diagonal climbs to the right and the other falls to the right.
        match self.direction {
            Direction::Up => t,
            Direction::Down => 1.0 - t,
        }
    }

    /// Fills `out[ch]` for each voice (at most `VOICES`). Why: the flow writes planar blocks.
    pub fn fill(&mut self, out: &mut [Vec<f64>]) {
        let frames = out.iter().map(|c| c.len()).min().unwrap_or(0);
        let step = 1.0 / (self.rate * self.octave_s * VOICES as f64);
        let smooth = 1.0 - (-1.0 / (SMOOTH_S * self.rate)).exp();
        for i in 0..frames {
            self.amp += (self.want - self.amp) * smooth;
            for (ch, buf) in out.iter_mut().enumerate().take(VOICES) {
                let place = self.place(ch);
                buf[i] = self.amp * gain(place) * (2.0 * PI * self.phase[ch]).sin();
                self.phase[ch] = (self.phase[ch] + pitch_hz(place) / self.rate).fract();
            }
            self.time = (self.time + step).fract();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48000;

    /// Plays `seconds` from `at` seconds. Why: the tests hear the generator as a flow does.
    fn play(direction: Direction, at: f64, seconds: f64) -> Vec<Vec<f64>> {
        let mut g = Shepard::new(RATE, direction, -12.0, 5.0);
        g.set_position((at * RATE as f64) as u64);
        let mut out = vec![vec![0.0; (seconds * RATE as f64) as usize]; VOICES];
        g.fill(&mut out);
        out
    }

    /// Gives the frequency from the rising zero crossings. Why: the tests measure the sound, not the law.
    fn measured_hz(x: &[f64]) -> f64 {
        x.windows(2).filter(|w| w[0] < 0.0 && w[1] >= 0.0).count() as f64 * RATE as f64 / x.len() as f64
    }

    /// Gives the peak level in dBFS. Why: as above.
    fn peak_db(x: &[f64]) -> f64 {
        20.0 * x.iter().fold(0.0f64, |m, v| m.max(v.abs())).log10()
    }

    /// Ascending: each voice that is not in a fade gains pitch and level. Descending: each loses both.
    #[test]
    fn pitch_and_level_go_together() {
        for (direction, sign) in [(Direction::Up, 1.0), (Direction::Down, -1.0)] {
            let (a, b) = (play(direction, 1.0, 0.25), play(direction, 3.5, 0.25));
            let clear = (0..VOICES).filter(|&ch| {
                let p = |at: f64| { let mut g = Shepard::new(RATE, direction, -12.0, 5.0); g.set_position((at * RATE as f64) as u64); g.place(ch) };
                [1.0, 3.75].iter().all(|&t| p(t) > LOW_FADE && p(t) < 1.0 - TOP_FADE)
            });
            let mut n = 0;
            for ch in clear {
                let (hz, db) = (measured_hz(&b[ch]) / measured_hz(&a[ch]), peak_db(&b[ch]) - peak_db(&a[ch]));
                // 2.5 s at 5 s for each octave: half an octave, and 2.5 dB (35 dB in seven octaves).
                assert!((hz.log2() * sign - 0.5).abs() < 0.12, "{direction:?} ch{} pitch x{hz}", ch + 1);
                assert!((db * sign - 2.5).abs() < 0.3, "{direction:?} ch{} level {db} dB", ch + 1);
                n += 1;
            }
            assert!(n >= 5, "{n} voices looked at");
        }
    }

    /// After the time of one octave the sound is the same, one channel over. Why: this is what makes it endless.
    #[test]
    fn one_octave_later_each_channel_is_its_neighbour() {
        for direction in [Direction::Up, Direction::Down] {
            let (mut a, mut b) = (Shepard::new(RATE, direction, -12.0, 5.0), Shepard::new(RATE, direction, -12.0, 5.0));
            a.set_position(RATE as u64);
            b.set_position(6 * RATE as u64);
            for ch in 0..VOICES {
                assert!((b.place(ch) - a.place((ch + 1) % VOICES)).abs() < 1e-9, "{direction:?} ch{}", ch + 1);
            }
        }
    }

    /// The loudest voice is at the level set, the sum of the levels stays even, and no sample jumps at a wrap.
    #[test]
    fn level_is_steady_and_the_wrap_is_silent() {
        for direction in [Direction::Up, Direction::Down] {
            let out = play(direction, 0.0, 40.0);
            let power = |from: usize| out.iter().map(|c| c[from..from + 24000].iter().map(|x| x * x).sum::<f64>()).sum::<f64>();
            let p: Vec<f64> = (0..79).map(|k| 10.0 * power(k * 24000).log10()).collect();
            let (lo, hi) = p.iter().fold((f64::MAX, f64::MIN), |(l, h), &x| (l.min(x), h.max(x)));
            assert!(hi - lo < 3.0, "{direction:?} the whole moves {} dB", hi - lo);
            for (ch, c) in out.iter().enumerate() {
                assert!((peak_db(c) + 12.0).abs() < 0.2, "{direction:?} ch{} peak {}", ch + 1, peak_db(c));
            }
        }
        assert!(gain(0.0) < 1e-9 && gain(1.0) < 1e-9);
    }
}
