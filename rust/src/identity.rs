// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! Tones that say which channel they are: the stereo identity patterns of the POD-33 and the surround identity
//! signals of the POD-33S (XTM (Ward-Beck XTM console) issue 434).
//!
//! - `ebu_stereo`: the left is off for 250 milliseconds in each 3 seconds (EBU (European Broadcasting Union) Tech 3304,
//!   after R 49).
//! - `glits`: the left is off from 0 to 250 milliseconds; the right from 500 to 750 and from 1000 to 1250. It repeats
//!   after 4 seconds.
//! - `blits`, for 5.1 only: L and R at 880 hertz, C at 1320, LFE at 82.5, Ls and Rs at 660, one after the other, each
//!   for 600 milliseconds, 200 milliseconds apart. Then 1 kilohertz on L and R for 5.1 seconds, L broken four times for
//!   300 milliseconds; 300 milliseconds of silence. Then 2 kilohertz on all six, 6 decibels lower, for 3 seconds;
//!   200 milliseconds of silence. It repeats after 13.4 seconds.
//! - `ebu_surround`: 1 kilohertz on each main channel for 3 seconds; half a second of silence; half a second on each
//!   in turn, half a second apart; one second of silence. Each LFE (low-frequency effects channel) has 80 hertz, always.
//!   It repeats after 4 seconds and one second more for each main channel.
//!
//! GLITS is Graham's Line Identification Tone System; BLITS is Black and Lane's Ident Tones for Surround.
//!
//! The place in a pattern is the sample count since 1970, UTC (Coordinated Universal Time), modulo the pattern's
//! length: two Taps on one clock agree. The phase of each tone counts from the start of the pattern, and each edge is
//! at a whole number of cycles (or a half), so each tone starts and stops at zero: no click.
//!
//! Our own choices, in no standard: the four breaks of the left in `blits` are evenly spaced (780 milliseconds of tone between
//! them); the turns of the height channels (middle layer, then upper, then lower, each clockwise from front left); the
//! channel order of 22.2 is that of ITU-R (International Telecommunication Union, Radiocommunication) BS.2051 system H
//! as we remember it (not checked against the text).
//!
//! This file has no I/O, and only `clock_sample` reads the clock: each other function takes the sample count. Used by: the Tap's reference tones (the
//! stereo gate) and its surround identity flows.

/// A stereo identity pattern of the POD-33.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum StereoIdentity {
    /// No pattern: the tone as it was.
    #[default]
    None,
    /// The left is off for 250 milliseconds in each 3 seconds.
    EbuStereo,
    /// The left is off one time and the right two times in each 4 seconds.
    Glits,
}

impl StereoIdentity {
    /// The pattern of an API (Application Programming Interface) word; None for an unknown word.
    pub fn from_word(word: &str) -> Option<StereoIdentity> {
        match word {
            "none" => Some(StereoIdentity::None),
            "ebu_stereo" => Some(StereoIdentity::EbuStereo),
            "glits" => Some(StereoIdentity::Glits),
            _ => None,
        }
    }
    /// The API word of the pattern.
    pub fn word(self) -> &'static str {
        match self {
            StereoIdentity::None => "none",
            StereoIdentity::EbuStereo => "ebu_stereo",
            StereoIdentity::Glits => "glits",
        }
    }
    /// The length of the pattern in milliseconds (0: no pattern).
    pub fn cycle_milliseconds(self) -> u64 {
        match self {
            StereoIdentity::None => 0,
            StereoIdentity::EbuStereo => 3000,
            StereoIdentity::Glits => 4000,
        }
    }
}

/// The sample count at `milliseconds`. Why: each edge of a pattern is a whole sample at 44.1 kilohertz and at 48 kilohertz.
fn samples_at(milliseconds: u64, sample_rate: u64) -> u64 { milliseconds * sample_rate / 1000 }

/// Tells if `place` (samples) is inside `from..until` (milliseconds).
fn within(place: u64, from: u64, until: u64, sample_rate: u64) -> bool {
    place >= samples_at(from, sample_rate) && place < samples_at(until, sample_rate)
}

