// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! SMPTE ST 12-1 linear timecode (LTC) as PCM: the 80-bit word, biphase mark, 29.97 / 59.94 drop frame.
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
//! as ST 12-1 does for 50 / 60 fps:
//! - At 59.94 / 60: the frame pair (0 … 29), with bit 27 set on the second frame of the pair.
//! - At 100 (four 25 fps frames for each label, the same idea): the frame quad (0 … 24), with the frame in the quad in
//!   bits 27 (1) and 43 (2).
//!
//! Biphase mark: each bit cell starts with a transition; a 1 has a second transition at the half. With the phase
//! correction, each word starts at the same level. Thus the level of a sample is the parity of the transitions before
//! it in its word. Each output sample is the mean of 8 sub-samples across its interval (a box filter). The edges thus
//! have a slope over one sample, approx. 21 µs at 48 kHz, in ST 12-1's 25 ± 5 µs rise time. The level is half scale
//! (−6 dBFS).

mod decode;
pub use decode::{rate_of, Decoder, Word};

/// One LTC rate: the XTM's model number (TC24 …), the frames each second as a ratio, and drop frame.
///
/// Why: the generators, the reader and the API select a rate by its `key`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rate {
    /// The name in the API ("29df").
    pub key: &'static str,
    /// The name of its generator ("TC29").
    pub model: &'static str,
    /// The frame rate is `num` / `den` each second.
    pub num: u64,
    /// The lower part of the frame rate.
    pub den: u64,
    /// True for drop frame labels.
    pub drop: bool,
}

impl Rate {
    /// Gives the frames each second of the labels (30 for 29.97). Why: the frame field counts to this number.
    pub fn nominal(&self) -> u64 {
        self.num.div_ceil(self.den)
    }
    /// Gives the real frames each second. Why: the reader and the tests compare rates.
    pub fn fps(&self) -> f64 {
        self.num as f64 / self.den as f64
    }
    /// Gives the name of the rate ("29.97 DF", "25"). Why: the face and `rate_of` show it.
    pub fn name(&self) -> String {
        let f = self.fps();
        let n = if f.fract() == 0.0 { format!("{f:.0}") } else { format!("{f:.2}") };
        if self.drop { format!("{n} DF") } else { n }
    }
}

/// The seven rates (user, 2026-12-06: "TC24 TC25 TC29 TC30 TC59 TC60 TC100").
///
/// Why: one TC generator for each rate.
pub const RATES: [Rate; 7] = [
    Rate { key: "24", model: "TC24", num: 24, den: 1, drop: false },
    Rate { key: "25", model: "TC25", num: 25, den: 1, drop: false },
    Rate { key: "29df", model: "TC29", num: 30000, den: 1001, drop: true },
    Rate { key: "30", model: "TC30", num: 30, den: 1, drop: false },
    Rate { key: "59df", model: "TC59", num: 60000, den: 1001, drop: true },
    Rate { key: "60", model: "TC60", num: 60, den: 1, drop: false },
    Rate { key: "100", model: "TC100", num: 100, den: 1, drop: false },
];

/// The seconds in one day. Why: the labels wrap at midnight.
pub const DAY_S: u64 = 86_400;
/// The output level: half scale, −6 dBFS. Why: each generator uses one fixed level, and the tests check it.
pub const LEVEL: f64 = 0.5;
/// The sub-samples for each output sample. Why: the box filter that gives the edges their rise time.
const SUB: u64 = 8;

/// A timecode label: hours, minutes, seconds, frames. Why: the words carry it, and the reader gives it back.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Tc {
    /// Hours.
    pub h: u32,
    /// Minutes.
    pub m: u32,
    /// Seconds.
    pub s: u32,
    /// Frames.
    pub f: u32,
}

impl std::fmt::Display for Tc {
    /// Writes "HH:MM:SS:FF". Why: the face, the log and the tests show labels this way.
    fn fmt(&self, w: &mut std::fmt::Formatter) -> std::fmt::Result {
        write!(w, "{:02}:{:02}:{:02}:{:02}", self.h, self.m, self.s, self.f)
    }
}

