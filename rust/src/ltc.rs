// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! SMPTE (Society of Motion Picture and Television Engineers) ST 12-1 linear timecode (LTC (Linear Timecode)) as PCM (pulse-code modulation): the 80-bit word, biphase mark, 29.97 / 59.94 drop frame.
//!
//! Why: the Tap's TC24 … TC100 generators (user, 2026-12-06: "TC24 TC25 TC29 TC30 TC59 TC60 TC100") send LTC, and the
//! TC-R reader reads it back. This file holds the labels, the word and the generator. ltc/decode.rs holds the reader
//! (`Decoder`, `Word`, `rate_of`), re-exported here.
//!
//! Each sample is a pure function of its time of day (no state between blocks). The generator gets a sample's
//! position as samples since midnight. From exact integer ratios, it calculates the frame, the bit and the phase in the
//! bit. Thus:
//! - frame 00 bit 0 is on each second boundary of the reference (at the integer rates);
//! - two generators of the same rate on the same clock give the same samples;
//! - nothing drifts from block to block.
//!
//! The word (ST 12-1, bit 0 first): frame units 0-3, frame tens 8-9, drop frame 10, colour frame 11, seconds units
//! 16-19, tens 24-26, minutes units 32-35, tens 40-42, hours units 48-51, tens 56-57. User bits are in the eight groups
//! 4, 12, 20, 28, 36, 44, 52, 60. Then the binary group flags, and the biphase phase correction (bit 27 at 24 / 30, bit
//! 59 at 25 and at the high rates), set so that each word has an even number of zeros. The sync word is bits 64-79
//! (0011 1111 1111 1101).
//!
//! Above 30 fps, the frame field (two bits of tens: 0 … 39) cannot hold the frame. Thus the word counts frame groups,
//! one word for each frame. This is our own form: ST 12-1 §12 counts frame pairs at 50 / 60 fps too, but sends one
//! word for each pair (at half the frame rate), so a reader of ST 12-1 reads each of our labels twice:
//! - At 59.94 / 60: the frame pair (0 … 29), with bit 27 set on the second frame of the pair.
//! - At 100 (four 25 fps frames for each label, the same idea): the frame quad (0 … 24), with the frame in the quad in
//!   bits 27 (1) and 43 (2).
//!
//! Biphase mark: each bit cell starts with a transition; a 1 has a second transition at the half. With the phase
//! correction, each word starts at the same level. Thus the level of a sample is the parity of the transitions before
//! it in its word. Each output sample is the mean of the square wave over 50 microseconds around its instant (a box
//! filter). An edge is thus a ramp whose half-amplitude point is at the edge, with ST 12-1's rise time of
//! 40 ± 10 microseconds between 10 % and 90 %, at each sample rate. The level is half scale (−6 dBFS).

mod decode;
pub use decode::{rate_of, Decoder, Word};

/// One LTC rate: the XTM's (Ward-Beck XTM console) model number (TC24 …), the frames each second as a ratio, and drop frame.
///
/// Why: the generators, the reader and the API (application programming interface) select a rate by its `key`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rate {
    /// The name in the API ("29df").
    pub key: &'static str,
    /// The name of its generator ("TC29").
    pub model: &'static str,
    /// The frame rate is `num` (the numerator) / `den` (the denominator) each second. Both names are kept: the
    /// Studio-Clock module reads them.
    pub numerator: u64,
    /// The lower part of the frame rate.
    pub denominator: u64,
    /// True for drop frame labels.
    pub drop: bool,
}

impl Rate {
    /// Gives the frames each second of the labels (30 for 29.97). Why: the frame field counts to this number.
    pub fn nominal(&self) -> u64 {
        self.numerator.div_ceil(self.denominator)
    }
    /// Gives the real frames each second. Why: the reader and the tests compare rates.
    pub fn fps(&self) -> f64 {
        self.numerator as f64 / self.denominator as f64
    }
    /// Gives the name of the rate ("29.97 DF", "25"). Why: the face and `rate_of` show it.
    pub fn name(&self) -> String {
        let frames_per_second = self.fps();
        let text = if frames_per_second.fract() == 0.0 { format!("{frames_per_second:.0}") } else { format!("{frames_per_second:.2}") };
        if self.drop { format!("{text} DF") } else { text }
    }
}

