// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The M452S Bit Spitter, sample by sample: the source (sweep, tone, pink / white / brown noise, walking 1s, PRBS-15,
//! minimum / maximum, a looped file), the channel B buttons, then a fault on the AES3 line.
//!
//! Why a separate file: one AES (Audio Engineering Society) pair of the Bit Spitter is one job. spitter8.rs puts pairs
//! side by side. The browser runs the same synthesizer (web/sources/spitter-synth.ts): keep the two the same.
//!
//! Used by: spitter8.rs (each pair), the Tap's Bit Buddy (M452S) flow.

use std::f64::consts::PI;
use std::sync::Arc;

/// 2π. Why: each phase step.
const TWO_PI: f64 = 2.0 * PI;
/// The length of one 20 hertz → 20 kilohertz sweep (seconds). Why: the sweep repeats at this period.
pub const SWEEP_SECONDS: f64 = 10.0;

/// A looped file: interleaved stereo f32 at `rate`.
///
/// Why: the XTM (Ward-Beck XTM console) EXTRAS SOURCE can be a WAV (Waveform Audio File Format) or MP3 that the Tap
/// decodes; the synthesizer plays it on a loop.
#[derive(Clone)]
pub struct SpitterFile {
    /// Stereo samples, left and right in turn (`pcm`: pulse-code modulation; the name is kept, the Tap fills it).
    pub samples: Arc<Vec<f32>>,
    /// The sample rate of the file (hertz).
    pub rate: f64,
}

/// The settings of one Bit Spitter pair, as the panel sets them.
///
/// Why: the Tap makes a `SpitterSynth` from these settings for each pair. The field names are kept: the Tap's patch bay
/// builds them (`b_off`, `lin`).
#[derive(Clone)]
pub struct SpitterParameters {
    /// sweep (rising) | sweepdown (falling) | sweeplin (linear) | tone | pink | white | brown | walk1s | prbs | minmax | file
    pub pattern: String,
    /// dBFS; None = OFF.
    pub level: Option<f64>,
    /// The TONE frequency (hertz).
    pub tone: f64,
    /// Channel B goes on and off every half second.
    pub cycle: bool,
    /// Channel B is out of phase (180°).
    pub invert: bool,
    /// Channel B is muted (`b_off`: channel B off).
    pub second_channel_off: bool,
    /// External clock with no reference: the clock stopped.
    pub muted: bool,
    /// clean | noise | badeq | jitter | drop | slip | biphase | noclock
    pub fault: String,
    /// The audio that the pattern `file` plays on a loop.
    pub file: Option<SpitterFile>,
    /// The linear sweep's START and STOP (hertz) and TIME (seconds): `sweeplin` only (XTM.WBSps.ca#145, the M412 mode).
    /// STOP under START sweeps down.
    pub linear: LinearSweep,
}

/// The linear sweep's START, STOP (hertz) and TIME (seconds). The field names are kept: the Tap's patch bay builds them.
///
/// Why: a linear sweep spends the same time in every hertz, for a few high frequency response measurements
/// (DSP (digital signal processing) Modules Audit 2026-12-13, 2026|59, item 3.8; the M412 Selectable Frequency Oscillator's sweep mode).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LinearSweep {
    /// START (hertz).
    pub start_hertz: f64,
    /// STOP (hertz).
    pub stop_hertz: f64,
    /// TIME of one sweep (seconds).
    pub time_seconds: f64,
}

impl Default for LinearSweep {
    /// 20 hertz → 20 kilohertz in SWEEP_SECONDS. Why: the same band and period as the log sweep.
    fn default() -> Self {
        LinearSweep { start_hertz: 20.0, stop_hertz: 20000.0, time_seconds: SWEEP_SECONDS }
    }
}

