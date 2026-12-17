// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The M452S Bit Spitter, sample by sample: the source (sweep, tone, pink / white / brown noise, walking 1s, PRBS-15,
//! min/max, a looped file), the channel B buttons, then a fault on the AES3 line.
//!
//! Why a separate file: one AES pair of the Bit Spitter is one job. spitter8.rs puts pairs side by side. The browser
//! runs the same synth (web/sources/spitter-synth.ts): keep the two the same.
//!
//! Used by: spitter8.rs (each pair), the Tap's Bit Buddy (M452S) flow.

use std::f64::consts::PI;
use std::sync::Arc;

/// 2π. Why: each phase step.
const TWO_PI: f64 = 2.0 * PI;
/// The length of one 20 Hz → 20 kHz sweep (seconds). Why: the sweep repeats at this period.
pub const SWEEP_S: f64 = 10.0;

/// A looped file: interleaved stereo f32 at `rate`.
///
/// Why: the XTM EXTRAS SOURCE can be a WAV or MP3 that the Tap decodes; the synth plays it on a loop.
#[derive(Clone)]
pub struct SpitterFile {
    /// Stereo samples, left and right in turn.
    pub pcm: Arc<Vec<f32>>,
    /// The sample rate of the file (Hz).
    pub rate: f64,
}

/// The settings of one Bit Spitter pair, as the panel sets them.
///
/// Why: the Tap makes a `SpitterSynth` from these settings for each pair.
#[derive(Clone)]
pub struct SpitterParams {
    /// sweep (rising) | sweepdown (falling) | sweeplin (linear) | tone | pink | white | brown | walk1s | prbs | minmax | file
    pub pattern: String,
    /// dBFS; None = OFF.
    pub level: Option<f64>,
    /// The TONE frequency (Hz).
    pub tone: f64,
    /// Channel B goes on and off every half second.
    pub cycle: bool,
    /// Channel B is out of phase (180°).
    pub invert: bool,
    /// Channel B is muted.
    pub b_off: bool,
    /// EXT with no reference: the clock stopped.
    pub muted: bool,
    /// clean | noise | badeq | jitter | drop | slip | biphase | noclock
    pub fault: String,
    /// The audio that the pattern `file` plays on a loop.
    pub file: Option<SpitterFile>,
    /// The linear sweep's START and STOP (Hz) and TIME (s): `sweeplin` only (XTM.WBSps.ca#145, the M412 mode).
    /// STOP under START sweeps down.
    pub lin: LinSweep,
}

/// The linear sweep's START, STOP (Hz) and TIME (s).
///
/// Why: a linear sweep spends the same time in every hertz, for a few high frequency response measurements
/// (DSP Modules Audit 2026-12-13, 2026|59, item 3.8; the M412 Selectable Frequency Oscillator's sweep mode).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LinSweep {
    /// START (Hz).
    pub start_hz: f64,
    /// STOP (Hz).
    pub stop_hz: f64,
    /// TIME of one sweep (s).
    pub time_s: f64,
}

impl Default for LinSweep {
    /// 20 Hz → 20 kHz in SWEEP_S. Why: the same band and period as the log sweep.
    fn default() -> Self {
        LinSweep { start_hz: 20.0, stop_hz: 20000.0, time_s: SWEEP_S }
    }
}

impl LinSweep {
    /// Gives the frequency at `t` seconds (the sweep repeats each TIME). Why: f rises by the same hertz each second.
    pub fn freq(&self, t: f64) -> f64 {
        let time = self.time_s.max(0.1);
        self.start_hz + (self.stop_hz - self.start_hz) * ((t % time) / time)
    }
}

impl Default for SpitterParams {
    /// The panel's start: sweep at −20 dBFS, 1 kHz, clean. Why: a new pair starts with a signal that shows on a meter.
    fn default() -> Self {
        SpitterParams {
            pattern: "sweep".into(), level: Some(-20.0), tone: 1000.0, cycle: false, invert: false,
            b_off: false, muted: false, fault: "clean".into(), file: None, lin: LinSweep::default(),
        }
    }
}

