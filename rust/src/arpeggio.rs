// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The M452M arpeggio: an 8-channel song. Each channel is one track: a keyboard note roll 4 bars long (64
//! sixteenth steps) and 4 octaves high (48 semitones from `base_midi`), as a small Pro Tools MIDI (Musical Instrument Digital Interface) editor. A song can be
//! written note by note, or generated from a chord progression (`Song::generate`): bass, two arpeggios, two pad voices,
//! a melody, a sparkle arpeggio and chord stabs, one for each channel.
//!
//! `ArpSynth` (arpeggio/synthesizer.rs) plays a song on a loop. The notes of each track are voices with a short attack and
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
//! `decay_ms` is the time to fall 60 decibels (milliseconds).
//!
//! Why: the Bit Spitter's arpeggio (TONES → ARPEGGIO) sends a song on 8 channels, so that each channel of a path has
//! music to listen to. This file holds the song: its tracks, its notes and the generator. Used by: the Tap's arpeggio
//! flow (`/api/arpeggio`).

mod drums;
mod synthesizer;
pub use synthesizer::ArpeggioSynthesizer;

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
/// Why: each track (each channel) has one voice; the face and the API (application programming interface) select it by
/// `name`.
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

    /// Gives the default (tune in hertz, decay in milliseconds) of a drum; a tone has neither (0, 0). Why: a new drum track starts with them.
    pub fn drum_defaults(self) -> (f64, f64) {
        match self {
            Wave::Kick => (50.0, 300.0),
            Wave::Snare => (180.0, 180.0),
            Wave::HatClosed => (8000.0, 60.0),
            Wave::HatOpen => (8000.0, 450.0),
            _ => (0.0, 0.0),
        }
    }

    /// Gives the TUNE range of a drum, in hertz (kick: its pitch, snare: its body, hats: the high-pass). Why:
/// `Track::set_drum` clamps to it.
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
    pub fn parse(text: &str) -> Option<Wave> {
        Wave::ALL.into_iter().find(|wave| wave.name().eq_ignore_ascii_case(text.trim()))
    }

    /// Gives one sample at phase `phase` (0 … 1), band-limited enough for test use (polynomial band-limited step edges).
    ///
    /// Why: the synthesizer (synthesizer.rs) plays the tone voices with it. A drum gives 0 here (drums.rs makes drums).
    fn at(self, phase: f64, phase_step: f64) -> f64 {
        let band_limited_step = |position: f64| -> f64 {
            if position < phase_step {
                let fraction = position / phase_step;
                fraction + fraction - fraction * fraction - 1.0
            } else if position > 1.0 - phase_step {
                let fraction = (position - 1.0) / phase_step;
                fraction * fraction + fraction + fraction + 1.0
            } else {
                0.0
            }
        };
        match self {
            Wave::Sine => (std::f64::consts::TAU * phase).sin(),
            Wave::Triangle => 1.0 - 4.0 * (phase - 0.5).abs(),
            Wave::Saw | Wave::Pluck => (2.0 * phase - 1.0) - band_limited_step(phase),
            Wave::Square => {
                let level = if phase < 0.5 { 1.0 } else { -1.0 };
                level + band_limited_step(phase) - band_limited_step((phase + 0.5) % 1.0)
            }
            Wave::Kick | Wave::Snare | Wave::HatClosed | Wave::HatOpen => 0.0,
        }
    }
}

/// One note on the roll (the field names `len` and `vel` are kept: the Tap's arpeggio flow reads them). Why: a track is
/// a list of notes.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Note {
    /// 0 … STEPS-1.
    pub step: usize,
    /// The steps that it lasts (1 … STEPS).
    pub length: usize,
    /// 0 … PITCHES-1 above `base_midi`.
    pub pitch: usize,
    /// The velocity, 0 … 1.
    pub velocity: f64,
}

impl Note {
    /// Makes a note, with each value put in its range. Why: the generator and the editor make notes from any numbers.
    pub fn new(step: usize, length: usize, pitch: usize, velocity: f64) -> Note {
        Note { step: step % STEPS, length: length.clamp(1, STEPS), pitch: pitch.min(PITCHES - 1), velocity: velocity.clamp(0.0, 1.0) }
    }
}