impl LinearSweep {
    /// Gives the frequency at `seconds` (the sweep repeats each TIME). Why: the frequency rises by the same hertz each
    /// second.
    pub fn frequency_at(&self, seconds: f64) -> f64 {
        let time = self.time_seconds.max(0.1);
        self.start_hertz + (self.stop_hertz - self.start_hertz) * ((seconds % time) / time)
    }
}

impl Default for SpitterParameters {
    /// The panel's start: sweep at −20 dBFS, 1 kilohertz, clean. Why: a new pair starts with a signal that shows on a meter.
    fn default() -> Self {
        SpitterParameters {
            pattern: "sweep".into(), level: Some(-20.0), tone: 1000.0, cycle: false, invert: false,
            second_channel_off: false, muted: false, fault: "clean".into(), file: None, linear: LinearSweep::default(),
        }
    }
}

/// The synthesizer of one Bit Spitter pair: the source, channel B and the line fault, one stereo frame at a time.
///
/// Why: the Tap's Bit Spitter flows and the SET's banks play it. The state continues across blocks.
pub struct SpitterSynthesizer {
    settings: SpitterParameters,
    sample_rate: f64,
    /// The samples played since the start.
    sample_index: u64,
    phase: f64,
    /// The PRBS-15 (pseudo-random binary sequence) shift register.
    shift_register: u32,
    seed: u32,
    pink: [f64; 7],
    brown: f64,
    file_position: f64,
    /// The low-pass state of the bad equalisation fault (left, right).
    low_pass: (f64, f64),
    event_in: i64,
    event_left: i64,
    last: (f64, f64),
    /// The jitter fault's delay lines (left, right) and their write position.
    delay_left: [f64; 256],
    delay_right: [f64; 256],
    delay_write: usize,
}

impl SpitterSynthesizer {
    /// Makes a synthesizer with the settings `settings` at `sample_rate`. Why: a pair starts again when its settings change.
    pub fn new(settings: SpitterParameters, sample_rate: f64) -> Self {
        SpitterSynthesizer {
            settings, sample_rate, sample_index: 0, phase: 0.0, shift_register: 0x7ace, seed: 0x2545f491, pink: [0.0; 7], brown: 0.0,
            file_position: 0.0, low_pass: (0.0, 0.0), event_in: (sample_rate * 0.5) as i64, event_left: 0, last: (0.0, 0.0),
            delay_left: [0.0; 256], delay_right: [0.0; 256], delay_write: 0,
        }
    }

    /// Gives a random number in 0 … 1 (xorshift32). Why: the noises and the faults; the same generator as the browser.
    fn random(&mut self) -> f64 {
        let mut state = self.seed;
        state ^= state << 13;
        state ^= state >> 17;
        state ^= state << 5;
        self.seed = state;
        state as f64 / 4294967296.0
    }
    /// Gives a random number in `low` … `high`. Why: the random gaps and lengths of fault events.
    fn between(&mut self, low: f64, high: f64) -> f64 {
        low + (high - low) * self.random()
    }