/// The synth of one Bit Spitter pair: the source, channel B and the line fault, one stereo frame at a time.
///
/// Why: the Tap's Bit Spitter flows and the SET's banks play it. The state continues across blocks.
pub struct SpitterSynth {
    p: SpitterParams,
    sr: f64,
    t: u64,
    phase: f64,
    lfsr: u32,
    seed: u32,
    pink: [f64; 7],
    brown: f64,
    file_pos: f64,
    lp: (f64, f64),
    event_in: i64,
    event_left: i64,
    last: (f64, f64),
    dl: [f64; 256],
    dr: [f64; 256],
    dw: usize,
}

impl SpitterSynth {
    /// Makes a synth with the settings `p` at `sample_rate`. Why: a pair starts again when its settings change.
    pub fn new(p: SpitterParams, sample_rate: f64) -> Self {
        SpitterSynth {
            p, sr: sample_rate, t: 0, phase: 0.0, lfsr: 0x7ace, seed: 0x2545f491, pink: [0.0; 7], brown: 0.0,
            file_pos: 0.0, lp: (0.0, 0.0), event_in: (sample_rate * 0.5) as i64, event_left: 0, last: (0.0, 0.0),
            dl: [0.0; 256], dr: [0.0; 256], dw: 0,
        }
    }

    /// Gives a random number in 0 … 1 (xorshift32). Why: the noises and the faults; the same generator as the browser.
    fn rnd(&mut self) -> f64 {
        let mut x = self.seed;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.seed = x;
        x as f64 / 4294967296.0
    }
    /// Gives a random number in a … b. Why: the random gaps and lengths of fault events.
    fn between(&mut self, a: f64, b: f64) -> f64 {
        a + (b - a) * self.rnd()
    }

    /// Gives the next frame of the source (before channel B and the fault). Why: `next` adds the rest.
    fn source(&mut self) -> (f64, f64) {
        let amp = self.p.level.map(|l| 10f64.powf(l / 20.0)).unwrap_or(0.0);
        let sr = self.sr;
        let v = match self.p.pattern.as_str() {
            "tone" => {
                let v = amp * self.phase.sin();
                self.phase = (self.phase + TWO_PI * self.p.tone / sr) % TWO_PI;
                v
            }
            "sweep" | "sweepdown" => {
                // 20 Hz → 20 kHz, logarithmic, each SWEEP_S seconds. sweepdown is the same, falling: 20 kHz → 20 Hz
                // (user, 2026-12-12: "an ASSENDING tone … so we can offer both").
                let t = (self.t as f64 / sr) % SWEEP_S;
                let up = if self.p.pattern == "sweep" { t / SWEEP_S } else { 1.0 - t / SWEEP_S };
                let f = 20.0 * 1000f64.powf(up);
                let v = amp * self.phase.sin();
                self.phase = (self.phase + TWO_PI * f / sr) % TWO_PI;
                v
            }
            "sweeplin" => {
                // START → STOP, linear: the same hertz added each second (XTM.WBSps.ca#145).
                let f = self.p.lin.freq(self.t as f64 / sr);
                let v = amp * self.phase.sin();
                self.phase = (self.phase + TWO_PI * f / sr) % TWO_PI;
                v
            }
            "white" => amp * (self.rnd() * 2.0 - 1.0),
            "pink" => {
                let w = self.rnd() * 2.0 - 1.0;
                let b = &mut self.pink;
                b[0] = 0.99886 * b[0] + w * 0.0555179;
                b[1] = 0.99332 * b[1] + w * 0.0750759;
                b[2] = 0.969 * b[2] + w * 0.153852;
                b[3] = 0.8665 * b[3] + w * 0.3104856;
                b[4] = 0.55 * b[4] + w * 0.5329522;
                b[5] = -0.7616 * b[5] - w * 0.016898;
                let v = amp * 0.11 * (b.iter().sum::<f64>() + w * 0.5362);
                b[6] = w * 0.115926;
                v
            }
            "brown" => {
                let w = self.rnd() * 2.0 - 1.0;
                self.brown = (self.brown + 0.02 * w) / 1.02;
                amp * self.brown * 3.5
            }
            "walk1s" => {
                let bit = (self.t as f64 / sr).floor() as i32 % 10;
                let v = 2f64.powi(-(bit + 1)) * if self.phase.sin() >= 0.0 { 1.0 } else { -1.0 };
                self.phase = (self.phase + TWO_PI * 1000.0 / sr) % TWO_PI;
                v
            }
            "minmax" => {
                let v = if self.phase < PI { 0.95 } else { -0.95 };
                self.phase = (self.phase + TWO_PI * 60.0 / sr) % TWO_PI;
                v
            }
            "file" => {
                let Some(f) = &self.p.file else { return (0.0, 0.0) };
                let frames = f.pcm.len() / 2;
                if frames == 0 {
                    return (0.0, 0.0);
                }
                let i = self.file_pos as usize % frames;
                self.file_pos = (self.file_pos + f.rate / sr) % frames as f64;
                return (amp * f.pcm[2 * i] as f64, amp * f.pcm[2 * i + 1] as f64);
            }
            _ => {
                let bit = (self.lfsr ^ (self.lfsr >> 1)) & 1;
                self.lfsr = (self.lfsr >> 1) | (bit << 14);
                if bit != 0 { 0.35 } else { -0.35 }
            }
        };
        (v, v)
    }

