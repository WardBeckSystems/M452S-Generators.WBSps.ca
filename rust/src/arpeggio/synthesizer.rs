// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The arpeggio's player: `ArpSynth` plays a song on a loop, one track for each channel.
//!
//! Why a separate file: playing a song is a different job from writing it (arpeggio.rs). Used by: arpeggio.rs
//! (re-exported as `arpeggio::ArpSynth`), the Tap's arpeggio flow.

use super::drums::Hit;
use super::{Song, Wave, STEPS, TRACKS};

/// One sounding note: its wave, pitch, envelope and (for a drum) its hit.
///
/// Why: a track can have many notes that sound at the same time.
#[derive(Clone, Debug)]
struct Voice {
    /// The wave that it started with.
    kind: Wave,
    frequency: f64,
    phase: f64,
    velocity: f64,
    /// The samples until the release.
    gate: u64,
    envelope: f64,
    releasing: bool,
    /// Pluck: its own decay.
    age: u64,
    /// Drums: the hit's own state.
    drum: Option<Box<Hit>>,
}

/// Plays a song on a loop, one track for each channel.
///
/// Why: the Tap's arpeggio flow writes its 8 channels from it. (`ArpSynth`: arpeggio synthesizer; the name is kept, the
/// Tap's arpeggio flow imports it.)
pub struct ArpeggioSynthesizer {
    /// The song that plays (`set_song` changes it).
    pub song: Song,
    rate: f64,
    /// The samples since the song started.
    position: u64,
    voices: Vec<Vec<Voice>>,
    attack: f64,
    release: f64,
    /// The seed of the noise of each drum hit.
    hits: u64,
}

impl ArpeggioSynthesizer {
    /// Makes a player for `song` at `rate`. Why: one for the arpeggio flow.
    pub fn new(song: Song, rate: f64) -> ArpeggioSynthesizer {
        ArpeggioSynthesizer {
            song,
            rate,
            position: 0,
            voices: vec![Vec::new(); TRACKS],
            attack: 1.0 / (0.004 * rate),
            release: 1.0 / (0.05 * rate),
            hits: 0x2545_f491_4f6c_dd1d,
        }
    }

    /// Gives the step that plays now. Why: the face's playhead.
    pub fn step(&self) -> usize {
        (self.position as f64 / self.song.samples_per_step(self.rate)) as usize % STEPS
    }

    /// Takes a new song. The voices that sound continue into it. Why: an edit or GENERATE must not stop the sound.
    pub fn set_song(&mut self, song: Song) {
        self.song = song;
    }

    /// Writes `frame_count` frames into `out` (planar, TRACKS channels). Why: the flow writes planar blocks.
    pub fn fill(&mut self, out: &mut Vec<Vec<f64>>, frame_count: usize) {
        out.resize(TRACKS, Vec::new());
        for channel_samples in out.iter_mut() {
            channel_samples.clear();
            channel_samples.resize(frame_count, 0.0);
        }
        let samples_per_step = self.song.samples_per_step(self.rate);
        let gains: Vec<f64> = self.song.tracks.iter().map(|track| track.level_decibels.map(|decibels| 10f64.powf(decibels / 20.0)).unwrap_or(0.0)).collect();
        for frame in 0..frame_count {
            // A step starts on this sample: its notes start.
            let position = self.position as f64;
            let step_now = (position / samples_per_step).floor();
            if (position - step_now * samples_per_step) < 1.0 {
                let step = step_now as usize % STEPS;
                for (track_index, track) in self.song.tracks.iter().enumerate().take(TRACKS) {
                    for note in track.notes.iter().filter(|note| note.step == step) {
                        if track.wave == Wave::HatClosed {
                            // A closed hat chokes each open hat that rings.
                            for (other_index, other) in self.song.tracks.iter().enumerate().take(TRACKS) {
                                if other.wave == Wave::HatOpen {
                                    for hit in self.voices[other_index].iter_mut().filter_map(|voice| voice.drum.as_mut()) {
                                        hit.choking = true;
                                    }
                                }
                            }
                        }
                        self.hits = self.hits.wrapping_add(0x9e37_79b9_7f4a_7c15);
                        self.voices[track_index].push(Voice {
                            kind: track.wave,
                            frequency: self.song.frequency(note.pitch),
                            phase: 0.0,
                            velocity: note.velocity,
                            gate: (note.length as f64 * samples_per_step * 0.92) as u64,
                            envelope: 0.0,
                            releasing: false,
                            age: 0,
                            drum: track.wave.is_drum().then(|| Box::new(Hit::new(track.wave, track.tune_hertz, track.decay_milliseconds, self.rate, self.hits))),
                        });
                    }
                }
            }
            for track_index in 0..TRACKS {
                let mut total = 0.0;
                for voice in self.voices[track_index].iter_mut() {
                    if let Some(hit) = voice.drum.as_mut() {
                        match hit.next(voice.kind, voice.age as f64 / self.rate, self.rate) {
                            Some(sample) => total += sample * voice.velocity,
                            None => voice.releasing = true,
                        }
                        voice.age += 1;
                        continue;
                    }
                    let wave = voice.kind;
                    if voice.gate == 0 {
                        voice.releasing = true;
                    } else {
                        voice.gate -= 1;
                    }
                    voice.envelope = if voice.releasing { (voice.envelope - self.release).max(0.0) } else { (voice.envelope + self.attack).min(1.0) };
                    let phase_step = voice.frequency / self.rate;
                    let mut sample = wave.at(voice.phase, phase_step) * voice.envelope * voice.velocity;
                    if wave == Wave::Pluck {
                        sample *= (-(voice.age as f64) / (0.18 * self.rate)).exp();
                    }
                    total += sample;
                    voice.phase = (voice.phase + phase_step) % 1.0;
                    voice.age += 1;
                }
                self.voices[track_index].retain(|voice| !(voice.releasing && (voice.envelope <= 0.0 || voice.drum.is_some())));
                // Headroom for chords, then a soft ceiling.
                let mixed = total * 0.7 * gains.get(track_index).copied().unwrap_or(0.0);
                out[track_index][frame] = mixed.tanh();
            }
            self.position += 1;
            // Go back to the start at the end of the song, on a whole number of steps.
            if self.position as f64 >= samples_per_step * STEPS as f64 {
                self.position = 0;
            }
        }
    }
}