    /// Gives the next frame of the source (before channel B and the fault). Why: `next` adds the rest.
    fn source(&mut self) -> (f64, f64) {
        let amplitude = self.settings.level.map(|level| 10f64.powf(level / 20.0)).unwrap_or(0.0);
        let rate = self.sample_rate;
        let value = match self.settings.pattern.as_str() {
            "tone" => {
                let value = amplitude * self.phase.sin();
                self.phase = (self.phase + TWO_PI * self.settings.tone / rate) % TWO_PI;
                value
            }
            "sweep" | "sweepdown" => {
                // 20 hertz → 20 kilohertz, logarithmic, each SWEEP_SECONDS seconds. sweepdown is the same, falling:
                // 20 kilohertz → 20 hertz (user, 2026-12-12: "an ASSENDING tone … so we can offer both").
                let seconds = (self.sample_index as f64 / rate) % SWEEP_SECONDS;
                let up = if self.settings.pattern == "sweep" { seconds / SWEEP_SECONDS } else { 1.0 - seconds / SWEEP_SECONDS };
                let frequency = 20.0 * 1000f64.powf(up);
                let value = amplitude * self.phase.sin();
                self.phase = (self.phase + TWO_PI * frequency / rate) % TWO_PI;
                value
            }
            "sweeplin" => {
                // START → STOP, linear: the same hertz added each second (XTM.WBSps.ca#145).
                let frequency = self.settings.linear.frequency_at(self.sample_index as f64 / rate);
                let value = amplitude * self.phase.sin();
                self.phase = (self.phase + TWO_PI * frequency / rate) % TWO_PI;
                value
            }
            "white" => amplitude * (self.random() * 2.0 - 1.0),
            "pink" => {
                let white = self.random() * 2.0 - 1.0;
                let stages = &mut self.pink;
                stages[0] = 0.99886 * stages[0] + white * 0.0555179;
                stages[1] = 0.99332 * stages[1] + white * 0.0750759;
                stages[2] = 0.969 * stages[2] + white * 0.153852;
                stages[3] = 0.8665 * stages[3] + white * 0.3104856;
                stages[4] = 0.55 * stages[4] + white * 0.5329522;
                stages[5] = -0.7616 * stages[5] - white * 0.016898;
                let value = amplitude * 0.11 * (stages.iter().sum::<f64>() + white * 0.5362);
                stages[6] = white * 0.115926;
                value
            }
            "brown" => {
                let white = self.random() * 2.0 - 1.0;
                self.brown = (self.brown + 0.02 * white) / 1.02;
                amplitude * self.brown * 3.5
            }
            "walk1s" => {
                let bit = (self.sample_index as f64 / rate).floor() as i32 % 10;
                let value = 2f64.powi(-(bit + 1)) * if self.phase.sin() >= 0.0 { 1.0 } else { -1.0 };
                self.phase = (self.phase + TWO_PI * 1000.0 / rate) % TWO_PI;
                value
            }
            "minmax" => {
                let value = if self.phase < PI { 0.95 } else { -0.95 };
                self.phase = (self.phase + TWO_PI * 60.0 / rate) % TWO_PI;
                value
            }
            "file" => {
                let Some(file) = &self.settings.file else { return (0.0, 0.0) };
                let frames = file.samples.len() / 2;
                if frames == 0 {
                    return (0.0, 0.0);
                }
                let frame = self.file_position as usize % frames;
                self.file_position = (self.file_position + file.rate / rate) % frames as f64;
                return (amplitude * file.samples[2 * frame] as f64, amplitude * file.samples[2 * frame + 1] as f64);
            }
            _ => {
                let bit = (self.shift_register ^ (self.shift_register >> 1)) & 1;
                self.shift_register = (self.shift_register >> 1) | (bit << 14);
                if bit != 0 { 0.35 } else { -0.35 }
            }
        };
        (value, value)
    }

    /// Gives the next stereo frame: the source, then channel B (off, invert, cycle), the mute, and the line fault.
    ///
    /// Why: the callers take one frame at a time into their rings.
    pub fn next(&mut self) -> (f64, f64) {
        let (mut first_channel_sample, mut second_channel_sample) = self.source();
        if self.settings.second_channel_off {
            second_channel_sample = 0.0;
        } else {
            if self.settings.invert {
                second_channel_sample = -second_channel_sample;
            }
            if self.settings.cycle && (self.sample_index as f64 / (self.sample_rate * 0.52)).floor() as u64 % 2 == 1 {
                second_channel_sample = 0.0;
            }
        }
        if self.settings.muted {
            first_channel_sample = 0.0;
            second_channel_sample = 0.0;
        }
        self.sample_index += 1;
        self.fault(first_channel_sample, second_channel_sample)
    }