    /// Gives the next stereo frame: the source, then channel B (off, invert, cycle), the mute, and the line fault.
    ///
    /// Why: the callers take one frame at a time into their rings.
    pub fn next(&mut self) -> (f64, f64) {
        let (a, mut b) = self.source();
        let mut a = a;
        if self.p.b_off {
            b = 0.0;
        } else {
            if self.p.invert {
                b = -b;
            }
            if self.p.cycle && (self.t as f64 / (self.sr * 0.52)).floor() as u64 % 2 == 1 {
                b = 0.0;
            }
        }
        if self.p.muted {
            a = 0.0;
            b = 0.0;
        }
        self.t += 1;
        self.fault(a, b)
    }

    /// Puts the selected AES3 line fault on a frame (noise, bad EQ, jitter, dropouts, slips, biphase errors, no clock).
    ///
    /// Why: LINE FAULT lets a receiver and its meters show what a bad line sounds like. Events come at random gaps.
    fn fault(&mut self, mut l: f64, mut r: f64) -> (f64, f64) {
        let sr = self.sr;
        let mut in_event = false;
        if self.event_left > 0 {
            self.event_left -= 1;
            in_event = true;
        } else {
            self.event_in -= 1;
            if self.event_in <= 0 {
                let (gap, len) = match self.p.fault.as_str() {
                    "drop" => ((0.5, 3.0), (0.02, 0.3)),
                    "badeq" => ((0.7, 2.5), (0.01, 0.06)),
                    "biphase" => ((0.2, 1.5), (0.003, 0.025)),
                    "slip" => ((0.3, 1.2), (0.0, 0.0)),
                    _ => ((1.0, 1.0), (0.0, 0.0)),
                };
                self.event_in = (sr * self.between(gap.0, gap.1)).round() as i64;
                self.event_left = ((sr * self.between(len.0, len.1)).round() as i64).max(1);
                in_event = true;
            }
        }
        let fault = self.p.fault.clone();
        match fault.as_str() {
            "noise" => {
                l += (self.rnd() * 2.0 - 1.0) * 0.003;
                r += (self.rnd() * 2.0 - 1.0) * 0.003;
                if self.rnd() < 0.0002 {
                    l = self.err();
                }
                if self.rnd() < 0.0002 {
                    r = self.err();
                }
            }
            "badeq" => {
                let a = 1.0 - (-TWO_PI * 2500.0 / sr).exp();
                self.lp.0 += a * (l - self.lp.0);
                self.lp.1 += a * (r - self.lp.1);
                l = self.lp.0;
                r = self.lp.1;
                if in_event && self.rnd() < 0.08 {
                    l = self.err();
                    r = self.err();
                }
            }
            "jitter" => {
                self.dl[self.dw] = l;
                self.dr[self.dw] = r;
                let s = self.t as f64 / sr;
                let d = 24.0 + 10.0 * (TWO_PI * 5.3 * s).sin() + 6.0 * (TWO_PI * 0.37 * s).sin();
                let pos = (self.dw as f64 - d + 256.0) % 256.0;
                let i0 = pos.floor() as usize % 256;
                let fr = pos - pos.floor();
                let i1 = (i0 + 1) % 256;
                l = self.dl[i0] * (1.0 - fr) + self.dl[i1] * fr;
                r = self.dr[i0] * (1.0 - fr) + self.dr[i1] * fr;
                self.dw = (self.dw + 1) % 256;
            }
            "drop" if in_event => {
                l = 0.0;
                r = 0.0;
            }
            "slip" if in_event => {
                (l, r) = self.last;
            }
            "biphase" if in_event && self.rnd() < 0.4 => {
                l = self.err();
                r = self.err();
            }
            "noclock" => {
                l = 0.0;
                r = 0.0;
            }
            _ => {}
        }
        self.last = (l, r);
        (l, r)
    }