/// Tells if the left and the right play at `sample` (the sample count since 1970): `(left, right)`, true = the tone.
///
/// Why one function: the flow, the listening stream and the meters must have the same gaps.
pub fn stereo_gate(identity: StereoIdentity, sample: u64, sample_rate: u64) -> (bool, bool) {
    let cycle = samples_at(identity.cycle_milliseconds(), sample_rate);
    if cycle == 0 { return (true, true); }
    let place = sample % cycle;
    let left = !within(place, 0, 250, sample_rate);
    let right = identity != StereoIdentity::Glits || !(within(place, 500, 750, sample_rate) || within(place, 1000, 1250, sample_rate));
    (left, right)
}

/// The sample count since 1970 on this machine's clock, at `sample_rate`. Why: the place in each pattern comes from it.
pub fn clock_sample(sample_rate: u64) -> u64 {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    now.as_secs() * sample_rate + u64::from(now.subsec_nanos()) * sample_rate / 1_000_000_000
}

/// Gives the count a generator goes on from: `count` while it is within `tolerance` samples of the clock (`now`) in a
/// pattern of `cycle` samples, else `now`.
///
/// Why: a generator counts its own samples and drifts from the clock; it jumps only when the drift is heard.
pub fn locked_count(count: u64, now: u64, cycle: u64, tolerance: u64) -> u64 {
    if cycle == 0 { return count; }
    let ahead = (now % cycle + cycle - count % cycle) % cycle;
    if ahead.min(cycle - ahead) > tolerance { now } else { count }
}

/// The left and the right sample of a POD-33 tone under a pattern, at `sample` (the count since 1970).
///
/// The phase counts from the start of the pattern, so a tone of a whole number of hertz that is a multiple of 4
/// starts and stops at zero. Why one function: the flow and the listening stream must have the same samples.
pub fn stereo_pair(identity: StereoIdentity, sample: u64, sample_rate: u64, hertz: (f64, f64), amplitude: f64) -> (f64, f64) {
    let cycle = samples_at(identity.cycle_milliseconds(), sample_rate).max(1);
    let seconds = (sample % cycle) as f64 / sample_rate as f64;
    let (left, right) = stereo_gate(identity, sample, sample_rate);
    let tone = |on: bool, pitch: f64| if on && pitch > 0.0 { amplitude * (std::f64::consts::TAU * pitch * seconds).sin() } else { 0.0 };
    (tone(left, hertz.0), tone(right, hertz.1))
}

/// A loudspeaker layout: its channels in the order of the flow, and the order of their turns.
#[derive(Debug, PartialEq, Eq)]
pub struct Layout {
    /// The API word: "5.1", "7.1", "7.1.4" or "22.2".
    pub word: &'static str,
    /// The word in a flow's name: `wbs-flow-identity-<this>`.
    pub flow_word: &'static str,
    /// The channel names, in the order of the flow.
    pub names: &'static [&'static str],
    /// The main channels in the order of their turns (indexes into `names`).
    pub turns: &'static [usize],
    /// The LFE channels (indexes into `names`).
    pub low_frequency: &'static [usize],
}

/// The layouts of the POD-33S. The first three have the channel order of the console (`SPEAKERS`, src/kit.ts).
pub const LAYOUTS: [Layout; 4] = [
    Layout { word: "5.1", flow_word: "51", names: &["L", "R", "C", "LFE", "Ls", "Rs"], turns: &[0, 2, 1, 5, 4], low_frequency: &[3] },
    Layout { word: "7.1", flow_word: "71", names: &["L", "R", "C", "LFE", "Ls", "Rs", "Lrs", "Rrs"], turns: &[0, 2, 1, 5, 7, 6, 4], low_frequency: &[3] },
    Layout {
        word: "7.1.4", flow_word: "714",
        names: &["L", "R", "C", "LFE", "Ls", "Rs", "Lrs", "Rrs", "Ltf", "Rtf", "Ltr", "Rtr"],
        turns: &[0, 2, 1, 5, 7, 6, 4, 8, 9, 11, 10], low_frequency: &[3],
    },
    Layout {
        word: "22.2", flow_word: "222",
        names: &["FL", "FR", "FC", "LFE1", "BL", "BR", "FLc", "FRc", "BC", "LFE2", "SiL", "SiR",
                 "TpFL", "TpFR", "TpFC", "TpC", "TpBL", "TpBR", "TpSiL", "TpSiR", "TpBC", "BtFC", "BtFL", "BtFR"],
        turns: &[0, 6, 2, 7, 1, 11, 5, 8, 4, 10, 12, 14, 13, 19, 17, 20, 16, 18, 15, 22, 21, 23], low_frequency: &[3, 9],
    },
];