    /// Puts the selected AES3 line fault on a frame (noise, bad equalisation, jitter, dropouts, slips, biphase errors, no clock).
    ///
    /// Why: LINE FAULT lets a receiver and its meters show what a bad line sounds like. Events come at random gaps.
    fn fault(&mut self, mut left: f64, mut right: f64) -> (f64, f64) {
        let rate = self.sample_rate;
        let mut in_event = false;
        if self.event_left > 0 {
            self.event_left -= 1;
            in_event = true;
        } else {
            self.event_in -= 1;
            if self.event_in <= 0 {
                let (gap, length) = match self.settings.fault.as_str() {
                    "drop" => ((0.5, 3.0), (0.02, 0.3)),
                    "badeq" => ((0.7, 2.5), (0.01, 0.06)),
                    "biphase" => ((0.2, 1.5), (0.003, 0.025)),
                    "slip" => ((0.3, 1.2), (0.0, 0.0)),
                    _ => ((1.0, 1.0), (0.0, 0.0)),
                };
                self.event_in = (rate * self.between(gap.0, gap.1)).round() as i64;
                self.event_left = ((rate * self.between(length.0, length.1)).round() as i64).max(1);
                in_event = true;
            }
        }
        let fault = self.settings.fault.clone();
        match fault.as_str() {
            "noise" => {
                left += (self.random() * 2.0 - 1.0) * 0.003;
                right += (self.random() * 2.0 - 1.0) * 0.003;
                if self.random() < 0.0002 {
                    left = self.bit_error();
                }
                if self.random() < 0.0002 {
                    right = self.bit_error();
                }
            }
            "badeq" => {
                let coefficient = 1.0 - (-TWO_PI * 2500.0 / rate).exp();
                self.low_pass.0 += coefficient * (left - self.low_pass.0);
                self.low_pass.1 += coefficient * (right - self.low_pass.1);
                left = self.low_pass.0;
                right = self.low_pass.1;
                if in_event && self.random() < 0.08 {
                    left = self.bit_error();
                    right = self.bit_error();
                }
            }
            "jitter" => {
                self.delay_left[self.delay_write] = left;
                self.delay_right[self.delay_write] = right;
                let seconds = self.sample_index as f64 / rate;
                let delay = 24.0 + 10.0 * (TWO_PI * 5.3 * seconds).sin() + 6.0 * (TWO_PI * 0.37 * seconds).sin();
                let position = (self.delay_write as f64 - delay + 256.0) % 256.0;
                let earlier = position.floor() as usize % 256;
                let fraction = position - position.floor();
                let later = (earlier + 1) % 256;
                left = self.delay_left[earlier] * (1.0 - fraction) + self.delay_left[later] * fraction;
                right = self.delay_right[earlier] * (1.0 - fraction) + self.delay_right[later] * fraction;
                self.delay_write = (self.delay_write + 1) % 256;
            }
            "drop" if in_event => {
                left = 0.0;
                right = 0.0;
            }
            "slip" if in_event => {
                (left, right) = self.last;
            }
            "biphase" if in_event && self.random() < 0.4 => {
                left = self.bit_error();
                right = self.bit_error();
            }
            "noclock" => {
                left = 0.0;
                right = 0.0;
            }
            _ => {}
        }
        self.last = (left, right);
        (left, right)
    }

