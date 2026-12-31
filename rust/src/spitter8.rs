// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The M452S ×4 Bit Spitter, 8 channels: four M452S pairs side by side, one for each AES (Audio Engineering Society) pair (AES 1/2, 3/4, 5/6, 7/8).
//! Each pair is its own `SpitterSynth`, with its own source, level, tone, channel B and line fault. `SpitterBank` is the
//! same at each width: the Bit Spitter's 1, 2, 4, 8 and 16-channel flows (`SIZES`).
//!
//! Why a separate file: the banks put pairs side by side; one pair is in spitter.rs. The browser runs the same bank
//! (web/sources/spitter8-synth.ts): keep the two the same.
//!
//! Used by: the Tap's Bit Spitter SET flows (`/api/bitspitter/<n>`).

use crate::spitter::{SpitterParameters, SpitterSynthesizer};

/// The AES pairs on the 8-channel spitter. Why: `Spitter8` has a fixed width.
pub const PAIRS: usize = 4;
/// The channels out (two for each pair). Why: see PAIRS.
pub const CHANNELS: usize = 2 * PAIRS;

/// The front-panel settings of one pair, as the panel and the Tap's API (application programming interface) send them.
/// The field names `level_db`, `tone_hz` and `ch_b` are kept: the Tap's MXL (Media eXchange Layer) application builds
/// and reads them.
///
/// Why: the API's words (ch_b, channel B: same | cycle | invert | off) differ from `SpitterParams`; `params` changes them.
#[derive(Clone, Debug, PartialEq)]
pub struct Pair8 {
    /// sweep (rising) | sweepdown (falling) | tone | pink | white | brown | walk1s | prbs | minmax
    pub pattern: String,
    /// dBFS; None = OFF.
    pub level_decibels: Option<f64>,
    /// The TONE frequency (hertz).
    pub tone_hertz: f64,
    /// same | cycle | invert | off
    pub second_channel: String,
    /// clean | noise | badeq | jitter | drop | slip | biphase | noclock
    pub fault: String,
}

impl Default for Pair8 {
    /// The same start as `SpitterParams::default`, channel B the same. Why: a pair that the caller does not give.
    fn default() -> Self {
        let defaults = SpitterParameters::default();
        Pair8 { pattern: defaults.pattern, level_decibels: defaults.level, tone_hertz: defaults.tone, second_channel: "same".into(), fault: defaults.fault }
    }
}

impl Pair8 {
    /// Gives the `SpitterParams` that this pair plays. Why: `SpitterBank` makes each synthesizer from them.
    pub fn params(&self) -> SpitterParameters {
        SpitterParameters {
            pattern: self.pattern.clone(),
            level: self.level_decibels,
            tone: self.tone_hertz,
            cycle: self.second_channel == "cycle",
            invert: self.second_channel == "invert",
            second_channel_off: self.second_channel == "off",
            fault: self.fault.clone(),
            ..Default::default()
        }
    }
}

/// The flow sizes that the Bit Spitter transmits: 1, 2, 4, 8 and 16 channels.
///
/// Why: the M452S SET has one flow of each size (user: the Bit Spitter set).
pub const SIZES: [usize; 5] = [1, 2, 4, 8, 16];

/// Gives the AES pairs that a `channels`-channel spitter needs (a 1-channel flow is one pair, channel A only).
///
/// Why: the bank and the Tap's API count the pairs of each flow.
pub fn pairs_for(channels: usize) -> usize {
    channels.div_ceil(2).max(1)
}

/// A Bit Spitter of any width: `pairs_for(channels)` M452S pairs side by side, one for each AES pair. Each pair is its
/// own `SpitterSynth` (source, level, tone, channel B, line fault).
///
/// Why: the SET's flows of 1, 2, 4, 8 and 16 channels all use it.
pub struct SpitterBank {
    sample_rate: f64,
    channels: usize,
    pairs: Vec<SpitterSynthesizer>,
}