/// The seven rates (user, 2026-12-06: "TC24 TC25 TC29 TC30 TC59 TC60 TC100").
///
/// Why: one TC generator for each rate.
pub const RATES: [Rate; 7] = [
    Rate { key: "24", model: "TC24", numerator: 24, denominator: 1, drop: false },
    Rate { key: "25", model: "TC25", numerator: 25, denominator: 1, drop: false },
    Rate { key: "29df", model: "TC29", numerator: 30000, denominator: 1001, drop: true },
    Rate { key: "30", model: "TC30", numerator: 30, denominator: 1, drop: false },
    Rate { key: "59df", model: "TC59", numerator: 60000, denominator: 1001, drop: true },
    Rate { key: "60", model: "TC60", numerator: 60, denominator: 1, drop: false },
    Rate { key: "100", model: "TC100", numerator: 100, denominator: 1, drop: false },
];

/// The seconds in one day (`DAY_S`: day, seconds; the name is kept, the timecode modules import it). Why: the labels
/// wrap at midnight.
pub const DAY_SECONDS: u64 = 86_400;
/// The output level: half scale, −6 dBFS. Why: each generator uses one fixed level, and the tests check it.
pub const LEVEL: f64 = 0.5;
/// The width of each edge, as a part of one second (1 / 20000 s = 50 microseconds, 40 microseconds from 10 % to 90 %).
/// Why: ST 12-1 §9.6.1 gives the rise time of the code.
const EDGES_EACH_SECOND: i128 = 20_000;

/// A timecode label: hours, minutes, seconds, frames (the field names `h`, `m`, `s`, `f` are kept: the timecode
/// modules build and read them). Why: the words carry it, and the reader gives it back.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Tc {
    /// Hours.
    pub hours: u32,
    /// Minutes.
    pub minutes: u32,
    /// Seconds.
    pub seconds: u32,
    /// Frames.
    pub frames: u32,
}

impl std::fmt::Display for Tc {
    /// Writes "HH:MM:SS:FF". Why: the face, the log and the tests show labels this way.
    fn fmt(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(formatter, "{:02}:{:02}:{:02}:{:02}", self.hours, self.minutes, self.seconds, self.frames)
    }
}

/// Gives the label of real frame `frame_number` since midnight. Drop frame removes 2 labels each minute at 29.97 and 4 at 59.94,
/// but not on each tenth minute.
///
/// Why: the generator and the API need the label of each frame.
pub fn label(rate: &Rate, frame_number: u64) -> Tc {
    let frames_per_second = rate.nominal();
    let label_number = if rate.drop {
        let dropped = frames_per_second / 15; // 2 at 30, 4 at 60.
        let per_ten_minutes = frames_per_second * 600 - 9 * dropped; // The real frames in ten minutes.
        let per_minute = frames_per_second * 60 - dropped; // The real frames in a minute with dropped labels.
        let (tens, remainder) = (frame_number / per_ten_minutes, frame_number % per_ten_minutes);
        let extra = if remainder < dropped { 0 } else { dropped * ((remainder - dropped) / per_minute) };
        frame_number + 9 * dropped * tens + extra
    } else {
        frame_number
    };
    let frames = label_number % frames_per_second;
    let seconds = label_number / frames_per_second;
    Tc { hours: ((seconds / 3600) % 24) as u32, minutes: ((seconds / 60) % 60) as u32, seconds: (seconds % 60) as u32, frames: frames as u32 }
}

/// Gives the frames for each label at a rate: 1 up to 30 fps, 2 at 59.94 / 60, 4 at 100.
///
/// Why: above 30 fps, the word counts frame groups (see the module comment).
pub fn group(nominal: u64) -> u32 {
    if nominal <= 30 { 1 } else if nominal % 30 == 0 { (nominal / 30) as u32 } else { (nominal / 25) as u32 }
}

/// Gives the 80 bits of a word (bit 0 first), with empty user bits. Why: the generator and the tests make words.
pub fn word(rate: &Rate, timecode: Tc) -> [bool; 80] {
    word_with_user_bits(rate, timecode, &UserBits::NONE)
}