/// The layout of an API word; None for an unknown word.
pub fn layout(word: &str) -> Option<&'static Layout> { LAYOUTS.iter().find(|layout| layout.word == word) }

/// A surround identity signal.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SurroundSignal {
    /// BLITS: for 5.1 only.
    Blits,
    /// The EBU signal, with our turns for the channels that Tech 3304 does not name.
    EbuSurround,
}

impl SurroundSignal {
    /// The signal of an API word; None for an unknown word.
    pub fn from_word(word: &str) -> Option<SurroundSignal> {
        match word {
            "blits" => Some(SurroundSignal::Blits),
            "ebu_surround" => Some(SurroundSignal::EbuSurround),
            _ => None,
        }
    }
    /// The API word of the signal.
    pub fn word(self) -> &'static str {
        match self {
            SurroundSignal::Blits => "blits",
            SurroundSignal::EbuSurround => "ebu_surround",
        }
    }
    /// Tells if `layout` can play this signal: BLITS is defined for 5.1 only.
    pub fn fits(self, layout: &Layout) -> bool { self == SurroundSignal::EbuSurround || layout.word == "5.1" }
    /// The signal a layout plays when none is named: BLITS for 5.1, else the EBU signal.
    pub fn default_for(layout: &Layout) -> SurroundSignal {
        if layout.word == "5.1" { SurroundSignal::Blits } else { SurroundSignal::EbuSurround }
    }
}

/// The length of a signal on a layout, in milliseconds.
pub fn cycle_milliseconds(layout: &Layout, signal: SurroundSignal) -> u64 {
    match signal {
        SurroundSignal::Blits => 13_400,
        SurroundSignal::EbuSurround => 4000 + 1000 * layout.turns.len() as u64,
    }
}

/// What one channel plays at one place: the pitch (hertz) and the gain against the level of the signal.
pub type Voice = Option<(f64, f64)>;

/// The gain of the last part of BLITS: 6 decibels under the level.
const SIX_DECIBELS_LOWER: f64 = 0.501_187_233_627_272_2;
/// The pitches of the first part of BLITS, by channel (L, R, C, LFE, Ls, Rs), each in its own 800 milliseconds.
const BLITS_PITCHES: [f64; 6] = [880.0, 880.0, 1320.0, 82.5, 660.0, 660.0];

/// What `channel` of 5.1 plays at `place` (samples) of BLITS.
fn blits_voice(channel: usize, place: u64, sample_rate: u64) -> Voice {
    let inside = |from: u64, until: u64| within(place, from, until, sample_rate);
    if inside(0, 4800) {
        let turn = (place / samples_at(800, sample_rate)) as usize;
        let playing = turn == channel && place % samples_at(800, sample_rate) < samples_at(600, sample_rate);
        return playing.then_some((BLITS_PITCHES[channel], 1.0));
    }
    if inside(4800, 9900) {
        // 780 milliseconds of tone, then 300 milliseconds of break, four times; the right never breaks
        let broken = (place - samples_at(4800, sample_rate)) % samples_at(1080, sample_rate) >= samples_at(780, sample_rate);
        return (channel == 1 || (channel == 0 && !broken)).then_some((1000.0, 1.0));
    }
    inside(10_200, 13_200).then_some((2000.0, SIX_DECIBELS_LOWER))
}

/// What `channel` plays at `place` (samples) of the EBU signal on `layout`.
fn surround_voice_of_turns(layout: &Layout, channel: usize, place: u64, sample_rate: u64) -> Voice {
    if layout.low_frequency.contains(&channel) { return Some((80.0, 1.0)); }
    if within(place, 0, 3000, sample_rate) { return Some((1000.0, 1.0)); }
    if place < samples_at(3500, sample_rate) { return None; }
    let since = place - samples_at(3500, sample_rate);
    let turn = (since / sample_rate) as usize;
    let playing = layout.turns.get(turn) == Some(&channel) && since % sample_rate < sample_rate / 2;
    playing.then_some((1000.0, 1.0))
}