impl SpitterBank {
    /// Makes a bank of `channels` channels. `pairs` can be shorter than the bank: the other pairs play `Pair8::default()`.
    ///
    /// Why: the Tap starts each SET flow with its saved pairs.
    pub fn new(pairs: &[Pair8], channels: usize, sample_rate: f64) -> Self {
        let channels = channels.max(1);
        let default_pair = Pair8::default();
        SpitterBank {
            sample_rate,
            channels,
            pairs: (0..pairs_for(channels)).map(|pair_index| SpitterSynthesizer::new(pairs.get(pair_index).unwrap_or(&default_pair).params(), sample_rate)).collect(),
        }
    }

    /// Gives the number of channels. Why: the caller sizes its ring.
    pub fn channels(&self) -> usize {
        self.channels
    }

    /// Gives the number of pairs. Why: the API checks a pair index.
    pub fn pair_count(&self) -> usize {
        self.pairs.len()
    }

    /// Sets new settings for pair `pair_index`. That pair starts again; the other pairs continue. An index out of range is
    /// ignored.
    ///
    /// Why: a change on one module of the SET must not interrupt the other pairs.
    pub fn set_pair(&mut self, pair_index: usize, pair: &Pair8) {
        if pair_index < self.pairs.len() {
            self.pairs[pair_index] = SpitterSynthesizer::new(pair.params(), self.sample_rate);
        }
    }

    /// Writes one frame into `out` (`channels` long): [AES1 A, AES1 B, AES2 A, AES2 B, …].
    ///
    /// Why: interleaved output for a caller that writes frame by frame.
    pub fn next_into(&mut self, out: &mut [f64]) {
        for (pair_index, synthesizer) in self.pairs.iter_mut().enumerate() {
            let (first_channel, second_channel) = synthesizer.next();
            if let Some(output) = out.get_mut(2 * pair_index) {
                *output = first_channel;
            }
            if let Some(output) = out.get_mut(2 * pair_index + 1) {
                *output = second_channel;
            }
        }
    }

    /// Writes `frame_count` frames, planar: one vector for each channel (`out` is resized to the bank's channels).
    ///
    /// Why: the Tap's flows write planar blocks.
    pub fn fill(&mut self, out: &mut Vec<Vec<f64>>, frame_count: usize) {
        out.resize(self.channels, Vec::new());
        for channel_samples in out.iter_mut() {
            channel_samples.resize(frame_count, 0.0);
        }
        let mut frame = vec![0.0; self.channels];
        for frame_index in 0..frame_count {
            self.next_into(&mut frame);
            for (channel, value) in frame.iter().enumerate() {
                out[channel][frame_index] = *value;
            }
        }
    }
}

/// The 8-channel spitter (four pairs): a `SpitterBank` of 8.
///
/// Why: the first 8-channel Bit Spitter API, kept for its callers; it uses fixed-size arrays.
pub struct Spitter8 {
    bank: SpitterBank,
}

impl Spitter8 {
    /// Makes the spitter with four pairs. Why: see `SpitterBank::new`.
    pub fn new(pairs: &[Pair8; PAIRS], sample_rate: f64) -> Self {
        Spitter8 { bank: SpitterBank::new(pairs, CHANNELS, sample_rate) }
    }

    /// Sets new settings for pair `pair_index` (0..4). That pair starts again; the other pairs continue. Why: see
    /// `SpitterBank::set_pair`.
    pub fn set_pair(&mut self, pair_index: usize, pair: &Pair8) {
        self.bank.set_pair(pair_index, pair)
    }

    /// Gives one 8-channel frame: [AES1 A, AES1 B, AES2 A, AES2 B, …]. Why: see `SpitterBank::next_into`.
    pub fn next(&mut self) -> [f64; CHANNELS] {
        let mut out = [0.0; CHANNELS];
        self.bank.next_into(&mut out);
        out
    }