/// The data in a word next to the time: the eight user-bit groups (group 1 first, one nibble each) and the binary group
/// flags BGF0 / BGF1 / BGF2 (BGF: binary group flag; the field `bgf` keeps its name, the LTC module builds it).
/// ST 12-1 puts them in bits 43 / 58 / 59 at 24 / 30 fps and 27 / 58 / 43 at 25. The high
/// rates do not carry them, because their bits 27 / 43 count the frame in its group.
///
/// Why: the Tap's TC (timecode) generators can carry the date and the time zone (ST 309).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct UserBits {
    /// The eight groups of 4 bits, group 1 first.
    pub groups: [u8; 8],
    /// The binary group flags BGF0, BGF1, BGF2.
    pub binary_group_flags: [bool; 3],
}

impl UserBits {
    /// No user bits. Why: the default of each word.
    pub const NONE: UserBits = UserBits { groups: [0; 8], binary_group_flags: [false; 3] };

    /// Gives the SMPTE ST 309 date and time zone (YYMMDD form): groups 1-2 the day, 3-4 the month, 5-6 the year (units
    /// first), 7-8 the zone code. BGF2 is set (BGF0 clear) to tell a reader. `zone_minutes` is east of UTC (Coordinated
    /// Universal Time). Whole hours have their codes (00 UTC, 01 … 12 = UTC-1 … -12, 13 = +13, 14 … 25 = +12 … +1, in
    /// BCD (binary-coded decimal)); other zones are 39 (undefined).
    ///
    /// Why: the timecode that is recorded must carry its date.
    pub fn st309(year: u32, month: u32, day: u32, zone_minutes: i32) -> UserBits {
        let code: u8 = if zone_minutes % 60 != 0 {
            0x39
        } else {
            let hours = zone_minutes / 60;
            let zone_number = match hours { 0 => 0, -12..=-1 => -hours, 13 => 13, 1..=12 => 26 - hours, _ => -1 };
            if zone_number < 0 { 0x39 } else { ((zone_number / 10) << 4 | zone_number % 10) as u8 }
        };
        let year = year % 100;
        UserBits {
            groups: [(day % 10) as u8, (day / 10) as u8, (month % 10) as u8, (month / 10) as u8, (year % 10) as u8, (year / 10) as u8, code & 0xF, code >> 4],
            binary_group_flags: [false, false, true],
        }
    }

    /// Gives the groups as hexadecimal digits, group 1 first (as `Word::user` reads them; the name `hex` is kept, the LTC
    /// module calls it). Why: the API and the tests compare them.
    pub fn hexadecimal(&self) -> String {
        self.groups.iter().map(|group| format!("{:X}", group & 0xF)).collect()
    }
}

/// Gives the 80 bits of a word (bit 0 first) that carries `user_bits`. Why: the generator builds each word with its user bits.
pub fn word_with_user_bits(rate: &Rate, timecode: Tc, user_bits: &UserBits) -> [bool; 80] {
    let frames_per_label = group(rate.nominal());
    let frame_in_group = timecode.frames % frames_per_label;
    let timecode = Tc { frames: timecode.frames / frames_per_label, ..timecode };
    let mut bits = [false; 80];
    let mut put = |at: usize, width: usize, value: u32| (0..width).for_each(|bit| bits[at + bit] = value >> bit & 1 == 1);
    put(0, 4, timecode.frames % 10);
    put(8, 2, timecode.frames / 10);
    put(16, 4, timecode.seconds % 10);
    put(24, 3, timecode.seconds / 10);
    put(32, 4, timecode.minutes % 10);
    put(40, 3, timecode.minutes / 10);
    put(48, 4, timecode.hours % 10);
    put(56, 2, timecode.hours / 10);
    for (group_index, nibble) in user_bits.groups.iter().enumerate() {
        put(4 + 8 * group_index, 4, *nibble as u32 & 0xF);
    }
    bits[10] = rate.drop;
    if frames_per_label == 1 {
        let (flag_zero, flag_two) = if rate.nominal() == 25 { (27, 43) } else { (43, 59) };
        bits[flag_zero] = user_bits.binary_group_flags[0];
        bits[58] = user_bits.binary_group_flags[1];
        bits[flag_two] = user_bits.binary_group_flags[2];
    }
    if frames_per_label > 1 {
        bits[27] = frame_in_group & 1 == 1;
        bits[43] = frame_in_group & 2 == 2;
    }
    // The sync word: 0011 1111 1111 1101.
    for (offset, sync_bit) in [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1].iter().enumerate() {
        bits[64 + offset] = *sync_bit == 1;
    }
    let correction = if rate.nominal() % 25 == 0 || frames_per_label > 1 { 59 } else { 27 };
    bits[correction] = false;
    let ones = bits.iter().filter(|bit| **bit).count();
    bits[correction] = ones % 2 == 1; // An even number of ones (and of zeros) in the word.
    bits
}