/// What `channel` of `layout` plays at `place` (samples from the start of the pattern). None: silence.
///
/// Why public: the tests and a host test read the edges here; `SurroundIdentity::fill` makes the samples from it.
pub fn surround_voice(layout: &Layout, signal: SurroundSignal, channel: usize, place: u64, sample_rate: u64) -> Voice {
    if channel >= layout.names.len() { return None; }
    match signal {
        SurroundSignal::Blits if layout.word == "5.1" => blits_voice(channel, place, sample_rate),
        SurroundSignal::Blits => None,
        SurroundSignal::EbuSurround => surround_voice_of_turns(layout, channel, place, sample_rate),
    }
}

/// The turns of a layout in words, for a face: "L C R Rs Ls".
pub fn turns_in_words(layout: &Layout) -> String {
    layout.turns.iter().map(|&channel| layout.names[channel]).collect::<Vec<_>>().join(" ")
}

/// The generator of one surround identity signal: it fills the channels of a flow, block by block.
pub struct SurroundIdentity {
    layout: &'static Layout,
    signal: SurroundSignal,
    amplitude: f64,
    sample_rate: u64,
    /// The place in the pattern of the next sample.
    place: u64,
}

/// The linear amplitude of a level in decibels under full scale; at −90 and under: silence.
fn amplitude_of(level_decibels: f64) -> f64 { if level_decibels <= -90.0 { 0.0 } else { 10f64.powf(level_decibels / 20.0) } }

