// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The LTC (Linear Timecode) reader (the Tap's TC-R): PCM (pulse-code modulation) in, the words that it closes out.
//!
//! It finds the zero crossings, with hysteresis. Each interval is a whole bit cell (0) or half of one (two halves: 1),
//! against a cell length that it learns as it goes (24 … 100 fps at each sample rate). It shifts the bits in until the
//! sync word closes a word. It reads forwards only (it does not read a word played backwards).
//!
//! Why a separate file: reading LTC is a different job from making it (ltc.rs). Used by: ltc.rs (re-exported as
//! `ltc::Decoder`, `ltc::Word`, `ltc::rate_of`), the Tap's TC-R reader.

use super::Tc;

/// A word as the reader reads it: the label, its flags, the user bits and the 80 bits.
///
/// Why: the TC-R reader shows the label and the user bits, and checks the parity.
#[derive(Clone, Debug, PartialEq)]
pub struct Word {
    /// The label of the frame.
    pub tc: Tc,
    /// The drop frame flag (bit 10).
    pub drop: bool,
    /// The colour frame flag (bit 11).
    pub colour: bool,
    /// The eight user-bit groups as hexadecimal digits, group 1 first ("00000000").
    pub user: String,
    /// Bits 27, 43, 58, 59 (the binary group flags and the phase correction; their roles change with the rate).
    pub flags: [bool; 4],
    /// True for an even number of zeros (the phase correction is correct).
    pub parity_ok: bool,
    /// The 80 bits, bit 0 first.
    pub bits: [bool; 80],
    /// The sample (since the decoder started) where the word ended.
    pub at: u64,
}

impl Word {
    /// Reads a word from its 80 bits. `frames_per_label` is the frames for each label (`group()`), from the rate that the
    /// reader hears.
    ///
    /// Why: the decoder makes a `Word` when the sync word closes; the tests in ltc.rs read generated words.
    pub(super) fn of(bits: &[bool; 80], at: u64, frames_per_label: u32) -> Word {
        let field = |at: usize, width: usize| (0..width).map(|bit| (bits[at + bit] as u32) << bit).sum::<u32>();
        let frame_in_group = if frames_per_label > 1 { bits[27] as u32 + 2 * (bits[43] as u32) * (frames_per_label > 2) as u32 } else { 0 };
        let tc = Tc {
            hours: field(56, 2) * 10 + field(48, 4),
            minutes: field(40, 3) * 10 + field(32, 4),
            seconds: field(24, 3) * 10 + field(16, 4),
            frames: (field(8, 2) * 10 + field(0, 4)) * frames_per_label + frame_in_group,
        };
        let user: String = (0..8).map(|group| format!("{:X}", field(4 + 8 * group, 4))).collect();
        Word {
            tc,
            drop: bits[10],
            colour: bits[11],
            user,
            flags: [bits[27], bits[43], bits[58], bits[59]],
            parity_ok: bits.iter().filter(|bit| !**bit).count() % 2 == 0,
            bits: *bits,
            at,
        }
    }
}

/// The sync word, bits 64-79. Why: it closes each word.
const SYNC: [bool; 16] = [false, false, true, true, true, true, true, true, true, true, true, true, true, true, false, true];

/// The LTC reader: pulse-code modulation in, one block at a time.
///
/// Why: the Tap's TC-R reader reads LTC from an input.
pub struct Decoder {
    rate: f64,
    /// The samples seen.
    samples_seen: u64,
    /// The level: high, and the last crossing (a fractional sample).
    high: bool,
    last_edge: f64,
    /// The bit cell that it learnt, in samples.
    cell: f64,
    /// A half cell that waits for its pair.
    half: bool,
    bits: [bool; 80],
    have: usize,
    /// The running peak (for the hysteresis).
    peak: f32,
    /// The last sample (for the crossing between it and the next one).
    previous_sample: f32,
}

impl Decoder {
    /// Makes a reader at `sample_rate`. Why: one for each TC-R input.
    pub fn new(sample_rate: u32) -> Self {
        let rate = sample_rate as f64;
        Decoder { rate, samples_seen: 0, high: false, last_edge: -1.0, cell: rate / 2400.0, half: false, bits: [false; 80], have: 0, peak: 0.0, previous_sample: 0.0 }
    }