/// The sample source of one generator: the rate, the PCM (pulse-code modulation) rate, and the frame that it built last (it builds a word one
/// time for each frame).
///
/// Why: each TC generator flow of the Tap has one.
pub struct Ltc {
    /// The frame rate.
    pub rate: Rate,
    /// The user bits that each word carries (`set_user`).
    user: UserBits,
    /// The sample rate (hertz).
    pub sample_rate: u64,
    frame: u64,
    bits: [bool; 80],
    /// The level before each bit cell (the biphase transitions before it in the word).
    starts: [bool; 80],
}

impl Ltc {
    /// Makes a generator at `rate` and `sample_rate`. Why: one for each TC flow.
    pub fn new(rate: Rate, sample_rate: u32) -> Self {
        let mut generator = Ltc { rate, user: UserBits::NONE, sample_rate: sample_rate as u64, frame: u64::MAX, bits: [false; 80], starts: [false; 80] };
        generator.build(0);
        generator
    }

    /// Builds the word of `frame` and the level before each of its cells. Why: `level` reads them for each sub-sample.
    fn build(&mut self, frame: u64) {
        self.frame = frame;
        self.bits = word_with_user_bits(&self.rate, label(&self.rate, frame), &self.user);
        let mut level = false;
        for cell in 0..80 {
            level = !level; // The opening transition of the cell.
            self.starts[cell] = level;
            if self.bits[cell] {
                level = !level;
            }
        }
    }

    /// Sets the user bits from the next word. When they change, the current word is built again.
    ///
    /// Why: the Tap sets the date and the time zone (`UserBits::st309`).
    pub fn set_user(&mut self, user_bits: UserBits) {
        if user_bits != self.user {
            self.user = user_bits;
            let frame = self.frame;
            self.build(frame);
        }
    }

    /// Gives the level of half bit cell `half_cell` since midnight (true: high), and whether it starts with a transition.
    /// Why: `value` shapes the edge between this half cell and the one before it.
    fn half_cell(&mut self, half_cell: u64) -> (bool, bool) {
        let (frame, bit, second_half) = (half_cell / 160, (half_cell % 160 / 2) as usize, half_cell % 2 == 1);
        if frame != self.frame {
            self.build(frame);
        }
        (self.starts[bit] ^ (second_half && self.bits[bit]), !second_half || self.bits[bit])
    }

    /// Gives sample `day_sample` since midnight as half cells in an exact ratio: (numerator, denominator).
    /// Why: `value` and `flat` place the sample between the edges without rounding.
    fn position(&self, day_sample: u64) -> (i128, i128) {
        (day_sample as i128 * (self.rate.numerator * 160) as i128, (self.sample_rate * self.rate.denominator) as i128)
    }

    /// Gives the value of sample `day_sample` since midnight: ±LEVEL, or a point on the ramp of the nearest edge.
    /// Why: `fill` takes it at each sample with an edge.
    fn value(&mut self, day_sample: u64) -> f64 {
        let (numerator, denominator) = self.position(day_sample);
        let edge = (2 * numerator + denominator) / (2 * denominator); // The nearest half cell boundary.
        let (high, transition) = self.half_cell(edge as u64);
        let level = if high { LEVEL } else { -LEVEL };
        if !transition {
            return level;
        }
        // The distance from the edge, in edge widths: (numerator − edge · denominator) / (160 · fps · sample_rate) seconds.
        let widths = ((numerator - edge * denominator) * EDGES_EACH_SECOND) as f64 / (self.sample_rate as i128 * (self.rate.numerator * 160) as i128) as f64;
        level * (2.0 * widths).clamp(-1.0, 1.0)
    }