/// Gives the label of real frame `n` since midnight. Drop frame removes 2 labels each minute at 29.97 and 4 at 59.94,
/// but not on each tenth minute.
///
/// Why: the generator and the API need the label of each frame.
pub fn label(r: &Rate, n: u64) -> Tc {
    let fps = r.nominal();
    let n = if r.drop {
        let d = fps / 15; // 2 at 30, 4 at 60.
        let per10 = fps * 600 - 9 * d; // The real frames in ten minutes.
        let per1 = fps * 60 - d; // The real frames in a minute with dropped labels.
        let (tens, rem) = (n / per10, n % per10);
        let extra = if rem < d { 0 } else { d * ((rem - d) / per1) };
        n + 9 * d * tens + extra
    } else {
        n
    };
    let f = n % fps;
    let s = n / fps;
    Tc { h: ((s / 3600) % 24) as u32, m: ((s / 60) % 60) as u32, s: (s % 60) as u32, f: f as u32 }
}

/// Gives the frames for each label at a rate: 1 up to 30 fps, 2 at 59.94 / 60, 4 at 100.
///
/// Why: above 30 fps, the word counts frame groups (see the module comment).
pub fn group(nominal: u64) -> u32 {
    if nominal <= 30 { 1 } else if nominal % 30 == 0 { (nominal / 30) as u32 } else { (nominal / 25) as u32 }
}

/// Gives the 80 bits of a word (bit 0 first), with empty user bits. Why: the generator and the tests make words.
pub fn word(r: &Rate, tc: Tc) -> [bool; 80] {
    word_ub(r, tc, &UserBits::NONE)
}

/// The data in a word next to the time: the eight user-bit groups (group 1 first, one nibble each) and the binary group
/// flags BGF0 / BGF1 / BGF2. ST 12-1 puts them in bits 43 / 58 / 59 at 24 / 30 fps and 27 / 58 / 43 at 25. The high
/// rates do not carry them, because their bits 27 / 43 count the frame in its group.
///
/// Why: the Tap's TC generators can carry the date and the time zone (ST 309).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct UserBits {
    /// The eight groups of 4 bits, group 1 first.
    pub groups: [u8; 8],
    /// The binary group flags BGF0, BGF1, BGF2.
    pub bgf: [bool; 3],
}

impl UserBits {
    /// No user bits. Why: the default of each word.
    pub const NONE: UserBits = UserBits { groups: [0; 8], bgf: [false; 3] };

    /// Gives the SMPTE ST 309 date and time zone (YYMMDD form): groups 1-2 the day, 3-4 the month, 5-6 the year (units
    /// first), 7-8 the zone code. BGF2 is set (BGF0 clear) to tell a reader. `zone_min` is east of UTC. Whole hours have
    /// their codes (00 UTC, 01 … 12 = UTC-1 … -12, 13 = +13, 14 … 25 = +12 … +1, in BCD); other zones are 39 (undefined).
    ///
    /// Why: the timecode that is recorded must carry its date.
    pub fn st309(year: u32, month: u32, day: u32, zone_min: i32) -> UserBits {
        let code: u8 = if zone_min % 60 != 0 {
            0x39
        } else {
            let h = zone_min / 60;
            let n = match h { 0 => 0, -12..=-1 => -h, 13 => 13, 1..=12 => 26 - h, _ => -1 };
            if n < 0 { 0x39 } else { ((n / 10) << 4 | n % 10) as u8 }
        };
        let (y, m, d) = (year % 100, month, day);
        UserBits {
            groups: [(d % 10) as u8, (d / 10) as u8, (m % 10) as u8, (m / 10) as u8, (y % 10) as u8, (y / 10) as u8, code & 0xF, code >> 4],
            bgf: [false, false, true],
        }
    }

    /// Gives the groups as hex, group 1 first (as `Word::user` reads them). Why: the API and the tests compare them.
    pub fn hex(&self) -> String {
        self.groups.iter().map(|g| format!("{:X}", g & 0xF)).collect()
    }
}

/// Gives the 80 bits of a word (bit 0 first) that carries `ub`. Why: the generator builds each word with its user bits.
pub fn word_ub(r: &Rate, tc: Tc, ub: &UserBits) -> [bool; 80] {
    let g = group(r.nominal());
    let sub = tc.f % g;
    let tc = Tc { f: tc.f / g, ..tc };
    let mut b = [false; 80];
    let mut put = |at: usize, n: usize, v: u32| (0..n).for_each(|i| b[at + i] = v >> i & 1 == 1);
    put(0, 4, tc.f % 10);
    put(8, 2, tc.f / 10);
    put(16, 4, tc.s % 10);
    put(24, 3, tc.s / 10);
    put(32, 4, tc.m % 10);
    put(40, 3, tc.m / 10);
    put(48, 4, tc.h % 10);
    put(56, 2, tc.h / 10);
    for (i, v) in ub.groups.iter().enumerate() {
        put(4 + 8 * i, 4, *v as u32 & 0xF);
    }
    b[10] = r.drop;
    if g == 1 {
        let (f0, f2) = if r.nominal() == 25 { (27, 43) } else { (43, 59) };
        b[f0] = ub.bgf[0];
        b[58] = ub.bgf[1];
        b[f2] = ub.bgf[2];
    }
    if g > 1 {
        b[27] = sub & 1 == 1;
        b[43] = sub & 2 == 2;
    }
    // The sync word: 0011 1111 1111 1101.
    for (i, v) in [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1].iter().enumerate() {
        b[64 + i] = *v == 1;
    }
    let corr = if r.nominal() % 25 == 0 || g > 1 { 59 } else { 27 };
    b[corr] = false;
    let ones = b.iter().filter(|x| **x).count();
    b[corr] = ones % 2 == 1; // An even number of ones (and of zeros) in the word.
    b
}

