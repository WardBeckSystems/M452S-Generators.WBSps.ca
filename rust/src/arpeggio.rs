// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The M452M arpeggio: an 8-channel song. Each channel is one track: a keyboard note roll 4 bars long (64
//! sixteenth steps) and 4 octaves high (48 semitones from `base_midi`), as a small Pro Tools MIDI editor. A song can be
//! written note by note, or generated from a chord progression (`Song::generate`): bass, two arpeggios, two pad voices,
//! a melody, a sparkle arpeggio and chord stabs, one for each channel.
//!
//! `ArpSynth` (arpeggio/synth.rs) plays a song on a loop. The notes of each track are voices with a short attack and
//! release (no clicks), in the wave of the track, at its level.
//!
//! A track can also be a drum. Its wave is one of the four drum voices (kick, snare, closed hi-hat, open hi-hat). Each
//! note is a hit (its pitch is not used). The track has two more parameters next to its level: `tune_hz` and
//! `decay_ms`. All four drums are synthesised (arpeggio/drums.rs):
//! - kick: a sine swept down from 4× its tune to its tune, with a click at the start;
//! - snare: a two-sine body at its tune, plus high-passed noise (the snares);
//! - hi-hats: six detuned squares (TR-808 ratios) and noise through a high-pass at the tune. Closed is short, open is
//!   long, and a closed hit chokes each open hat that rings.
//!
//! `decay_ms` is the time to fall 60 dB.
//!
//! Why: the Bit Spitter's arpeggio (TONES → ARPEGGIO) sends a song on 8 channels, so that each channel of a path has
//! music to listen to. This file holds the song: its tracks, its notes and the generator. Used by: the Tap's arpeggio
//! flow (`/api/arpeggio`).

mod drums;
mod synth;
pub use synth::ArpSynth;

/// The bars in a song. Why: the roll is 4 bars long.
pub const BARS: usize = 4;
/// The sixteenth steps in each bar. Why: the roll's grid.
pub const STEPS_PER_BAR: usize = 16;
/// The steps in a song (64). Why: a note's step is 0 … STEPS-1.
pub const STEPS: usize = BARS * STEPS_PER_BAR;
/// The octaves of the roll. Why: the roll is 4 octaves high.
pub const OCTAVES: usize = 4;
/// The semitones in the roll (pitch 0 = `base_midi`). Why: a note's pitch is 0 … PITCHES-1.
pub const PITCHES: usize = OCTAVES * 12;
/// The tracks: one for each channel. Why: the song is 8 channels wide.
pub const TRACKS: usize = 8;

/// The voice of a track: a tone wave or a drum.
///
/// Why: each track (each channel) has one voice; the face and the API select it by `name`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Wave {
    Sine,
    Triangle,
    Saw,
    Square,
    /// A plucked string: bright, then dying away.
    Pluck,
    /// Drum voices: each note is a hit (see the module comment).
    Kick,
    Snare,
    HatClosed,
    HatOpen,
}

impl Wave {
    /// Each voice. Why: `parse` and the face's list.
    pub const ALL: [Wave; 9] = [Wave::Sine, Wave::Triangle, Wave::Saw, Wave::Square, Wave::Pluck, Wave::Kick, Wave::Snare, Wave::HatClosed, Wave::HatOpen];
    /// The tone voices. Why: the face's list of tones.
    pub const TONES: [Wave; 5] = [Wave::Sine, Wave::Triangle, Wave::Saw, Wave::Square, Wave::Pluck];
    /// The drum voices. Why: the face's list of drums, and `is_drum`.
    pub const DRUMS: [Wave; 4] = [Wave::Kick, Wave::Snare, Wave::HatClosed, Wave::HatOpen];

    /// Is true for a drum voice. Why: a drum track has TUNE and DECAY, and its notes are hits.
    pub fn is_drum(self) -> bool {
        Wave::DRUMS.contains(&self)
    }