    /// Gives the number of samples from sample `day_sample` that are all before the ramp of the next edge (0: the sample
    /// is on a ramp, or past it). Why: the value cannot change between two ramps, so `fill` does not work out each sample.
    fn flat(&self, day_sample: u64) -> u64 {
        let (numerator, denominator) = self.position(day_sample);
        let next_edge = numerator / denominator + 1;
        // The ramp starts half an edge width before the edge: in samples, the edge's own place less sample rate / 40000.
        let samples_each_second = self.sample_rate as i128;
        let ratio = (self.rate.numerator * 160) as i128;
        let ramp_start = (next_edge * denominator * 2 * EDGES_EACH_SECOND - samples_each_second * ratio).div_euclid(ratio * 2 * EDGES_EACH_SECOND);
        let previous_ramp_end = ((next_edge - 1) * denominator * 2 * EDGES_EACH_SECOND + samples_each_second * ratio).div_euclid(ratio * 2 * EDGES_EACH_SECOND);
        if (day_sample as i128) <= previous_ramp_end {
            return 0;
        }
        (ramp_start - day_sample as i128).max(0) as u64
    }

    /// Fills `out.len()` samples, from sample `day_sample` since midnight (it wraps at midnight).
    ///
    /// Why: the timecode flow writes one block at a time, from the house clock. It works from edge to edge (about 10 samples
    /// at 30 frames a second): 8 long divisions for each sample made the always-on timecode the first cost of an idle Tap
    /// (Ward-Beck-Audio-Tap#38). The samples are the same, to the bit.
    pub fn fill(&mut self, day_sample: u64, out: &mut [f64]) {
        let day = DAY_SECONDS * self.sample_rate;
        let mut written = 0;
        while written < out.len() {
            let sample = (day_sample + written as u64) % day;
            let run = self.flat(sample).min(day - sample).min((out.len() - written) as u64).max(1) as usize;
            let value = self.value(sample);
            out[written..written + run].fill(value);
            written += run;
        }
    }