/// The sample source of one generator: the rate, the PCM rate, and the frame that it built last (it builds a word one
/// time for each frame).
///
/// Why: each TC generator flow of the Tap has one.
pub struct Ltc {
    /// The frame rate.
    pub rate: Rate,
    /// The user bits that each word carries (`set_user`).
    user: UserBits,
    /// The sample rate (Hz).
    pub sample_rate: u64,
    frame: u64,
    bits: [bool; 80],
    /// The level before each bit cell (the biphase transitions before it in the word).
    starts: [bool; 80],
}

impl Ltc {
    /// Makes a generator at `rate` and `sample_rate`. Why: one for each TC flow.
    pub fn new(rate: Rate, sample_rate: u32) -> Self {
        let mut l = Ltc { rate, user: UserBits::NONE, sample_rate: sample_rate as u64, frame: u64::MAX, bits: [false; 80], starts: [false; 80] };
        l.build(0);
        l
    }

    /// Builds the word of `frame` and the level before each of its cells. Why: `level` reads them for each sub-sample.
    fn build(&mut self, frame: u64) {
        self.frame = frame;
        self.bits = word_ub(&self.rate, label(&self.rate, frame), &self.user);
        let mut lvl = false;
        for i in 0..80 {
            lvl = !lvl; // The opening transition of the cell.
            self.starts[i] = lvl;
            if self.bits[i] {
                lvl = !lvl;
            }
        }
    }

    /// Sets the user bits from the next word. When they change, the current word is built again.
    ///
    /// Why: the Tap sets the date and the time zone (`UserBits::st309`).
    pub fn set_user(&mut self, ub: UserBits) {
        if ub != self.user {
            self.user = ub;
            let f = self.frame;
            self.build(f);
        }
    }

    /// Gives the level (±LEVEL) at sub-sample position `p` (units of 1 / (sample_rate · SUB) s since midnight).
    ///
    /// Why: `fill` takes the mean of SUB levels for each sample.
    fn level(&mut self, p: u64) -> f64 {
        // The bit cells since midnight = p · fps · 80 / (sample_rate · SUB), as an exact ratio.
        let den = self.sample_rate * SUB * self.rate.den;
        let num = p as u128 * (self.rate.num * 80) as u128;
        let cell = (num / den as u128) as u64;
        let half = (num % den as u128) * 2 >= den as u128;
        let (frame, bit) = (cell / 80, (cell % 80) as usize);
        if frame != self.frame {
            self.build(frame);
        }
        let lvl = self.starts[bit] ^ (half && self.bits[bit]);
        if lvl { LEVEL } else { -LEVEL }
    }

    /// Gives the mean of the SUB levels in sample `s` since midnight. Why: `fill` takes it at each sample with an edge.
    fn mean(&mut self, s: u64) -> f64 {
        let mut acc = 0.0;
        for k in 0..SUB {
            acc += self.level(s * SUB + k);
        }
        acc / SUB as f64
    }

    /// Gives the number of whole samples from sample `s` to the next edge of a half bit cell (0: the edge is in `s`).
    /// Why: the level cannot change between two edges, so `fill` does not look at each sub-sample.
    fn flat(&self, s: u64) -> u64 {
        // The half cells since midnight = p · fps · 160 / (sample_rate · SUB), as in `level`.
        let (den, num) = ((self.sample_rate * SUB * self.rate.den) as u128, (self.rate.num * 160) as u128);
        let p = (s * SUB) as u128;
        let edge = ((p * num / den + 1) * den).div_ceil(num);
        ((edge - p) / SUB as u128) as u64
    }