    /// Gives the name for people ("Closed hat"). Why: the face shows it.
    pub fn label(self) -> &'static str {
        match self {
            Wave::Sine => "Sine",
            Wave::Triangle => "Triangle",
            Wave::Saw => "Saw",
            Wave::Square => "Square",
            Wave::Pluck => "Pluck",
            Wave::Kick => "Kick",
            Wave::Snare => "Snare",
            Wave::HatClosed => "Closed hat",
            Wave::HatOpen => "Open hat",
        }
    }

    /// Gives the default (tune Hz, decay ms) of a drum; a tone has neither (0, 0). Why: a new drum track starts with them.
    pub fn drum_defaults(self) -> (f64, f64) {
        match self {
            Wave::Kick => (50.0, 300.0),
            Wave::Snare => (180.0, 180.0),
            Wave::HatClosed => (8000.0, 60.0),
            Wave::HatOpen => (8000.0, 450.0),
            _ => (0.0, 0.0),
        }
    }

    /// Gives the TUNE range of a drum, in Hz (kick: its pitch, snare: its body, hats: the high-pass). Why: `Track::set_drum` clamps to it.
    pub fn tune_range(self) -> (f64, f64) {
        match self {
            Wave::Kick => (20.0, 200.0),
            Wave::Snare => (80.0, 600.0),
            Wave::HatClosed | Wave::HatOpen => (2000.0, 16000.0),
            _ => (0.0, 0.0),
        }
    }

    /// Gives the API name ("hat_closed"). Why: the API and the saved song use it.
    pub fn name(self) -> &'static str {
        match self {
            Wave::Sine => "sine",
            Wave::Triangle => "triangle",
            Wave::Saw => "saw",
            Wave::Square => "square",
            Wave::Pluck => "pluck",
            Wave::Kick => "kick",
            Wave::Snare => "snare",
            Wave::HatClosed => "hat_closed",
            Wave::HatOpen => "hat_open",
        }
    }

    /// Gives the voice of an API name (any case). Why: POST /api/arpeggio sends names.
    pub fn parse(s: &str) -> Option<Wave> {
        Wave::ALL.into_iter().find(|w| w.name().eq_ignore_ascii_case(s.trim()))
    }

    /// Gives one sample at phase `p` (0 … 1), band-limited enough for test use (PolyBLEP edges).
    ///
    /// Why: the synth (synth.rs) plays the tone voices with it. A drum gives 0 here (drums.rs makes drums).
    fn at(self, p: f64, dp: f64) -> f64 {
        let blep = |t: f64| -> f64 {
            if t < dp {
                let t = t / dp;
                t + t - t * t - 1.0
            } else if t > 1.0 - dp {
                let t = (t - 1.0) / dp;
                t * t + t + t + 1.0
            } else {
                0.0
            }
        };
        match self {
            Wave::Sine => (std::f64::consts::TAU * p).sin(),
            Wave::Triangle => 1.0 - 4.0 * (p - 0.5).abs(),
            Wave::Saw | Wave::Pluck => (2.0 * p - 1.0) - blep(p),
            Wave::Square => {
                let s = if p < 0.5 { 1.0 } else { -1.0 };
                s + blep(p) - blep((p + 0.5) % 1.0)
            }
            Wave::Kick | Wave::Snare | Wave::HatClosed | Wave::HatOpen => 0.0,
        }
    }
}

/// One note on the roll. Why: a track is a list of notes.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Note {
    /// 0 … STEPS-1.
    pub step: usize,
    /// The steps that it lasts (1 … STEPS).
    pub len: usize,
    /// 0 … PITCHES-1 above `base_midi`.
    pub pitch: usize,
    /// The velocity, 0 … 1.
    pub vel: f64,
}

impl Note {
    /// Makes a note, with each value put in its range. Why: the generator and the editor make notes from any numbers.
    pub fn new(step: usize, len: usize, pitch: usize, vel: f64) -> Note {
        Note { step: step % STEPS, len: len.clamp(1, STEPS), pitch: pitch.min(PITCHES - 1), vel: vel.clamp(0.0, 1.0) }
    }
}