    /// Gives the label at sample `day_sample` since midnight. Why: the face and the API show the label now.
    pub fn label_at(&self, day_sample: u64) -> Tc {
        let frame_number = (day_sample % (DAY_SECONDS * self.sample_rate)) as u128 * self.rate.numerator as u128 / (self.sample_rate * self.rate.denominator) as u128;
        label(&self.rate, frame_number as u64)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn st309_user_bits() {
        let user_bits = UserBits::st309(2026, 12, 10, -5 * 60);
        assert_eq!(user_bits.hexadecimal(), "01216250", "day 10, month 12, year 26, zone 05 (UTC-5)");
        assert_eq!(UserBits::st309(2026, 1, 2, 60).hexadecimal(), "20106252", "UTC+1 = 25");
        assert_eq!(UserBits::st309(2026, 1, 2, 330).hexadecimal(), "20106293", "half hours undefined (39)");
        for key in ["24", "25", "29df", "30"] {
            let rate = rate_by_key(key);
            let bits = word_with_user_bits(&rate, Tc { hours: 1, minutes: 2, seconds: 3, frames: 4 }, &user_bits);
            let read_back = Word::of(&bits, 0, 1);
            assert_eq!(read_back.user, "01216250", "{key}: the groups read back");
            assert!(read_back.parity_ok, "{key}: still an even word");
            let (flag_zero, flag_two) = if key == "25" { (27, 43) } else { (43, 59) };
            assert!(bits[flag_two] && !bits[flag_zero], "{key}: BGF2 set, BGF0 clear");
        }
    }

    fn rate_by_key(key: &str) -> Rate {
        *RATES.iter().find(|rate| rate.key == key).unwrap()
    }

    /// `fill` from edge to edge gives the same samples as the value of each sample, to the bit, at each rate, in blocks of
    /// any size and over midnight (Ward-Beck-Audio-Tap#38).
    #[test]
    fn fill_is_the_mean_of_each_sample() {
        for rate in RATES {
            for sample_rate in [44_100u32, 48_000, 96_000] {
                let day = DAY_SECONDS * sample_rate as u64;
                for (start, sample_count) in [(0, 9_000), (12_345_677, 241), (day - 3_001, 7_000), (day / 2 + 7, 1)] {
                    let (mut filled, mut reference) = (Ltc::new(rate, sample_rate), Ltc::new(rate, sample_rate));
                    let mut out = vec![9.0; sample_count];
                    filled.fill(start, &mut out);
                    for (offset, output) in out.iter().enumerate() {
                        let want = reference.value((start + offset as u64) % day);
                        assert_eq!(output.to_bits(), want.to_bits(), "{} at {sample_rate} hertz, sample {start} + {offset}", rate.key);
                    }
                }
            }
        }
    }

    #[test]
    fn drop_frame_labels() {
        let drop_frame = rate_by_key("29df");
        assert_eq!(label(&drop_frame, 1799).to_string(), "00:00:59:29");
        assert_eq!(label(&drop_frame, 1800).to_string(), "00:01:00:02"); // 00 and 01 dropped
        assert_eq!(label(&drop_frame, 17982).to_string(), "00:10:00:00"); // not on the tenth minute
        assert_eq!(label(&drop_frame, 107892).to_string(), "01:00:00:00"); // 108 frames an hour
        let drop_frame_60 = rate_by_key("59df");
        assert_eq!(label(&drop_frame_60, 3600).to_string(), "00:01:00:04");
        assert_eq!(label(&rate_by_key("25"), 25 * 3661 + 7).to_string(), "01:01:01:07");
    }

    #[test]
    fn word_sync_and_even_parity() {
        for rate in RATES {
            let bits = word(&rate, Tc { hours: 23, minutes: 59, seconds: 59, frames: (rate.nominal() - 1) as u32 });
            let sync: String = bits[64..].iter().map(|bit| if *bit { '1' } else { '0' }).collect();
            assert_eq!(sync, "0011111111111101");
            assert_eq!(bits.iter().filter(|bit| !**bit).count() % 2, 0, "{}", rate.key);
            assert_eq!(bits[10], rate.drop);
        }
    }

    #[test]
    fn frames_start_on_the_second_and_the_same_level() {
        // The integer rates: the sample at a second boundary opens frame 00 bit 0, at the opening level of the word.
        for rate in RATES.iter().filter(|rate| !rate.drop) {
            let mut generator = Ltc::new(*rate, 48000);
            let at = 48000 * 3723; // 01:02:03
            assert_eq!(generator.label_at(at).to_string(), "01:02:03:00");
            let mut first = [0.0; 4];
            generator.fill(at, &mut first);
            let mut second = [0.0; 4];
            generator.fill(at + 48000, &mut second);
            assert_eq!(first[0].signum(), second[0].signum());
            assert!(first.iter().all(|sample| sample.abs() <= LEVEL + 1e-12));
        }
    }

    /// The labels a reader reads from `samples`.
    fn decode(samples: &[f64], _rate: &Rate, sample_rate: f64) -> Vec<String> {
        let mut decoder = Decoder::new(sample_rate as u32);
        let narrow: Vec<f32> = samples.iter().map(|sample| *sample as f32).collect();
        narrow.chunks(480).flat_map(|block| decoder.push(block)).map(|word| word.tc.to_string()).collect()
    }

    #[test]
    fn decodes_back() {
        for rate in RATES {
            let mut generator = Ltc::new(rate, 48000);
            let start = 48000 * (13 * 3600 + 59 * 60 + 58); // 13:59:58, across a (drop frame) minute
            let mut samples = vec![0.0; 48000 * 3];
            generator.fill(start, &mut samples);
            let got = decode(&samples, &rate, 48000.0);
            assert!(got.len() as f64 >= rate.fps() * 3.0 - 2.0, "{} {}", rate.key, got.len());
            assert!(got.iter().all(|text| text.len() == 11));
            // integer rates: the first sample is the half-amplitude point of word :00's first edge, so the reader reads
            // that word too, or only :01 while it still learns the rate; drop frame labels run on real frames, so not
            // on the second
            if !rate.drop {
                assert!(["13:59:58:00", "13:59:58:01"].contains(&got[0].as_str()), "{}: {}", rate.key, got[0]);
            }
            if rate.drop {
                assert!(got.iter().any(|text| text == "14:00:00:00")); // a tenth minute keeps 00
            }
        }
        // A minute with dropped labels: 00:00:59:29 → 00:01:00:02.
        let drop_frame = RATES[2];
        let mut generator = Ltc::new(drop_frame, 48000);
        let start = (59.5 * 48000.0) as u64;
        let mut samples = vec![0.0; 48000];
        generator.fill(start, &mut samples);
        let got = decode(&samples, &drop_frame, 48000.0);
        let position = got.iter().position(|text| text == "00:00:59:29").unwrap();
        assert_eq!(got[position + 1], "00:01:00:02");
    }

    #[test]
    fn decoder_reads_every_rate() {
        for rate in RATES {
            for sample_rate in [44100u32, 48000, 96000] {
                let mut generator = Ltc::new(rate, sample_rate);
                let mut samples = vec![0.0; sample_rate as usize * 2];
                generator.fill(sample_rate as u64 * (10 * 3600 + 20 * 60 + 30), &mut samples);
                let quieter: Vec<f32> = samples.iter().map(|sample| *sample as f32 * 0.3).collect();
                let mut decoder = Decoder::new(sample_rate);
                let words: Vec<Word> = quieter.chunks(256).flat_map(|block| decoder.push(block)).collect();
                assert!(words.len() as f64 >= rate.fps() * 2.0 - 4.0, "{} @ {sample_rate}: {} words", rate.key, words.len());
                let last = words.last().unwrap();
                assert!(last.tc.hours == 10 && last.tc.minutes == 20 && last.tc.seconds == 31, "{} @ {sample_rate}: {}", rate.key, last.tc);
                assert!(words.iter().all(|word| word.parity_ok && word.drop == rate.drop));
                let highest_frame = words.iter().map(|word| word.tc.frames).max().unwrap();
                assert_eq!(rate_of(highest_frame, last.drop), rate.name(), "{} @ {sample_rate}", rate.key);
                assert!((decoder.fps() - rate.fps()).abs() < rate.fps() * 0.02, "{} @ {sample_rate}: frames a second {}", rate.key, decoder.fps());
            }
        }
    }

    /// ST 12-1 §9.6.1: each edge takes 40 ± 10 microseconds from 10 % to 90 %, and passes half amplitude at its instant.
    /// The samples are taken at 1 megahertz, one each microsecond.
    #[test]
    fn edges_have_the_rise_time_of_the_standard() {
        for rate in RATES {
            let mut generator = Ltc::new(rate, 1_000_000);
            let mut samples = vec![0.0; 100_000];
            generator.fill(3_600_000_000 - 1_000, &mut samples);
            if !rate.drop {
                assert_eq!(samples[1_000], 0.0, "{}: half amplitude at 01:00:00", rate.key);
            }
            let mut rise = None;
            let mut edges = 0;
            for (position, pair) in samples.windows(2).enumerate() {
                if pair[0] <= -0.8 * LEVEL && pair[1] > -0.8 * LEVEL {
                    rise = Some(position);
                }
                if pair[0] < 0.8 * LEVEL && pair[1] >= 0.8 * LEVEL {
                    if let Some(started) = rise.take() {
                        let microseconds = position - started;
                        assert!((38..=42).contains(&microseconds), "{}: rise {microseconds} microseconds", rate.key);
                        edges += 1;
                    }
                }
            }
            assert!(edges > 100, "{}: {edges} rising edges", rate.key);
        }
    }

    #[test]
    fn transitions_per_second() {
        // 80 cells for each frame, each with one or two transitions: between 80 · fps and 160 · fps each second.
        for rate in RATES {
            let mut generator = Ltc::new(rate, 48000);
            let mut samples = vec![0.0; 48000];
            generator.fill(48000 * 100, &mut samples);
            let edges = samples.windows(2).filter(|pair| pair[0].signum() != pair[1].signum()).count() as f64;
            let frames_per_second = rate.fps();
            assert!(edges >= 80.0 * frames_per_second * 0.98 && edges <= 160.0 * frames_per_second * 1.02, "{} {edges}", rate.key);
        }
    }
}