    /// Fills `out.len()` samples, from sample `day_sample` since midnight (it wraps at midnight).
    ///
    /// Why: the TC flow writes one block at a time, from the house clock. It works from edge to edge (about 10 samples
    /// at 30 fps): 8 long divisions for each sample made the always-on timecode the first cost of an idle Tap
    /// (Ward-Beck-Audio-Tap#38). The samples are the same, to the bit.
    pub fn fill(&mut self, day_sample: u64, out: &mut [f64]) {
        let day = DAY_S * self.sample_rate;
        let mut i = 0;
        while i < out.len() {
            let s = (day_sample + i as u64) % day;
            let run = self.flat(s).min(day - s).min((out.len() - i) as u64).max(1) as usize;
            let v = self.mean(s);
            out[i..i + run].fill(v);
            i += run;
        }
    }

    /// Gives the label at sample `day_sample` since midnight. Why: the face and the API show the label now.
    pub fn label_at(&self, day_sample: u64) -> Tc {
        let n = (day_sample % (DAY_S * self.sample_rate)) as u128 * self.rate.num as u128 / (self.sample_rate * self.rate.den) as u128;
        label(&self.rate, n as u64)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn st309_user_bits() {
        let ub = UserBits::st309(2026, 12, 10, -5 * 60);
        assert_eq!(ub.hex(), "01216250", "day 10, month 12, year 26, zone 05 (UTC-5)");
        assert_eq!(UserBits::st309(2026, 1, 2, 60).hex(), "20106252", "UTC+1 = 25");
        assert_eq!(UserBits::st309(2026, 1, 2, 330).hex(), "20106293", "half hours undefined (39)");
        for key in ["24", "25", "29df", "30"] {
            let rt = r(key);
            let b = word_ub(&rt, Tc { h: 1, m: 2, s: 3, f: 4 }, &ub);
            let w = Word::of(&b, 0, 1);
            assert_eq!(w.user, "01216250", "{key}: the groups read back");
            assert!(w.parity_ok, "{key}: still an even word");
            let (f0, f2) = if key == "25" { (27, 43) } else { (43, 59) };
            assert!(b[f2] && !b[f0], "{key}: BGF2 set, BGF0 clear");
        }
    }

    fn r(key: &str) -> Rate {
        *RATES.iter().find(|r| r.key == key).unwrap()
    }

    /// `fill` from edge to edge gives the same samples as the mean of each sample, to the bit, at each rate, in blocks of
    /// any size and over midnight (Ward-Beck-Audio-Tap#38).
    #[test]
    fn fill_is_the_mean_of_each_sample() {
        for rate in RATES {
            for sr in [44_100u32, 48_000, 96_000] {
                let day = DAY_S * sr as u64;
                for (start, n) in [(0, 9_000), (12_345_677, 241), (day - 3_001, 7_000), (day / 2 + 7, 1)] {
                    let (mut a, mut b) = (Ltc::new(rate, sr), Ltc::new(rate, sr));
                    let mut out = vec![9.0; n];
                    a.fill(start, &mut out);
                    for (i, o) in out.iter().enumerate() {
                        let want = b.mean((start + i as u64) % day);
                        assert_eq!(o.to_bits(), want.to_bits(), "{} at {sr} Hz, sample {start} + {i}", rate.key);
                    }
                }
            }
        }
    }

    #[test]
    fn drop_frame_labels() {
        let df = r("29df");
        assert_eq!(label(&df, 1799).to_string(), "00:00:59:29");
        assert_eq!(label(&df, 1800).to_string(), "00:01:00:02"); // 00 and 01 dropped
        assert_eq!(label(&df, 17982).to_string(), "00:10:00:00"); // not on the tenth minute
        assert_eq!(label(&df, 107892).to_string(), "01:00:00:00"); // 108 frames an hour
        let df60 = r("59df");
        assert_eq!(label(&df60, 3600).to_string(), "00:01:00:04");
        assert_eq!(label(&r("25"), 25 * 3661 + 7).to_string(), "01:01:01:07");
    }

    #[test]
    fn word_sync_and_even_parity() {
        for rate in RATES {
            let b = word(&rate, Tc { h: 23, m: 59, s: 59, f: (rate.nominal() - 1) as u32 });
            let sync: String = b[64..].iter().map(|x| if *x { '1' } else { '0' }).collect();
            assert_eq!(sync, "0011111111111101");
            assert_eq!(b.iter().filter(|x| !**x).count() % 2, 0, "{}", rate.key);
            assert_eq!(b[10], rate.drop);
        }
    }

    #[test]
    fn frames_start_on_the_second_and_the_same_level() {
        // The integer rates: the sample at a second boundary opens frame 00 bit 0, at the opening level of the word.
        for rate in RATES.iter().filter(|r| !r.drop) {
            let mut g = Ltc::new(*rate, 48000);
            let at = 48000 * 3723; // 01:02:03
            assert_eq!(g.label_at(at).to_string(), "01:02:03:00");
            let mut a = [0.0; 4];
            g.fill(at, &mut a);
            let mut b = [0.0; 4];
            g.fill(at + 48000, &mut b);
            assert_eq!(a[0].signum(), b[0].signum());
            assert!(a.iter().all(|v| v.abs() <= LEVEL + 1e-12));
        }
    }

    /// The labels a reader reads from `v`.
    fn decode(v: &[f64], _rate: &Rate, sr: f64) -> Vec<String> {
        let mut d = Decoder::new(sr as u32);
        let x: Vec<f32> = v.iter().map(|s| *s as f32).collect();
        x.chunks(480).flat_map(|c| d.push(c)).map(|w| w.tc.to_string()).collect()
    }

    #[test]
    fn decodes_back() {
        for rate in RATES {
            let mut g = Ltc::new(rate, 48000);
            let start = 48000 * (13 * 3600 + 59 * 60 + 58); // 13:59:58, across a (drop frame) minute
            let mut v = vec![0.0; 48000 * 3];
            g.fill(start, &mut v);
            let got = decode(&v, &rate, 48000.0);
            assert!(got.len() as f64 >= rate.fps() * 3.0 - 2.0, "{} {}", rate.key, got.len());
            assert!(got.iter().all(|t| t.len() == 11));
            // integer rates: the first whole word after 13:59:58:00 is :01 (the one in progress at the start is cut);
            // drop frame labels run on real frames, so not on the second
            if !rate.drop {
                assert_eq!(got[0], "13:59:58:01", "{}", rate.key);
            }
            if rate.drop {
                assert!(got.iter().any(|t| t == "14:00:00:00")); // a tenth minute keeps 00
            }
        }
        // A minute with dropped labels: 00:00:59:29 → 00:01:00:02.
        let df = RATES[2];
        let mut g = Ltc::new(df, 48000);
        let start = (59.5 * 48000.0) as u64;
        let mut v = vec![0.0; 48000];
        g.fill(start, &mut v);
        let got = decode(&v, &df, 48000.0);
        let i = got.iter().position(|t| t == "00:00:59:29").unwrap();
        assert_eq!(got[i + 1], "00:01:00:02");
    }

    #[test]
    fn decoder_reads_every_rate() {
        for rate in RATES {
            for sr in [44100u32, 48000, 96000] {
                let mut g = Ltc::new(rate, sr);
                let mut v = vec![0.0; sr as usize * 2];
                g.fill(sr as u64 * (10 * 3600 + 20 * 60 + 30), &mut v);
                let x: Vec<f32> = v.iter().map(|s| *s as f32 * 0.3).collect();
                let mut d = Decoder::new(sr);
                let words: Vec<Word> = x.chunks(256).flat_map(|c| d.push(c)).collect();
                assert!(words.len() as f64 >= rate.fps() * 2.0 - 4.0, "{} @ {sr}: {} words", rate.key, words.len());
                let last = words.last().unwrap();
                assert!(last.tc.h == 10 && last.tc.m == 20 && last.tc.s == 31, "{} @ {sr}: {}", rate.key, last.tc);
                assert!(words.iter().all(|w| w.parity_ok && w.drop == rate.drop));
                let max = words.iter().map(|w| w.tc.f).max().unwrap();
                assert_eq!(rate_of(max, last.drop), rate.name(), "{} @ {sr}", rate.key);
                assert!((d.fps() - rate.fps()).abs() < rate.fps() * 0.02, "{} @ {sr}: fps {}", rate.key, d.fps());
            }
        }
    }

    #[test]
    fn transitions_per_second() {
        // 80 cells for each frame, each with one or two transitions: between 80 · fps and 160 · fps each second.
        for rate in RATES {
            let mut g = Ltc::new(rate, 48000);
            let mut v = vec![0.0; 48000];
            g.fill(48000 * 100, &mut v);
            let edges = v.windows(2).filter(|w| w[0].signum() != w[1].signum()).count() as f64;
            let f = rate.fps();
            assert!(edges >= 80.0 * f * 0.98 && edges <= 160.0 * f * 1.02, "{} {edges}", rate.key);
        }
    }
}