    /// Gives a random wrong sample (±0.2 … 0.9). Why: a bit error on the line.
    fn bit_error(&mut self) -> f64 {
        let sign = if self.random() < 0.5 { -1.0 } else { 1.0 };
        sign * self.between(0.2, 0.9)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(settings: SpitterParameters, frame_count: usize) -> Vec<(f64, f64)> {
        let mut synthesizer = SpitterSynthesizer::new(settings, 48000.0);
        (0..frame_count).map(|_| synthesizer.next()).collect()
    }

    #[test]
    fn tone_level_and_second_channel() {
        let settings = SpitterParameters { pattern: "tone".into(), level: Some(-20.0), invert: true, ..Default::default() };
        let out = run(settings, 4800);
        let peak = out.iter().map(|frame| frame.0.abs()).fold(0.0, f64::max);
        assert!((peak - 0.1).abs() < 0.002, "peak {peak}");
        assert!(out.iter().all(|(first, second)| (first + second).abs() < 1e-12), "B is A inverted");
    }

    #[test]
    fn noises_are_bounded_and_live() {
        for pattern in ["pink", "white", "brown"] {
            let out = run(SpitterParameters { pattern: pattern.into(), level: Some(0.0), ..Default::default() }, 48000);
            let root_mean_square = (out.iter().map(|frame| frame.0 * frame.0).sum::<f64>() / out.len() as f64).sqrt();
            assert!(root_mean_square > 0.05 && out.iter().all(|frame| frame.0.abs() <= 1.5), "{pattern} root mean square {root_mean_square}");
        }
    }

    #[test]
    fn sweep_is_the_default_and_climbs() {
        assert_eq!(SpitterParameters::default().pattern, "sweep");
        let mut synthesizer = SpitterSynthesizer::new(SpitterParameters { level: Some(-20.0), ..Default::default() }, 48000.0);
        // The zero crossings in the first and the last 100 milliseconds of a sweep: low frequency, then high frequency.
        let low = count_crossings(4800, &mut synthesizer);
        for _ in 0..(48000 * 9 + 38400) { synthesizer.next(); }
        let high = count_crossings(4800, &mut synthesizer);
        assert!(low < 20 && high > 1000, "low {low} high {high}");
    }

    #[test]
    fn sweepdown_falls() {
        let mut synthesizer = SpitterSynthesizer::new(SpitterParameters { pattern: "sweepdown".into(), level: Some(-20.0), ..Default::default() }, 48000.0);
        let high = count_crossings(4800, &mut synthesizer);
        for _ in 0..(48000 * 9 + 38400) { synthesizer.next(); }
        let low = count_crossings(4800, &mut synthesizer);
        assert!(high > 1000 && low < 20, "high {high} low {low}");
    }

    /// The zero crossings of channel A in the next `frame_count` frames. Why: the sweep tests count them.
    fn count_crossings(frame_count: usize, synthesizer: &mut SpitterSynthesizer) -> usize {
        let mut crossings = 0;
        let mut last = 0.0;
        for _ in 0..frame_count {
            let (left, _) = synthesizer.next();
            if (left >= 0.0) != (last >= 0.0) { crossings += 1; }
            last = left;
        }
        crossings
    }

    /// The zero crossings in each 100 milliseconds window of `seconds` seconds. Why: a sine of a frequency crosses zero
    /// twice that frequency times a second.
    fn crossings(synthesizer: &mut SpitterSynthesizer, seconds: usize) -> Vec<f64> {
        let mut out = Vec::new();
        let mut last = 0.0;
        for _ in 0..seconds * 10 {
            let mut crossings = 0;
            for _ in 0..4800 {
                let (left, _) = synthesizer.next();
                if (left >= 0.0) != (last >= 0.0) { crossings += 1; }
                last = left;
            }
            out.push(crossings as f64);
        }
        out
    }

    #[test]
    fn sweeplin_zero_crossing_rate_rises_linearly() {
        // The done-when of XTM.WBSps.ca#145: 20 hertz → 20 kilohertz in 10 seconds. The crossings per 100 milliseconds
        // window go up by the same step each window (a straight line), against the log sweep, whose steps grow.
        let mut synthesizer = SpitterSynthesizer::new(SpitterParameters { pattern: "sweeplin".into(), level: Some(-20.0), ..Default::default() }, 48000.0);
        let linear_crossings = crossings(&mut synthesizer, 10);
        // The fit: window number, expected 2 × mean frequency of the window × 0.1 seconds.
        let linear = LinearSweep::default();
        for (window, got) in linear_crossings.iter().enumerate() {
            let want = 2.0 * linear.frequency_at((window as f64 + 0.5) * 0.1) * 0.1;
            assert!((got - want).abs() <= 2.0 + want * 0.005, "window {window}: {got} crossings, want {want}");
        }
        // Equal steps: the second difference is near zero all the way (a log sweep's is not).
        let steps: Vec<f64> = linear_crossings.windows(2).map(|pair| pair[1] - pair[0]).collect();
        let mean = steps.iter().sum::<f64>() / steps.len() as f64;
        assert!((mean - 39.96).abs() < 0.5, "the step per window {mean} (1998 Hz/s × 0.1 s × 2 crossings × 0.1 s)");
        assert!(steps.iter().all(|step| (step - mean).abs() <= 4.0), "linear: every step about {mean}: {steps:?}");
        let mut log = SpitterSynthesizer::new(SpitterParameters { level: Some(-20.0), ..Default::default() }, 48000.0);
        let log_crossings = crossings(&mut log, 10);
        let (first, last) = (log_crossings[2] - log_crossings[1], log_crossings[98] - log_crossings[97]);
        assert!(last > 20.0 * first.max(1.0), "the log sweep's steps grow ({first} then {last}): the lin sweep is not the log one");
    }

    #[test]
    fn sweeplin_start_stop_time() {
        // START 1 kilohertz, STOP 2 kilohertz, TIME 1 second: 200 crossings in the first 100 milliseconds (about 1.05
        // kilohertz), about 390 in the last; then it starts again. STOP under START sweeps down.
        let up = LinearSweep { start_hertz: 1000.0, stop_hertz: 2000.0, time_seconds: 1.0 };
        let mut synthesizer = SpitterSynthesizer::new(SpitterParameters { pattern: "sweeplin".into(), level: Some(0.0), linear: up, ..Default::default() }, 48000.0);
        let counted = crossings(&mut synthesizer, 2);
        assert!((counted[0] - 210.0).abs() <= 3.0 && (counted[9] - 390.0).abs() <= 3.0 && (counted[10] - 210.0).abs() <= 3.0, "{counted:?}");
        let down = LinearSweep { start_hertz: 2000.0, stop_hertz: 1000.0, time_seconds: 1.0 };
        let mut synthesizer = SpitterSynthesizer::new(SpitterParameters { pattern: "sweeplin".into(), level: Some(0.0), linear: down, ..Default::default() }, 48000.0);
        let counted = crossings(&mut synthesizer, 1);
        assert!((counted[0] - 390.0).abs() <= 3.0 && (counted[9] - 210.0).abs() <= 3.0, "{counted:?}");
    }

    #[test]
    fn faults() {
        let base = SpitterParameters { pattern: "tone".into(), level: Some(-20.0), ..Default::default() };
        let out = run(SpitterParameters { fault: "noclock".into(), ..base.clone() }, 1000);
        assert!(out.iter().all(|frame| *frame == (0.0, 0.0)));
        let out = run(SpitterParameters { fault: "drop".into(), ..base.clone() }, 48000 * 4);
        assert!(out.windows(480).any(|window| window.iter().all(|frame| *frame == (0.0, 0.0))), "a dropout");
        let out = run(SpitterParameters { fault: "biphase".into(), ..base }, 48000 * 3);
        assert!(out.iter().any(|frame| frame.0.abs() > 0.15), "crackle above the tone");
    }

    #[test]
    fn file_loops() {
        let pcm: Vec<f32> = (0..200).flat_map(|frame| [frame as f32 / 1000.0, -(frame as f32) / 1000.0]).collect();
        let file = SpitterFile { samples: Arc::new(pcm), rate: 48000.0 };
        let out = run(SpitterParameters { pattern: "file".into(), level: Some(0.0), file: Some(file), ..Default::default() }, 450);
        assert!((out[205].0 - 0.005).abs() < 1e-6 && (out[205].1 + 0.005).abs() < 1e-6);
    }
}