    /// Writes `frame_count` frames, planar: one vector for each channel. Why: see `SpitterBank::fill`.
    pub fn fill(&mut self, out: &mut [Vec<f64>; CHANNELS], frame_count: usize) {
        let mut channels = out.to_vec();
        self.bank.fill(&mut channels, frame_count);
        for (output, channel_samples) in out.iter_mut().zip(channels) {
            *output = channel_samples;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pair(pattern: &str, level: Option<f64>, second_channel_mode: &str, fault: &str) -> Pair8 {
        Pair8 { pattern: pattern.into(), level_decibels: level, tone_hertz: 1000.0, second_channel: second_channel_mode.into(), fault: fault.into() }
    }

    #[test]
    fn each_pair_is_its_own_spitter() {
        let pairs = [
            pair("tone", Some(-20.0), "invert", "clean"),
            pair("tone", Some(0.0), "off", "clean"),
            pair("tone", None, "same", "clean"),
            pair("prbs", Some(-20.0), "same", "noclock"),
        ];
        let mut spitter = Spitter8::new(&pairs, 48000.0);
        let out: Vec<[f64; 8]> = (0..4800).map(|_| spitter.next()).collect();
        let peak = |channel: usize| out.iter().map(|frame| frame[channel].abs()).fold(0.0, f64::max);
        assert!((peak(0) - 0.1).abs() < 0.002, "AES 1 A at -20 dBFS: {}", peak(0));
        assert!(out.iter().all(|frame| (frame[0] + frame[1]).abs() < 1e-12), "AES 1 B inverted");
        assert!((peak(2) - 1.0).abs() < 0.002, "AES 2 A at 0 dBFS: {}", peak(2));
        assert_eq!(peak(3), 0.0, "AES 2 B off");
        assert_eq!(peak(4) + peak(5), 0.0, "AES 3 level OFF");
        assert_eq!(peak(6) + peak(7), 0.0, "AES 4 no clock");
    }

    #[test]
    fn a_pair_matches_the_stereo_spitter() {
        let third = pair("pink", Some(-12.0), "cycle", "badeq");
        let mut eight_channels = Spitter8::new(&[Pair8::default(), Pair8::default(), third.clone(), Pair8::default()], 48000.0);
        let mut stereo = SpitterSynthesizer::new(third.params(), 48000.0);
        for _ in 0..48000 {
            let frame = eight_channels.next();
            assert_eq!((frame[4], frame[5]), stereo.next());
        }
    }

    #[test]
    fn set_pair_and_fill() {
        let prbs = pair("prbs", Some(-20.0), "same", "clean");
        let mut spitter = Spitter8::new(&[prbs.clone(), prbs.clone(), prbs.clone(), prbs], 48000.0);
        spitter.set_pair(1, &pair("minmax", Some(0.0), "same", "clean"));
        spitter.set_pair(9, &pair("minmax", Some(0.0), "same", "clean")); // out of range: ignored
        let mut out: [Vec<f64>; 8] = Default::default();
        spitter.fill(&mut out, 256);
        assert!(out.iter().all(|channel_samples| channel_samples.len() == 256));
        assert!(out[2].iter().all(|sample| sample.abs() == 0.95) && out[3] == out[2]);
        assert!(out[0].iter().all(|sample| sample.abs() == 0.35), "PRBS (pseudo-random binary sequence) on AES 1");
    }

    #[test]
    fn banks_of_every_size() {
        for &channel_count in &SIZES {
            let tone = pair("tone", Some(0.0), "invert", "clean");
            let mut bank = SpitterBank::new(&vec![tone; pairs_for(channel_count)], channel_count, 48000.0);
            assert_eq!((bank.channels(), bank.pair_count()), (channel_count, channel_count.div_ceil(2)));
            let mut out = Vec::new();
            bank.fill(&mut out, 480);
            assert_eq!(out.len(), channel_count);
            for (channel, channel_samples) in out.iter().enumerate() {
                let peak = channel_samples.iter().fold(0.0f64, |largest, sample| largest.max(sample.abs()));
                assert!((peak - 1.0).abs() < 0.01, "{channel_count} channels, channel {channel}: {peak}");
            }
            if channel_count > 1 {
                assert!(out[0].iter().zip(&out[1]).all(|(first_channel, second_channel)| (first_channel + second_channel).abs() < 1e-12), "{channel_count} channels: B inverted");
            }
        }
    }

    #[test]
    fn one_channel_is_pair_one_a() {
        let pink = pair("pink", Some(-12.0), "same", "noise");
        let mut bank = SpitterBank::new(&[pink.clone()], 1, 48000.0);
        let mut stereo = SpitterSynthesizer::new(pink.params(), 48000.0);
        let mut frame = [0.0];
        for _ in 0..4800 {
            bank.next_into(&mut frame);
            assert_eq!(frame[0], stereo.next().0);
        }
    }
}