/// One track (one channel): its name, voice, level, drum settings and notes.
///
/// Why: the CH n modules of the face show and change one track each.
#[derive(Clone, Debug, PartialEq)]
pub struct Track {
    /// The name of the track.
    pub name: String,
    /// The voice that plays it.
    pub wave: Wave,
    /// dBFS; None = muted.
    pub level_db: Option<f64>,
    /// Drums only: the kick's pitch, the snare's body, the hats' high-pass (Hz).
    pub tune_hz: f64,
    /// Drums only: the time to fall 60 dB (ms).
    pub decay_ms: f64,
    /// Its notes, in any order.
    pub notes: Vec<Note>,
}

impl Track {
    /// Makes an empty track with the drum defaults of its wave. Why: `Song::empty` makes the eight tracks.
    pub fn new(name: &str, wave: Wave, level_db: f64) -> Track {
        let (tune_hz, decay_ms) = wave.drum_defaults();
        Track { name: name.into(), wave, level_db: Some(level_db), tune_hz, decay_ms, notes: Vec::new() }
    }

    /// Sets a new wave. A change of wave also sets the tune and decay of the new wave.
    ///
    /// Why: the face's voice ring; each drum starts at its own defaults.
    pub fn set_wave(&mut self, wave: Wave) {
        if wave != self.wave {
            self.wave = wave;
            (self.tune_hz, self.decay_ms) = wave.drum_defaults();
        }
    }

    /// Sets the tune and decay of a drum, in their ranges (a tone keeps 0, 0). Why: the TUNE and DECAY controls.
    pub fn set_drum(&mut self, tune_hz: Option<f64>, decay_ms: Option<f64>) {
        if !self.wave.is_drum() {
            return;
        }
        let (lo, hi) = self.wave.tune_range();
        if let Some(t) = tune_hz {
            self.tune_hz = t.clamp(lo, hi);
        }
        if let Some(d) = decay_ms {
            self.decay_ms = d.clamp(10.0, 2000.0);
        }
    }

    /// Adds a note at that step and pitch, or removes the note that covers them. Why: a click on the roll.
    pub fn toggle(&mut self, step: usize, pitch: usize, len: usize) {
        let covers = |n: &Note| n.pitch == pitch && (step + STEPS - n.step) % STEPS < n.len;
        if let Some(i) = self.notes.iter().position(covers) {
            self.notes.remove(i);
        } else {
            self.notes.push(Note::new(step, len, pitch, 0.8));
        }
    }
}

/// The song: the tempo, the bottom note of the roll, the eight tracks, and the seed.
///
/// Why: the arpeggio flow plays it; the API gives it to the face and takes it back.
#[derive(Clone, Debug, PartialEq)]
pub struct Song {
    /// The tempo, in beats each minute.
    pub bpm: f64,
    /// The MIDI note of pitch 0 (36 = C2: the roll is C2 … B5).
    pub base_midi: u8,
    /// The tracks, one for each channel.
    pub tracks: Vec<Track>,
    /// The seed that generated it (0: written by hand).
    pub seed: u64,
}

impl Default for Song {
    /// The song of seed 1. Why: the arpeggio has music at the first start.
    fn default() -> Self {
        Song::generate(1)
    }
}

/// A random generator, xorshift64*. Why: the same seed always gives the same song.
struct Rng(u64);
impl Rng {
    /// Gives the next 64 random bits. Why: the base of `below` and `chance`.
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_f491_4f6c_dd1d)
    }
    /// Gives a number in 0 … n-1. Why: a random pick from a list.
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n.max(1) as u64) as usize
    }
    /// Is true with the chance `p`. Why: random choices in the generator.
    fn chance(&mut self, p: f64) -> bool {
        (self.next() >> 11) as f64 / (1u64 << 53) as f64 <= p
    }
}

/// The major scale, in semitones. Why: the generator's scales.
const MAJOR: [usize; 7] = [0, 2, 4, 5, 7, 9, 11];
/// The natural minor scale, in semitones. Why: the generator's scales.
const MINOR: [usize; 7] = [0, 2, 3, 5, 7, 8, 10];
/// The progressions, as scale degrees (0 = I), one chord in each bar. Why: the generator picks one.
const PROGRESSIONS: [[usize; 4]; 6] = [[0, 4, 5, 3], [5, 3, 0, 4], [0, 5, 3, 4], [0, 3, 4, 3], [0, 3, 5, 4], [3, 4, 0, 0]];