/// One track (one channel): its name, voice, level, drum settings and notes.
///
/// Why: the channel modules of the face (channel 1 … channel 8) show and change one track each. The field names `level_db`,
/// `tune_hz` and `decay_ms` are kept: the Tap's arpeggio flow reads and writes them.
#[derive(Clone, Debug, PartialEq)]
pub struct Track {
    /// The name of the track.
    pub name: String,
    /// The voice that plays it.
    pub wave: Wave,
    /// dBFS; None = muted.
    pub level_decibels: Option<f64>,
    /// Drums only: the kick's pitch, the snare's body, the hats' high-pass (hertz).
    pub tune_hertz: f64,
    /// Drums only: the time to fall 60 decibels (milliseconds).
    pub decay_milliseconds: f64,
    /// Its notes, in any order.
    pub notes: Vec<Note>,
}

impl Track {
    /// Makes an empty track with the drum defaults of its wave. Why: `Song::empty` makes the eight tracks.
    pub fn new(name: &str, wave: Wave, level_decibels: f64) -> Track {
        let (tune_hertz, decay_milliseconds) = wave.drum_defaults();
        Track { name: name.into(), wave, level_decibels: Some(level_decibels), tune_hertz, decay_milliseconds, notes: Vec::new() }
    }

    /// Sets a new wave. A change of wave also sets the tune and decay of the new wave.
    ///
    /// Why: the face's voice ring; each drum starts at its own defaults.
    pub fn set_wave(&mut self, wave: Wave) {
        if wave != self.wave {
            self.wave = wave;
            (self.tune_hertz, self.decay_milliseconds) = wave.drum_defaults();
        }
    }

    /// Sets the tune and decay of a drum, in their ranges (a tone keeps 0, 0). Why: the TUNE and DECAY controls.
    pub fn set_drum(&mut self, tune_hertz: Option<f64>, decay_milliseconds: Option<f64>) {
        if !self.wave.is_drum() {
            return;
        }
        let (lowest, highest) = self.wave.tune_range();
        if let Some(tune) = tune_hertz {
            self.tune_hertz = tune.clamp(lowest, highest);
        }
        if let Some(decay) = decay_milliseconds {
            self.decay_milliseconds = decay.clamp(10.0, 2000.0);
        }
    }

    /// Adds a note at that step and pitch, or removes the note that covers them. Why: a click on the roll.
    pub fn toggle(&mut self, step: usize, pitch: usize, length: usize) {
        let covers = |note: &Note| note.pitch == pitch && (step + STEPS - note.step) % STEPS < note.length;
        if let Some(note_index) = self.notes.iter().position(covers) {
            self.notes.remove(note_index);
        } else {
            self.notes.push(Note::new(step, length, pitch, 0.8));
        }
    }
}

/// The song: the tempo, the bottom note of the roll, the eight tracks, and the seed.
///
/// Why: the arpeggio flow plays it; the API gives it to the face and takes it back.
#[derive(Clone, Debug, PartialEq)]
pub struct Song {
    /// The tempo, in beats each minute (`bpm`; the name is kept, the Tap's arpeggio flow reads it).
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
struct RandomSource(u64);
impl RandomSource {
    /// Gives the next 64 random bits. Why: the base of `below` and `chance`.
    fn next(&mut self) -> u64 {
        let mut state = self.0;
        state ^= state >> 12;
        state ^= state << 25;
        state ^= state >> 27;
        self.0 = state;
        state.wrapping_mul(0x2545_f491_4f6c_dd1d)
    }
    /// Gives a number in 0 … `limit` − 1. Why: a random pick from a list.
    fn below(&mut self, limit: usize) -> usize {
        (self.next() % limit.max(1) as u64) as usize
    }
    /// Is true with the chance `probability`. Why: random choices in the generator.
    fn chance(&mut self, probability: f64) -> bool {
        (self.next() >> 11) as f64 / (1u64 << 53) as f64 <= probability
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
        let track = |name, wave, level| Track::new(name, wave, level);
        Song {
            bpm: 120.0,
            base_midi: 36,
            seed: 0,
            tracks: vec![
                track("Bass", Wave::Saw, -6.0),
                track("Arp", Wave::Square, -12.0),
                track("Pad", Wave::Sine, -12.0),
                track("Melody", Wave::Pluck, -4.0),
                track("Kick", Wave::Kick, -6.0),
                track("Snare", Wave::Snare, -10.0),
                track("Closed hat", Wave::HatClosed, -16.0),
                track("Open hat", Wave::HatOpen, -18.0),
            ],
        }
    }