impl SurroundIdentity {
    /// Makes a generator at the start of the pattern. A signal that does not fit the layout plays the layout's own.
    pub fn new(layout: &'static Layout, signal: SurroundSignal, level_decibels: f64, sample_rate: u64) -> SurroundIdentity {
        let signal = if signal.fits(layout) { signal } else { SurroundSignal::default_for(layout) };
        SurroundIdentity { layout, signal, amplitude: amplitude_of(level_decibels), sample_rate: sample_rate.max(1), place: 0 }
    }
    /// Sets the layout, the signal and the level; the place in the pattern is kept modulo the new length.
    pub fn set(&mut self, layout: &'static Layout, signal: SurroundSignal, level_decibels: f64) {
        let place = self.place;
        *self = SurroundIdentity::new(layout, signal, level_decibels, self.sample_rate);
        self.place = place % self.cycle_samples();
    }
    /// The layout that plays.
    pub fn layout(&self) -> &'static Layout { self.layout }
    /// The signal that plays.
    pub fn signal(&self) -> SurroundSignal { self.signal }
    /// The length of the pattern in samples.
    pub fn cycle_samples(&self) -> u64 { samples_at(cycle_milliseconds(self.layout, self.signal), self.sample_rate) }
    /// The place in the pattern of the next sample.
    pub fn place(&self) -> u64 { self.place }
    /// Puts the generator where the clock is: `sample` is the sample count since 1970.
    ///
    /// Why the caller decides when: a correction in the middle of a tone can click, so the caller corrects in silence
    /// or at the start of a pattern.
    pub fn set_position(&mut self, sample: u64) { self.place = sample % self.cycle_samples(); }
    /// How far the generator is from the clock, in samples (the shorter way round the pattern).
    pub fn distance_from(&self, sample: u64) -> u64 {
        let cycle = self.cycle_samples();
        let ahead = (sample % cycle + cycle - self.place) % cycle;
        ahead.min(cycle - ahead)
    }
    /// Fills the next block: `channels[n]` is channel n of the layout, each of one length. Channels past the layout
    /// are silent. It allocates nothing.
    pub fn fill(&mut self, channels: &mut [Vec<f64>]) {
        let frames = channels.iter().map(Vec::len).min().unwrap_or(0);
        let cycle = self.cycle_samples();
        for frame in 0..frames {
            let seconds = self.place as f64 / self.sample_rate as f64;
            for (channel, samples) in channels.iter_mut().enumerate() {
                samples[frame] = match surround_voice(self.layout, self.signal, channel, self.place, self.sample_rate) {
                    Some((hertz, gain)) => self.amplitude * gain * (std::f64::consts::TAU * hertz * seconds).sin(),
                    None => 0.0,
                };
            }
            self.place = (self.place + 1) % cycle;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u64 = 48_000;

    /// The first sample of each run of the left and of the right over one cycle, in milliseconds: (place, left, right).
    fn stereo_edges(identity: StereoIdentity, sample_rate: u64) -> Vec<(u64, bool, bool)> {
        let cycle = samples_at(identity.cycle_milliseconds(), sample_rate);
        let mut edges = Vec::new();
        let mut last = None;
        for sample in 0..cycle {
            let now = stereo_gate(identity, sample, sample_rate);
            if last != Some(now) {
                assert_eq!(sample * 1000 % sample_rate, 0, "an edge between two milliseconds at sample {sample}");
                edges.push((sample * 1000 / sample_rate, now.0, now.1));
            }
            last = Some(now);
        }
        edges
    }

    #[test]
    fn the_stereo_patterns_have_each_edge_of_the_table_to_the_sample() {
        for sample_rate in [48_000, 44_100, 96_000] {
            assert_eq!(stereo_edges(StereoIdentity::EbuStereo, sample_rate), vec![(0, false, true), (250, true, true)]);
            assert_eq!(stereo_edges(StereoIdentity::Glits, sample_rate),
                vec![(0, false, true), (250, true, true), (500, true, false), (750, true, true), (1000, true, false), (1250, true, true)]);
        }
        // the sample before an edge and the sample of the edge
        assert_eq!(stereo_gate(StereoIdentity::EbuStereo, 11_999, RATE), (false, true));
        assert_eq!(stereo_gate(StereoIdentity::EbuStereo, 12_000, RATE), (true, true));
        // the pattern repeats from the count since 1970: 3 seconds and 4 seconds
        assert_eq!(stereo_gate(StereoIdentity::EbuStereo, 3 * RATE * 1_000_000 + 100, RATE), (false, true));
        assert_eq!(stereo_gate(StereoIdentity::Glits, 4 * RATE * 1_000_000 + 24_000, RATE), (true, false));
        // no pattern: always on
        assert_eq!(stereo_gate(StereoIdentity::None, 5, RATE), (true, true));
    }

    #[test]
    fn the_stereo_tone_has_the_gaps_of_the_gate_and_no_click() {
        let amplitude = 10f64.powf(-18.0 / 20.0);
        let largest_step = amplitude * std::f64::consts::TAU * 1000.0 / RATE as f64;
        let start = 1_800_000_000u64 * RATE;
        let (mut before_left, mut before_right) = stereo_pair(StereoIdentity::Glits, start - 1, RATE, (1000.0, 1000.0), amplitude);
        for sample in start..start + 8 * RATE {
            let (left, right) = stereo_pair(StereoIdentity::Glits, sample, RATE, (1000.0, 1000.0), amplitude);
            let (left_on, right_on) = stereo_gate(StereoIdentity::Glits, sample, RATE);
            assert!(left_on || left == 0.0, "the left plays in its gap");
            assert!(right_on || right == 0.0, "the right plays in its gap");
            assert!((left - before_left).abs() <= largest_step * 1.01 && (right - before_right).abs() <= largest_step * 1.01, "a click at {sample}");
            (before_left, before_right) = (left, right);
        }
        // a pitch of 0 is silence; the two sides may have two pitches
        assert_eq!(stereo_pair(StereoIdentity::EbuStereo, start + 20_000, RATE, (0.0, 4000.0), amplitude).0, 0.0);
        assert!(stereo_pair(StereoIdentity::EbuStereo, start + 20_003, RATE, (0.0, 4000.0), amplitude).1.abs() > 0.01);
    }

    #[test]
    fn a_generator_jumps_to_the_clock_only_when_the_drift_is_heard() {
        let cycle = 3 * RATE;
        assert_eq!(locked_count(1000, 1096, cycle, 96), 1000, "2 milliseconds: it goes on");
        assert_eq!(locked_count(1000, 1097, cycle, 96), 1097);
        assert_eq!(locked_count(1000, 904, cycle, 96), 1000);
        assert_eq!(locked_count(1000, 903, cycle, 96), 903);
        assert_eq!(locked_count(50, 7 * cycle + 60, cycle, 96), 50, "the same place in a later pattern");
        assert_eq!(locked_count(cycle - 10, 10, cycle, 96), cycle - 10, "across the end of the pattern");
        assert_eq!(locked_count(5, 999_999, 0, 96), 5, "no pattern: no clock");
        let now = clock_sample(RATE);
        assert!(now > 1_700_000_000 * RATE, "the clock counts from 1970");
    }

    #[test]
    fn the_words_of_the_patterns() {
        for identity in [StereoIdentity::None, StereoIdentity::EbuStereo, StereoIdentity::Glits] {
            assert_eq!(StereoIdentity::from_word(identity.word()), Some(identity));
        }
        assert_eq!(StereoIdentity::from_word("left_once"), None);
        for signal in [SurroundSignal::Blits, SurroundSignal::EbuSurround] {
            assert_eq!(SurroundSignal::from_word(signal.word()), Some(signal));
        }
        assert_eq!(SurroundSignal::from_word("spoken"), None);
        assert_eq!(layout("9.1.6"), None);
    }

    #[test]
    fn each_layout_names_each_channel_one_time() {
        let counts = [("5.1", 6, 5), ("7.1", 8, 7), ("7.1.4", 12, 11), ("22.2", 24, 22)];
        for (word, channels, main) in counts {
            let layout = layout(word).expect("a layout");
            assert_eq!((layout.names.len(), layout.turns.len()), (channels, main), "{word}");
            let mut seen: Vec<usize> = layout.turns.iter().chain(layout.low_frequency).copied().collect();
            seen.sort_unstable();
            assert_eq!(seen, (0..channels).collect::<Vec<_>>(), "{word}: a channel is in no turn, or in two");
            assert_eq!(cycle_milliseconds(layout, SurroundSignal::EbuSurround), 4000 + 1000 * main as u64);
        }
        assert_eq!(turns_in_words(layout("5.1").unwrap()), "L C R Rs Ls");
        assert_eq!(turns_in_words(layout("7.1.4").unwrap()), "L C R Rs Rrs Lrs Ls Ltf Rtf Rtr Ltr");
        assert!(turns_in_words(layout("22.2").unwrap()).starts_with("FL FLc FC FRc FR SiR BR BC BL SiL TpFL TpFC TpFR"));
        assert!(turns_in_words(layout("22.2").unwrap()).ends_with("TpC BtFL BtFC BtFR"));
    }

    /// The runs of one channel over one cycle: (from, until, hertz) in milliseconds.
    fn runs(layout: &Layout, signal: SurroundSignal, channel: usize) -> Vec<(u64, u64, f64)> {
        let cycle = samples_at(cycle_milliseconds(layout, signal), RATE);
        let mut found: Vec<(u64, u64, f64)> = Vec::new();
        let mut open: Option<(u64, f64)> = None;
        for place in 0..=cycle {
            let voice = if place < cycle { surround_voice(layout, signal, channel, place, RATE) } else { None };
            match (open, voice) {
                (None, Some((hertz, _))) => open = Some((place, hertz)),
                (Some((from, hertz)), None) => { found.push((from * 1000 / RATE, place * 1000 / RATE, hertz)); open = None; }
                (Some((from, hertz)), Some((now, _))) if now != hertz => { found.push((from * 1000 / RATE, place * 1000 / RATE, hertz)); open = Some((place, now)); }
                _ => {}
            }
        }
        found
    }

    #[test]
    fn blits_has_each_edge_of_the_table() {
        let five_one = layout("5.1").unwrap();
        let of = |channel| runs(five_one, SurroundSignal::Blits, channel);
        let last = (10_200, 13_200, 2000.0);
        assert_eq!(of(0), vec![(0, 600, 880.0), (4800, 5580, 1000.0), (5880, 6660, 1000.0), (6960, 7740, 1000.0), (8040, 8820, 1000.0), (9120, 9900, 1000.0), last]);
        assert_eq!(of(1), vec![(800, 1400, 880.0), (4800, 9900, 1000.0), last]);
        assert_eq!(of(2), vec![(1600, 2200, 1320.0), last]);
        assert_eq!(of(3), vec![(2400, 3000, 82.5), last]);
        assert_eq!(of(4), vec![(3200, 3800, 660.0), last]);
        assert_eq!(of(5), vec![(4000, 4600, 660.0), last]);
        assert_eq!(cycle_milliseconds(five_one, SurroundSignal::Blits), 13_400);
        // the last part is 6 decibels lower; the others are at the level
        assert_eq!(surround_voice(five_one, SurroundSignal::Blits, 2, samples_at(11_000, RATE), RATE), Some((2000.0, SIX_DECIBELS_LOWER)));
        assert!((20.0 * SIX_DECIBELS_LOWER.log10() + 6.0).abs() < 1e-9);
        // BLITS is for 5.1 only: on another layout there is no such signal, and the generator plays the layout's own
        assert_eq!(surround_voice(layout("7.1").unwrap(), SurroundSignal::Blits, 0, 0, RATE), None);
        assert_eq!(SurroundIdentity::new(layout("7.1").unwrap(), SurroundSignal::Blits, -18.0, RATE).signal(), SurroundSignal::EbuSurround);
    }

    #[test]
    fn the_surround_signal_gives_each_main_channel_its_turn() {
        for layout in &LAYOUTS {
            for (turn, &channel) in layout.turns.iter().enumerate() {
                let from = 3500 + 1000 * turn as u64;
                assert_eq!(runs(layout, SurroundSignal::EbuSurround, channel), vec![(0, 3000, 1000.0), (from, from + 500, 1000.0)], "{} {}", layout.word, layout.names[channel]);
            }
            let cycle = cycle_milliseconds(layout, SurroundSignal::EbuSurround);
            for &channel in layout.low_frequency {
                assert_eq!(runs(layout, SurroundSignal::EbuSurround, channel), vec![(0, cycle, 80.0)], "{}", layout.word);
            }
            // the last second of the pattern is silent on each main channel
            for &channel in layout.turns {
                assert_eq!(surround_voice(layout, SurroundSignal::EbuSurround, channel, samples_at(cycle - 500, RATE), RATE), None);
            }
        }
    }

    /// One cycle of a generator, in blocks of `block` frames.
    fn one_cycle(generator: &mut SurroundIdentity, block: usize) -> Vec<Vec<f64>> {
        let channels = generator.layout().names.len();
        let total = generator.cycle_samples() as usize;
        let mut whole = vec![Vec::with_capacity(total); channels];
        let mut done = 0;
        while done < total {
            let frames = block.min(total - done);
            let mut part = vec![vec![0.0; frames]; channels];
            generator.fill(&mut part);
            for (channel, samples) in part.into_iter().enumerate() { whole[channel].extend(samples); }
            done += frames;
        }
        whole
    }

    #[test]
    fn the_samples_are_the_same_for_any_block_size_and_at_the_level() {
        let five_one = layout("5.1").unwrap();
        let whole = one_cycle(&mut SurroundIdentity::new(five_one, SurroundSignal::Blits, -18.0, RATE), 13_400 * 48);
        for block in [1usize << 6, 441, 4800] {
            let parts = one_cycle(&mut SurroundIdentity::new(five_one, SurroundSignal::Blits, -18.0, RATE), block);
            assert!(parts == whole, "a block of {block} frames gives other samples");
        }
        let peak = |samples: &[f64]| samples.iter().fold(0.0f64, |most, sample| most.max(sample.abs()));
        let level = |amplitude: f64| 20.0 * amplitude.log10();
        assert!((level(peak(&whole[0][..28_800])) + 18.0).abs() < 0.01, "880 Hz on L is not at -18 dBFS");
        assert!((level(peak(&whole[2][samples_at(10_200, RATE) as usize..])) + 24.0).abs() < 0.01, "2 kHz is not 6 dB lower");
        assert_eq!(peak(&whole[2][..samples_at(1600, RATE) as usize]), 0.0, "C is silent before its turn");
        // each tone starts and stops near zero: no step larger than one sample of the fastest tone at this level
        let largest_step = 10f64.powf(-18.0 / 20.0) * std::f64::consts::TAU * 2000.0 / RATE as f64;
        for samples in &whole {
            let mut before = 0.0;
            for &sample in samples.iter().chain(std::iter::once(&0.0)) {
                assert!((sample - before).abs() <= largest_step * 1.01, "a click: {before} then {sample}");
                before = sample;
            }
        }
    }

    #[test]
    fn the_surround_signal_has_no_click_and_follows_the_clock() {
        let wide = layout("22.2").unwrap();
        let mut generator = SurroundIdentity::new(wide, SurroundSignal::EbuSurround, -18.0, RATE);
        let whole = one_cycle(&mut generator, 4800);
        assert_eq!(generator.place(), 0, "one cycle ends where it began");
        let largest_step = 10f64.powf(-18.0 / 20.0) * std::f64::consts::TAU * 1000.0 / RATE as f64;
        for &channel in wide.turns {
            let mut before = 0.0;
            for &sample in &whole[channel] {
                assert!((sample - before).abs() <= largest_step * 1.01, "a click on {}", wide.names[channel]);
                before = sample;
            }
        }
        // two generators that are put on the same clock play the same samples
        let now = 1_800_000_000u64 * RATE + 12_345;
        let mut first = SurroundIdentity::new(wide, SurroundSignal::EbuSurround, -18.0, RATE);
        let mut second = SurroundIdentity::new(wide, SurroundSignal::EbuSurround, -18.0, RATE);
        first.set_position(now);
        second.set_position(now);
        assert_eq!(first.distance_from(now), 0);
        assert_eq!(first.distance_from(now + 96), 96);
        assert_eq!(first.distance_from(now - 96), 96);
        let (mut one, mut other) = (vec![vec![0.0; 480]; 24], vec![vec![0.0; 480]; 24]);
        first.fill(&mut one);
        second.fill(&mut other);
        assert!(one == other);
        // a change of layout keeps a place inside the new pattern; a level of -90 is silence
        first.set(layout("5.1").unwrap(), SurroundSignal::Blits, -90.0);
        assert!(first.place() < first.cycle_samples());
        let mut silent = vec![vec![1.0; 64]; 8];
        first.fill(&mut silent);
        assert!(silent.iter().all(|samples| samples.iter().all(|&sample| sample == 0.0)), "also the channels past the layout");
    }

    /// A host test: finds which channel of a received 5.1 is which, from the order of the turns alone.
    fn order_heard(received: &[Vec<f64>], layout: &Layout) -> Vec<usize> {
        let window = (RATE / 2) as usize;
        layout.turns.iter().enumerate().map(|(turn, _)| {
            let from = samples_at(3500 + 1000 * turn as u64, RATE) as usize;
            let energy = |samples: &Vec<f64>| samples[from..from + window].iter().map(|sample| sample * sample).sum::<f64>();
            let loudest = layout.turns.iter().copied().max_by(|&one, &other| energy(&received[one]).total_cmp(&energy(&received[other])));
            loudest.expect("a main channel")
        }).collect()
    }

    #[test]
    fn a_host_finds_two_swapped_channels() {
        let five_one = layout("5.1").unwrap();
        let sent = one_cycle(&mut SurroundIdentity::new(five_one, SurroundSignal::EbuSurround, -18.0, RATE), 4800);
        assert_eq!(order_heard(&sent, five_one), five_one.turns.to_vec(), "a straight path: the turns arrive in order");
        let mut crossed = sent.clone();
        crossed.swap(4, 5); // Ls and Rs crossed
        assert_eq!(order_heard(&crossed, five_one), vec![0, 2, 1, 4, 5], "the crossed pair arrives in the wrong order");
        // the stereo patterns: the side that drops first is the left; crossed, the right drops first
        let first_drop = |swapped: bool| (0..4 * RATE).find_map(|sample| {
            let (left, right) = stereo_gate(StereoIdentity::Glits, sample, RATE);
            let (left, right) = if swapped { (right, left) } else { (left, right) };
            (!left || !right).then_some(if left { "right" } else { "left" })
        });
        assert_eq!(first_drop(false), Some("left"));
        assert_eq!(first_drop(true), Some("right"));
    }
}