impl Song {
    /// Gives an empty song (8 named tracks, no notes): four tones, then a kit of four drums.
    ///
    /// Why: the start of `generate`, and a clean roll for the editor.
    pub fn empty() -> Song {
        let t = |n, w, l| Track::new(n, w, l);
        Song {
            bpm: 120.0,
            base_midi: 36,
            seed: 0,
            tracks: vec![
                t("Bass", Wave::Saw, -6.0),
                t("Arp", Wave::Square, -12.0),
                t("Pad", Wave::Sine, -12.0),
                t("Melody", Wave::Pluck, -4.0),
                t("Kick", Wave::Kick, -6.0),
                t("Snare", Wave::Snare, -10.0),
                t("Closed hat", Wave::HatClosed, -16.0),
                t("Open hat", Wave::HatOpen, -18.0),
            ],
        }
    }

    /// Generates an 8-channel song from `seed`: a key, major or minor, a 4-chord progression, and one part for each
    /// channel.
    ///
    /// Why: GENERATE writes a new song with one key; the same seed always gives the same song.
    pub fn generate(seed: u64) -> Song {
        let mut r = Rng(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
        for _ in 0..4 {
            r.next();
        }
        let mut s = Song::empty();
        s.seed = seed;
        s.bpm = [96.0, 108.0, 120.0, 128.0][r.below(4)];
        let key = r.below(12);
        let scale = if r.chance(0.5) { MAJOR } else { MINOR };
        let prog = PROGRESSIONS[r.below(PROGRESSIONS.len())];
        // A scale degree (it can be more than 7) as a pitch on the roll in `octave`. Above the top of the roll, it goes
        // down one octave (the same note, not the top key again and again).
        let deg = |d: usize, octave: usize| -> usize {
            let mut p = key + scale[d % 7] + 12 * (d / 7) + 12 * octave;
            while p >= PITCHES {
                p -= 12;
            }
            p
        };
        let triad = |root: usize| [root, root + 2, root + 4];
        // The groove, the same in each bar: kick, hats in eighths or sixteenths, open hats on off-beats.
        let kick: &[usize] = [&[0usize, 4, 8, 12][..], &[0, 6, 8, 11][..], &[0, 7, 10][..]][r.below(3)];
        let hat_every = if r.chance(0.5) { 1 } else { 2 };
        let open: &[usize] = [&[2usize, 6, 10, 14][..], &[14][..], &[6, 14][..]][r.below(3)];
        let fill = r.chance(0.6);
        for (bar, &root) in prog.iter().enumerate() {
            let b0 = bar * STEPS_PER_BAR;
            let ch = triad(root);
            // 1 Bass: the root on 1 and on the and-of-2, the fifth on 4.
            let tb = &mut s.tracks[0].notes;
            tb.push(Note::new(b0, 3, deg(root, 0), 1.0));
            tb.push(Note::new(b0 + 6, 2, deg(root, 0), 0.8));
            tb.push(Note::new(b0 + 12, 3, deg(root + 4, 0), 0.9));
            // 2 Arp: sixteenths up through the chord, two octaves.
            let up: Vec<usize> = (0..6).map(|i| deg(ch[i % 3] + 7 * (i / 3), 2)).collect();
            for i in 0..STEPS_PER_BAR {
                s.tracks[1].notes.push(Note::new(b0 + i, 1, up[i % up.len()], if i % 4 == 0 { 0.9 } else { 0.6 }));
            }
            // 3 Pad: the whole chord, held.
            for &t in &ch {
                s.tracks[2].notes.push(Note::new(b0, STEPS_PER_BAR, deg(t, 1), 0.6));
            }
            // 4 Melody: a walk on the scale from a chord tone, in eighths and quarters, with rests.
            let mut d = ch[r.below(3)] + 7;
            let mut i = 0;
            while i < STEPS_PER_BAR {
                let len = if r.chance(0.35) { 4 } else { 2 };
                if r.chance(0.8) {
                    s.tracks[3].notes.push(Note::new(b0 + i, len, deg(d, 2), 0.75));
                }
                d = match r.below(4) {
                    0 => d.saturating_sub(1).max(7),
                    1 => d + 1,
                    2 => d.saturating_sub(2).max(7),
                    _ => d + 2,
                }
                .min(7 + 9);
                i += len;
            }
            // 5-8 Drums (hits: pitch 0).
            let last = bar == BARS - 1;
            for &st in kick {
                s.tracks[4].notes.push(Note::new(b0 + st, 1, 0, if st % 4 == 0 { 1.0 } else { 0.8 }));
            }
            for &st in &[4usize, 12] {
                s.tracks[5].notes.push(Note::new(b0 + st, 1, 0, 1.0));
            }
            if last && fill {
                for (st, vel) in [(13usize, 0.55), (14, 0.7), (15, 0.85)] {
                    s.tracks[5].notes.push(Note::new(b0 + st, 1, 0, vel));
                }
            } else if r.chance(0.3) {
                s.tracks[5].notes.push(Note::new(b0 + 7, 1, 0, 0.35));
            }
            for st in (0..STEPS_PER_BAR).step_by(hat_every) {
                if !open.contains(&st) {
                    s.tracks[6].notes.push(Note::new(b0 + st, 1, 0, if st % 4 == 0 { 0.9 } else { 0.55 }));
                }
            }
            for &st in open {
                s.tracks[7].notes.push(Note::new(b0 + st, 1, 0, 0.7));
            }
        }
        s
    }

    /// Gives the samples in each sixteenth step at `rate`. Why: the synth's clock, from the tempo (20 … 300 BPM).
    pub fn samples_per_step(&self, rate: f64) -> f64 {
        rate * 60.0 / self.bpm.clamp(20.0, 300.0) / 4.0
    }

    /// Gives the frequency (Hz) of a pitch on the roll. Why: each tone voice plays at it.
    pub fn hz(&self, pitch: usize) -> f64 {
        440.0 * 2f64.powf((self.base_midi as f64 + pitch as f64 - 69.0) / 12.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generated_songs_fill_every_channel() {
        for seed in 1..20 {
            let s = Song::generate(seed);
            assert_eq!(s.tracks.len(), TRACKS);
            for t in &s.tracks {
                assert!(!t.notes.is_empty(), "seed {seed}: {} has notes", t.name);
                assert!(t.notes.iter().all(|n| n.step < STEPS && n.pitch < PITCHES && n.len >= 1));
            }
        }
        assert_eq!(Song::generate(7), Song::generate(7), "same seed, same song");
        assert_ne!(Song::generate(7), Song::generate(8));
    }

    #[test]
    fn plays_eight_channels_in_time() {
        let mut a = ArpSynth::new(Song::generate(3), 48000.0);
        let mut out = Vec::new();
        let sps = a.song.samples_per_step(48000.0) as usize;
        let mut peaks = [0f64; TRACKS];
        // One bar.
        for _ in 0..(16 * sps / 256 + 1) {
            a.fill(&mut out, 256);
            for (c, ch) in out.iter().enumerate() {
                peaks[c] = peaks[c].max(ch.iter().fold(0.0, |m, v| m.max(v.abs())));
                assert!(ch.iter().all(|v| v.abs() <= 1.0));
            }
        }
        for (c, p) in peaks.iter().enumerate() {
            assert!(*p > 0.01, "channel {} silent", c + 1);
        }
        assert!(a.step() >= 15 || a.step() == 0, "a bar in: step {}", a.step());
    }

    #[test]
    fn muted_track_is_silent_and_toggle_edits() {
        let mut s = Song::generate(2);
        s.tracks[0].level_db = None;
        let mut a = ArpSynth::new(s, 48000.0);
        let mut out = Vec::new();
        a.fill(&mut out, 4800);
        assert!(out[0].iter().all(|v| *v == 0.0));
        let mut t = Track::new("x", Wave::Sine, -6.0);
        t.toggle(4, 12, 4);
        assert_eq!(t.notes, vec![Note::new(4, 4, 12, 0.8)]);
        t.toggle(6, 12, 1); // inside it: removes
        assert!(t.notes.is_empty());
        assert!((Song::empty().hz(33) - 440.0).abs() < 1e-9, "pitch 33 above C2 is A4");
        assert_eq!(Wave::parse("PLUCK"), Some(Wave::Pluck));
        assert_eq!(Wave::parse("hat_open"), Some(Wave::HatOpen));
    }

    /// Peak and RMS of one channel over `n` samples of a song.
    fn render(song: Song, ch: usize, n: usize) -> (f64, f64, Vec<f64>) {
        let mut a = ArpSynth::new(song, 48000.0);
        let mut out = Vec::new();
        let mut all = Vec::new();
        while all.len() < n {
            a.fill(&mut out, 256);
            all.extend_from_slice(&out[ch]);
        }
        let peak = all.iter().fold(0f64, |m, v| m.max(v.abs()));
        let rms = (all.iter().map(|v| v * v).sum::<f64>() / all.len() as f64).sqrt();
        (peak, rms, all)
    }

    fn one_drum(wave: Wave, steps: &[usize]) -> Song {
        let mut s = Song::empty();
        for t in s.tracks.iter_mut() {
            t.notes.clear();
        }
        let tr = &mut s.tracks[4];
        tr.set_wave(wave);
        tr.level_db = Some(0.0);
        for &st in steps {
            tr.notes.push(Note::new(st, 1, 0, 1.0));
        }
        s
    }

    #[test]
    fn drums_strike_and_die_away() {
        for w in Wave::DRUMS {
            let (peak, rms, all) = render(one_drum(w, &[0]), 4, 48000);
            assert!(peak > 0.1 && peak < 1.0, "{w:?} peak {peak}");
            assert!(rms > 0.001, "{w:?} rms {rms}");
            // Gone after its decay (and a little more): the tail is silent.
            let (_, dec) = w.drum_defaults();
            let end = ((dec / 1000.0 * 1.4) * 48000.0) as usize;
            assert!(all[end..all.len().min(end + 2000)].iter().all(|v| v.abs() < 1e-3), "{w:?} rings past its decay");
        }
        // The tune changes a kick: more zero crossings when it is higher.
        let crossings = |tune: f64| {
            let mut s = one_drum(Wave::Kick, &[0]);
            s.tracks[4].set_drum(Some(tune), None);
            let (_, _, all) = render(s, 4, 9600);
            all[2400..].windows(2).filter(|w| w[0] < 0.0 && w[1] >= 0.0).count()
        };
        assert!(crossings(100.0) > crossings(40.0) + 5);
        let mut t = Track::new("x", Wave::Kick, -6.0);
        t.set_drum(Some(5.0), Some(1e6));
        assert_eq!((t.tune_hz, t.decay_ms), (20.0, 2000.0), "clamped");
        t.set_wave(Wave::HatOpen);
        assert_eq!((t.tune_hz, t.decay_ms), Wave::HatOpen.drum_defaults());
    }

    #[test]
    fn closed_hat_chokes_the_open_hat() {
        let mut s = one_drum(Wave::HatOpen, &[0]);
        let (_, _, free) = render(s.clone(), 4, 48000);
        s.tracks[5].set_wave(Wave::HatClosed);
        s.tracks[5].notes.push(Note::new(1, 1, 0, 1.0));
        let (_, _, choked) = render(s, 4, 48000);
        let sps = Song::empty().samples_per_step(48000.0) as usize;
        let tail = |v: &[f64]| v[sps + 1500..sps + 6000].iter().fold(0f64, |m, x| m.max(x.abs()));
        assert!(tail(&free) > 0.02, "the open hat rings on its own");
        assert!(tail(&choked) < 1e-3, "and stops when a closed hat strikes: {}", tail(&choked));
    }
}