    /// Gives a random wrong sample (±0.2 … 0.9). Why: a bit error on the line.
    fn err(&mut self) -> f64 {
        let s = if self.rnd() < 0.5 { -1.0 } else { 1.0 };
        s * self.between(0.2, 0.9)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(p: SpitterParams, n: usize) -> Vec<(f64, f64)> {
        let mut s = SpitterSynth::new(p, 48000.0);
        (0..n).map(|_| s.next()).collect()
    }

    #[test]
    fn tone_level_and_channel_b() {
        let p = SpitterParams { pattern: "tone".into(), level: Some(-20.0), invert: true, ..Default::default() };
        let out = run(p, 4800);
        let peak = out.iter().map(|f| f.0.abs()).fold(0.0, f64::max);
        assert!((peak - 0.1).abs() < 0.002, "peak {peak}");
        assert!(out.iter().all(|(a, b)| (a + b).abs() < 1e-12), "B is A inverted");
    }

    #[test]
    fn noises_are_bounded_and_live() {
        for pat in ["pink", "white", "brown"] {
            let out = run(SpitterParams { pattern: pat.into(), level: Some(0.0), ..Default::default() }, 48000);
            let rms = (out.iter().map(|f| f.0 * f.0).sum::<f64>() / out.len() as f64).sqrt();
            assert!(rms > 0.05 && out.iter().all(|f| f.0.abs() <= 1.5), "{pat} rms {rms}");
        }
    }

    #[test]
    fn sweep_is_the_default_and_climbs() {
        assert_eq!(SpitterParams::default().pattern, "sweep");
        let mut s = SpitterSynth::new(SpitterParams { level: Some(-20.0), ..Default::default() }, 48000.0);
        // The zero crossings in the first and the last 100 ms of a sweep: low frequency, then high frequency.
        let mut count = |n: usize, s: &mut SpitterSynth| { let mut z = 0; let mut last = 0.0; for _ in 0..n { let (l, _) = s.next(); if (l >= 0.0) != (last >= 0.0) { z += 1; } last = l; } z };
        let lo = count(4800, &mut s);
        for _ in 0..(48000 * 9 + 38400) { s.next(); }
        let hi = count(4800, &mut s);
        assert!(lo < 20 && hi > 1000, "lo {lo} hi {hi}");
    }

    #[test]
    fn sweepdown_falls() {
        let mut s = SpitterSynth::new(SpitterParams { pattern: "sweepdown".into(), level: Some(-20.0), ..Default::default() }, 48000.0);
        let mut count = |n: usize, s: &mut SpitterSynth| { let mut z = 0; let mut last = 0.0; for _ in 0..n { let (l, _) = s.next(); if (l >= 0.0) != (last >= 0.0) { z += 1; } last = l; } z };
        let hi = count(4800, &mut s);
        for _ in 0..(48000 * 9 + 38400) { s.next(); }
        let lo = count(4800, &mut s);
        assert!(hi > 1000 && lo < 20, "hi {hi} lo {lo}");
    }

    /// The zero crossings in each 100 ms window of `secs` seconds. Why: a sine of f Hz crosses zero 2f times a second.
    fn crossings(s: &mut SpitterSynth, secs: usize) -> Vec<f64> {
        let mut out = Vec::new();
        let mut last = 0.0;
        for _ in 0..secs * 10 {
            let mut z = 0;
            for _ in 0..4800 {
                let (l, _) = s.next();
                if (l >= 0.0) != (last >= 0.0) { z += 1; }
                last = l;
            }
            out.push(z as f64);
        }
        out
    }

    #[test]
    fn sweeplin_zero_crossing_rate_rises_linearly() {
        // The done-when of XTM.WBSps.ca#145: 20 Hz → 20 kHz in 10 s. The crossings per 100 ms window go up by the
        // same step each window (a straight line), against the log sweep, whose steps grow.
        let mut s = SpitterSynth::new(SpitterParams { pattern: "sweeplin".into(), level: Some(-20.0), ..Default::default() }, 48000.0);
        let z = crossings(&mut s, 10);
        // The fit: n window, expected 2 × mean frequency of the window × 0.1 s.
        let lin = LinSweep::default();
        for (n, got) in z.iter().enumerate() {
            let want = 2.0 * lin.freq((n as f64 + 0.5) * 0.1) * 0.1;
            assert!((got - want).abs() <= 2.0 + want * 0.005, "window {n}: {got} crossings, want {want}");
        }
        // Equal steps: the second difference is near zero all the way (a log sweep's is not).
        let steps: Vec<f64> = z.windows(2).map(|w| w[1] - w[0]).collect();
        let mean = steps.iter().sum::<f64>() / steps.len() as f64;
        assert!((mean - 39.96).abs() < 0.5, "the step per window {mean} (1998 Hz/s × 0.1 s × 2 crossings × 0.1 s)");
        assert!(steps.iter().all(|d| (d - mean).abs() <= 4.0), "linear: every step about {mean}: {steps:?}");
        let mut log = SpitterSynth::new(SpitterParams { level: Some(-20.0), ..Default::default() }, 48000.0);
        let zl = crossings(&mut log, 10);
        let (first, last) = (zl[2] - zl[1], zl[98] - zl[97]);
        assert!(last > 20.0 * first.max(1.0), "the log sweep's steps grow ({first} then {last}): the lin sweep is not the log one");
    }

    #[test]
    fn sweeplin_start_stop_time() {
        // START 1 kHz, STOP 2 kHz, TIME 1 s: 200 crossings in the first 100 ms (about 1.05 kHz), about 390 in the last;
        // then it starts again. STOP under START sweeps down.
        let lin = LinSweep { start_hz: 1000.0, stop_hz: 2000.0, time_s: 1.0 };
        let mut s = SpitterSynth::new(SpitterParams { pattern: "sweeplin".into(), level: Some(0.0), lin, ..Default::default() }, 48000.0);
        let z = crossings(&mut s, 2);
        assert!((z[0] - 210.0).abs() <= 3.0 && (z[9] - 390.0).abs() <= 3.0 && (z[10] - 210.0).abs() <= 3.0, "{z:?}");
        let down = LinSweep { start_hz: 2000.0, stop_hz: 1000.0, time_s: 1.0 };
        let mut s = SpitterSynth::new(SpitterParams { pattern: "sweeplin".into(), level: Some(0.0), lin: down, ..Default::default() }, 48000.0);
        let z = crossings(&mut s, 1);
        assert!((z[0] - 390.0).abs() <= 3.0 && (z[9] - 210.0).abs() <= 3.0, "{z:?}");
    }

    #[test]
    fn faults() {
        let base = SpitterParams { pattern: "tone".into(), level: Some(-20.0), ..Default::default() };
        let out = run(SpitterParams { fault: "noclock".into(), ..base.clone() }, 1000);
        assert!(out.iter().all(|f| *f == (0.0, 0.0)));
        let out = run(SpitterParams { fault: "drop".into(), ..base.clone() }, 48000 * 4);
        assert!(out.windows(480).any(|w| w.iter().all(|f| *f == (0.0, 0.0))), "a dropout");
        let out = run(SpitterParams { fault: "biphase".into(), ..base }, 48000 * 3);
        assert!(out.iter().any(|f| f.0.abs() > 0.15), "crackle above the tone");
    }

    #[test]
    fn file_loops() {
        let pcm: Vec<f32> = (0..200).flat_map(|i| [i as f32 / 1000.0, -(i as f32) / 1000.0]).collect();
        let file = SpitterFile { pcm: Arc::new(pcm), rate: 48000.0 };
        let out = run(SpitterParams { pattern: "file".into(), level: Some(0.0), file: Some(file), ..Default::default() }, 450);
        assert!((out[205].0 - 0.005).abs() < 1e-6 && (out[205].1 + 0.005).abs() < 1e-6);
    }
}