    /// Generates an 8-channel song from `seed`: a key, major or minor, a 4-chord progression, and one part for each
    /// channel.
    ///
    /// Why: GENERATE writes a new song with one key; the same seed always gives the same song.
    pub fn generate(seed: u64) -> Song {
        let mut random = RandomSource(seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) | 1);
        for _ in 0..4 {
            random.next();
        }
        let mut song = Song::empty();
        song.seed = seed;
        song.bpm = [96.0, 108.0, 120.0, 128.0][random.below(4)];
        let key = random.below(12);
        let scale = if random.chance(0.5) { MAJOR } else { MINOR };
        let progression = PROGRESSIONS[random.below(PROGRESSIONS.len())];
        // A scale degree (it can be more than 7) as a pitch on the roll in `octave`. Above the top of the roll, it goes
        // down one octave (the same note, not the top key again and again).
        let degree = |scale_degree: usize, octave: usize| -> usize {
            let mut pitch = key + scale[scale_degree % 7] + 12 * (scale_degree / 7) + 12 * octave;
            while pitch >= PITCHES {
                pitch -= 12;
            }
            pitch
        };
        let triad = |root: usize| [root, root + 2, root + 4];
        // The groove, the same in each bar: kick, hats in eighths or sixteenths, open hats on off-beats.
        let kick: &[usize] = [&[0usize, 4, 8, 12][..], &[0, 6, 8, 11][..], &[0, 7, 10][..]][random.below(3)];
        let hat_every = if random.chance(0.5) { 1 } else { 2 };
        let open: &[usize] = [&[2usize, 6, 10, 14][..], &[14][..], &[6, 14][..]][random.below(3)];
        let fill = random.chance(0.6);
        for (bar, &root) in progression.iter().enumerate() {
            let bar_start = bar * STEPS_PER_BAR;
            let chord = triad(root);
            // 1 Bass: the root on 1 and on the and-of-2, the fifth on 4.
            let bass_notes = &mut song.tracks[0].notes;
            bass_notes.push(Note::new(bar_start, 3, degree(root, 0), 1.0));
            bass_notes.push(Note::new(bar_start + 6, 2, degree(root, 0), 0.8));
            bass_notes.push(Note::new(bar_start + 12, 3, degree(root + 4, 0), 0.9));
            // 2 Arp: sixteenths up through the chord, two octaves.
            let up: Vec<usize> = (0..6).map(|arpeggio_index| degree(chord[arpeggio_index % 3] + 7 * (arpeggio_index / 3), 2)).collect();
            for step in 0..STEPS_PER_BAR {
                song.tracks[1].notes.push(Note::new(bar_start + step, 1, up[step % up.len()], if step % 4 == 0 { 0.9 } else { 0.6 }));
            }
            // 3 Pad: the whole chord, held.
            for &chord_degree in &chord {
                song.tracks[2].notes.push(Note::new(bar_start, STEPS_PER_BAR, degree(chord_degree, 1), 0.6));
            }
            // 4 Melody: a walk on the scale from a chord tone, in eighths and quarters, with rests.
            let mut melody_degree = chord[random.below(3)] + 7;
            let mut step = 0;
            while step < STEPS_PER_BAR {
                let length = if random.chance(0.35) { 4 } else { 2 };
                if random.chance(0.8) {
                    song.tracks[3].notes.push(Note::new(bar_start + step, length, degree(melody_degree, 2), 0.75));
                }
                melody_degree = match random.below(4) {
                    0 => melody_degree.saturating_sub(1).max(7),
                    1 => melody_degree + 1,
                    2 => melody_degree.saturating_sub(2).max(7),
                    _ => melody_degree + 2,
                }
                .min(7 + 9);
                step += length;
            }
            // 5-8 Drums (hits: pitch 0).
            let last = bar == BARS - 1;
            for &step in kick {
                song.tracks[4].notes.push(Note::new(bar_start + step, 1, 0, if step % 4 == 0 { 1.0 } else { 0.8 }));
            }
            for &step in &[4usize, 12] {
                song.tracks[5].notes.push(Note::new(bar_start + step, 1, 0, 1.0));
            }
            if last && fill {
                for (step, velocity) in [(13usize, 0.55), (14, 0.7), (15, 0.85)] {
                    song.tracks[5].notes.push(Note::new(bar_start + step, 1, 0, velocity));
                }
            } else if random.chance(0.3) {
                song.tracks[5].notes.push(Note::new(bar_start + 7, 1, 0, 0.35));
            }
            for step in (0..STEPS_PER_BAR).step_by(hat_every) {
                if !open.contains(&step) {
                    song.tracks[6].notes.push(Note::new(bar_start + step, 1, 0, if step % 4 == 0 { 0.9 } else { 0.55 }));
                }
            }
            for &step in open {
                song.tracks[7].notes.push(Note::new(bar_start + step, 1, 0, 0.7));
            }
        }
        song
    }

