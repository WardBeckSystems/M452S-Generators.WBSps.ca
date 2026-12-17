// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The LTC reader (the Tap's TC-R): PCM in, the words that it closes out.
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
    /// The eight user-bit groups as hex, group 1 first ("00000000").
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
    /// Reads a word from its 80 bits. `g` is the frames for each label (`group()`), from the rate that the reader hears.
    ///
    /// Why: the decoder makes a `Word` when the sync word closes; the tests in ltc.rs read generated words.
    pub(super) fn of(b: &[bool; 80], at: u64, g: u32) -> Word {
        let n = |at: usize, w: usize| (0..w).map(|j| (b[at + j] as u32) << j).sum::<u32>();
        let sub = if g > 1 { b[27] as u32 + 2 * (b[43] as u32) * (g > 2) as u32 } else { 0 };
        let tc = Tc { h: n(56, 2) * 10 + n(48, 4), m: n(40, 3) * 10 + n(32, 4), s: n(24, 3) * 10 + n(16, 4), f: (n(8, 2) * 10 + n(0, 4)) * g + sub };
        let user: String = (0..8).map(|g| format!("{:X}", n(4 + 8 * g, 4))).collect();
        Word {
            tc,
            drop: b[10],
            colour: b[11],
            user,
            flags: [b[27], b[43], b[58], b[59]],
            parity_ok: b.iter().filter(|x| !**x).count() % 2 == 0,
            bits: *b,
            at,
        }
    }
}

/// The sync word, bits 64-79. Why: it closes each word.
const SYNC: [bool; 16] = [false, false, true, true, true, true, true, true, true, true, true, true, true, true, false, true];

/// The LTC reader: PCM in, one block at a time.
///
/// Why: the Tap's TC-R reader reads LTC from an input.
pub struct Decoder {
    rate: f64,
    /// The samples seen.
    n: u64,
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
    prev: f32,
}

impl Decoder {
    /// Makes a reader at `sample_rate`. Why: one for each TC-R input.
    pub fn new(sample_rate: u32) -> Self {
        let rate = sample_rate as f64;
        Decoder { rate, n: 0, high: false, last_edge: -1.0, cell: rate / 2400.0, half: false, bits: [false; 80], have: 0, peak: 0.0, prev: 0.0 }
    }

    /// Gives the bit cell that it learnt, in samples (the frame rate is sample_rate / (80 · cell)). Why: the API shows it.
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
    fn bit(&mut self, v: bool, out: &mut Vec<Word>) {
        self.bits.copy_within(1.., 0);
        self.bits[79] = v;
        self.have = (self.have + 1).min(80);
        if self.have == 80 && self.bits[64..] == SYNC {
            // The rate that it hears gives the frames in each label (above 40 fps: pairs; above 80: quads).
            let f = self.fps();
            let g = if f > 80.0 { 4 } else if f > 40.0 { 2 } else { 1 };
            out.push(Word::of(&self.bits, self.n, g));
            self.have = 16; // The sync word stays in the window: 64 more bits close the next word.
        }
    }

    /// Reads one interval between crossings (`d` samples) as a whole cell or a half cell, and learns the cell length.
    ///
    /// Why: biphase mark has one or two transitions in each cell.
    fn interval(&mut self, d: f64, out: &mut Vec<Word>) {
        // A lost carrier, or a crossing much too soon or too late: start again.
        if d > self.cell * 3.0 || d < 1.0 {
            self.half = false;
            self.have = 0;
            if d > 1.0 && d < self.rate / 1000.0 {
                self.cell = d; // Learn a new rate from a long interval.
            }
            return;
        }
        if d < self.cell * 0.75 {
            self.cell += 0.05 * (2.0 * d - self.cell);
            if self.half {
                self.half = false;
                self.bit(true, out);
            } else {
                self.half = true;
            }
        } else {
            self.cell += 0.05 * (d - self.cell);
            if self.half {
                // A half cell with no pair: out of step.
                self.half = false;
                self.have = 0;
            }
            self.bit(false, out);
        }
    }

    /// Reads a block, and gives the words that it closed. Why: the TC-R reader calls it for each block of its input.
    pub fn push(&mut self, x: &[f32]) -> Vec<Word> {
        let mut out = Vec::new();
        for &v in x {
            self.peak = (self.peak * 0.9999).max(v.abs());
            let th = (self.peak * 0.1).max(0.002);
            let cross = if self.high { v < -th } else { v > th };
            if cross {
                // The crossing between the last sample and this sample (linear).
                let frac = if (v - self.prev).abs() > 1e-9 { (-self.prev / (v - self.prev)).clamp(0.0, 1.0) as f64 } else { 0.5 };
                let at = self.n as f64 - 1.0 + frac;
                if self.last_edge >= 0.0 {
                    let d = at - self.last_edge;
                    self.interval(d, &mut out);
                }
                self.last_edge = at;
                self.high = !self.high;
            }
            self.prev = v;
            self.n += 1;
        }
        out
    }
}

/// Gives the frame rate that a run of words shows: the highest frame label seen + 1, drop frame from the flag
/// (30 + DF = 29.97, 60 + DF = 59.94).
///
/// Why: the TC-R reader shows the rate by the labels, as an LTC reader does.
pub fn rate_of(max_frame: u32, drop: bool) -> String {
    match (max_frame + 1, drop) {
        (30, true) => "29.97 DF".into(),
        (60, true) => "59.94 DF".into(),
        (n, _) => n.to_string(),
    }
}