    /// Gives the bit cell that it learnt, in samples (the frame rate is sample_rate / (80 · cell)). Why: the API (application programming interface) shows it.
    pub fn cell(&self) -> f64 {
        self.cell
    }
    /// Gives the frames each second, from the cell that it learnt. Why: the reader shows the rate that it hears.
    pub fn fps(&self) -> f64 {
        self.rate / (80.0 * self.cell)
    }
    /// Gives the peak of the level (0 … 1). Why: the reader shows that a signal comes.
    pub fn peak(&self) -> f32 {
        self.peak
    }

    /// Shifts in one bit, and closes a word when the sync word is in place. Why: `interval` gives the bits.
    fn bit(&mut self, value: bool, out: &mut Vec<Word>) {
        self.bits.copy_within(1.., 0);
        self.bits[79] = value;
        self.have = (self.have + 1).min(80);
        if self.have == 80 && self.bits[64..] == SYNC {
            // The rate that it hears gives the frames in each label (above 40 fps: pairs; above 80: quads).
            let frames_per_second = self.fps();
            let frames_per_label = if frames_per_second > 80.0 { 4 } else if frames_per_second > 40.0 { 2 } else { 1 };
            out.push(Word::of(&self.bits, self.samples_seen, frames_per_label));
            self.have = 16; // The sync word stays in the window: 64 more bits close the next word.
        }
    }

    /// Reads one interval between crossings (`interval_length` samples) as a whole cell or a half cell, and learns the cell length.
    ///
    /// Why: biphase mark has one or two transitions in each cell.
    fn interval(&mut self, interval_length: f64, out: &mut Vec<Word>) {
        // A lost carrier, or a crossing much too soon or too late: start again.
        if interval_length > self.cell * 3.0 || interval_length < 1.0 {
            self.half = false;
            self.have = 0;
            if interval_length > 1.0 && interval_length < self.rate / 1000.0 {
                self.cell = interval_length; // Learn a new rate from a long interval.
            }
            return;
        }
        if interval_length < self.cell * 0.75 {
            self.cell += 0.05 * (2.0 * interval_length - self.cell);
            if self.half {
                self.half = false;
                self.bit(true, out);
            } else {
                self.half = true;
            }
        } else {
            self.cell += 0.05 * (interval_length - self.cell);
            if self.half {
                // A half cell with no pair: out of step.
                self.half = false;
                self.have = 0;
            }
            self.bit(false, out);
        }
    }

    /// Reads a block, and gives the words that it closed. Why: the TC-R reader calls it for each block of its input.
    pub fn push(&mut self, input: &[f32]) -> Vec<Word> {
        let mut out = Vec::new();
        for &sample in input {
            self.peak = (self.peak * 0.9999).max(sample.abs());
            let threshold = (self.peak * 0.1).max(0.002);
            let cross = if self.high { sample < -threshold } else { sample > threshold };
            if cross {
                // The crossing between the last sample and this sample (linear).
                let fraction = if (sample - self.previous_sample).abs() > 1e-9 { (-self.previous_sample / (sample - self.previous_sample)).clamp(0.0, 1.0) as f64 } else { 0.5 };
                let at = self.samples_seen as f64 - 1.0 + fraction;
                if self.last_edge >= 0.0 {
                    let interval_length = at - self.last_edge;
                    self.interval(interval_length, &mut out);
                }
                self.last_edge = at;
                self.high = !self.high;
            }
            self.previous_sample = sample;
            self.samples_seen += 1;
        }
        out
    }
}

/// Gives the frame rate that a run of words shows: the highest frame label seen + 1, drop frame from the flag
/// (30 + DF = 29.97, 60 + DF = 59.94).
///
/// Why: the TC-R reader shows the rate by the labels, as an LTC reader does.
pub fn rate_of(highest_frame: u32, drop: bool) -> String {
    match (highest_frame + 1, drop) {
        (30, true) => "29.97 DF".into(),
        (60, true) => "59.94 DF".into(),
        (frames_per_second, _) => frames_per_second.to_string(),
    }
}