    /// Gives the samples in each sixteenth step at `rate`. Why: the synthesizer's clock, from the tempo (20 … 300 beats a
    /// minute).
    pub fn samples_per_step(&self, rate: f64) -> f64 {
        rate * 60.0 / self.bpm.clamp(20.0, 300.0) / 4.0
    }

    /// Gives the frequency (hertz) of a pitch on the roll. Why: each tone voice plays at it.
    pub fn frequency(&self, pitch: usize) -> f64 {
        440.0 * 2f64.powf((self.base_midi as f64 + pitch as f64 - 69.0) / 12.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generated_songs_fill_every_channel() {
        for seed in 1..20 {
            let song = Song::generate(seed);
            assert_eq!(song.tracks.len(), TRACKS);
            for track in &song.tracks {
                assert!(!track.notes.is_empty(), "seed {seed}: {} has notes", track.name);
                assert!(track.notes.iter().all(|note| note.step < STEPS && note.pitch < PITCHES && note.length >= 1));
            }
        }
        assert_eq!(Song::generate(7), Song::generate(7), "same seed, same song");
        assert_ne!(Song::generate(7), Song::generate(8));
    }

    #[test]
    fn plays_eight_channels_in_time() {
        let mut player = ArpeggioSynthesizer::new(Song::generate(3), 48000.0);
        let mut out = Vec::new();
        let samples_per_step = player.song.samples_per_step(48000.0) as usize;
        let mut peaks = [0f64; TRACKS];
        // One bar.
        for _ in 0..(16 * samples_per_step / 256 + 1) {
            player.fill(&mut out, 256);
            for (channel, channel_samples) in out.iter().enumerate() {
                peaks[channel] = peaks[channel].max(channel_samples.iter().fold(0.0, |largest, sample| largest.max(sample.abs())));
                assert!(channel_samples.iter().all(|sample| sample.abs() <= 1.0));
            }
        }
        for (channel, peak) in peaks.iter().enumerate() {
            assert!(*peak > 0.01, "channel {} silent", channel + 1);
        }
        assert!(player.step() >= 15 || player.step() == 0, "a bar in: step {}", player.step());
    }

    #[test]
    fn muted_track_is_silent_and_toggle_edits() {
        let mut song = Song::generate(2);
        song.tracks[0].level_decibels = None;
        let mut player = ArpeggioSynthesizer::new(song, 48000.0);
        let mut out = Vec::new();
        player.fill(&mut out, 4800);
        assert!(out[0].iter().all(|sample| *sample == 0.0));
        let mut track = Track::new("x", Wave::Sine, -6.0);
        track.toggle(4, 12, 4);
        assert_eq!(track.notes, vec![Note::new(4, 4, 12, 0.8)]);
        track.toggle(6, 12, 1); // inside it: removes
        assert!(track.notes.is_empty());
        assert!((Song::empty().frequency(33) - 440.0).abs() < 1e-9, "pitch 33 above C2 is A4");
        assert_eq!(Wave::parse("PLUCK"), Some(Wave::Pluck));
        assert_eq!(Wave::parse("hat_open"), Some(Wave::HatOpen));
    }

    /// Peak and RMS (root mean square) of one channel over `sample_count` samples of a song.
    fn render(song: Song, channel: usize, sample_count: usize) -> (f64, f64, Vec<f64>) {
        let mut player = ArpeggioSynthesizer::new(song, 48000.0);
        let mut out = Vec::new();
        let mut all = Vec::new();
        while all.len() < sample_count {
            player.fill(&mut out, 256);
            all.extend_from_slice(&out[channel]);
        }
        let peak = all.iter().fold(0f64, |largest, sample| largest.max(sample.abs()));
        let root_mean_square = (all.iter().map(|sample| sample * sample).sum::<f64>() / all.len() as f64).sqrt();
        (peak, root_mean_square, all)
    }

    fn one_drum(wave: Wave, steps: &[usize]) -> Song {
        let mut song = Song::empty();
        for track in song.tracks.iter_mut() {
            track.notes.clear();
        }
        let drum_track = &mut song.tracks[4];
        drum_track.set_wave(wave);
        drum_track.level_decibels = Some(0.0);
        for &step in steps {
            drum_track.notes.push(Note::new(step, 1, 0, 1.0));
        }
        song
    }

    #[test]
    fn drums_strike_and_die_away() {
        for wave in Wave::DRUMS {
            let (peak, root_mean_square, all) = render(one_drum(wave, &[0]), 4, 48000);
            assert!(peak > 0.1 && peak < 1.0, "{wave:?} peak {peak}");
            assert!(root_mean_square > 0.001, "{wave:?} root mean square {root_mean_square}");
            // Gone after its decay (and a little more): the tail is silent.
            let (_, decay) = wave.drum_defaults();
            let end = ((decay / 1000.0 * 1.4) * 48000.0) as usize;
            assert!(all[end..all.len().min(end + 2000)].iter().all(|sample| sample.abs() < 1e-3), "{wave:?} rings past its decay");
        }
        // The tune changes a kick: more zero crossings when it is higher.
        let crossings = |tune: f64| {
            let mut song = one_drum(Wave::Kick, &[0]);
            song.tracks[4].set_drum(Some(tune), None);
            let (_, _, all) = render(song, 4, 9600);
            all[2400..].windows(2).filter(|pair| pair[0] < 0.0 && pair[1] >= 0.0).count()
        };
        assert!(crossings(100.0) > crossings(40.0) + 5);
        let mut track = Track::new("x", Wave::Kick, -6.0);
        track.set_drum(Some(5.0), Some(1e6));
        assert_eq!((track.tune_hertz, track.decay_milliseconds), (20.0, 2000.0), "clamped");
        track.set_wave(Wave::HatOpen);
        assert_eq!((track.tune_hertz, track.decay_milliseconds), Wave::HatOpen.drum_defaults());
    }

    #[test]
    fn closed_hat_chokes_the_open_hat() {
        let mut song = one_drum(Wave::HatOpen, &[0]);
        let (_, _, free) = render(song.clone(), 4, 48000);
        song.tracks[5].set_wave(Wave::HatClosed);
        song.tracks[5].notes.push(Note::new(1, 1, 0, 1.0));
        let (_, _, choked) = render(song, 4, 48000);
        let samples_per_step = Song::empty().samples_per_step(48000.0) as usize;
        let tail = |samples: &[f64]| samples[samples_per_step + 1500..samples_per_step + 6000].iter().fold(0f64, |largest, sample| largest.max(sample.abs()));
        assert!(tail(&free) > 0.02, "the open hat rings on its own");
        assert!(tail(&choked) < 1e-3, "and stops when a closed hat strikes: {}", tail(&choked));
    }
}
