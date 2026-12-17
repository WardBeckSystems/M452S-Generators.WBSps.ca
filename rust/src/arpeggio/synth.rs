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
    hz: f64,
    phase: f64,
    vel: f64,
    /// The samples until the release.
    gate: u64,
    env: f64,
    releasing: bool,
    /// Pluck: its own decay.
    age: u64,
    /// Drums: the hit's own state.
    drum: Option<Box<Hit>>,
}

/// Plays a song on a loop, one track for each channel.
///
/// Why: the Tap's arpeggio flow writes its 8 channels from it.
pub struct ArpSynth {
    /// The song that plays (`set_song` changes it).
    pub song: Song,
    rate: f64,
    /// The samples since the song started.
    pos: u64,
    voices: Vec<Vec<Voice>>,
    attack: f64,
    release: f64,
    /// The seed of the noise of each drum hit.
    hits: u64,
}

impl ArpSynth {
    /// Makes a player for `song` at `rate`. Why: one for the arpeggio flow.
    pub fn new(song: Song, rate: f64) -> ArpSynth {
        ArpSynth {
            song,
            rate,
            pos: 0,
            voices: vec![Vec::new(); TRACKS],
            attack: 1.0 / (0.004 * rate),
            release: 1.0 / (0.05 * rate),
            hits: 0x2545_f491_4f6c_dd1d,
        }
    }

    /// Gives the step that plays now. Why: the face's playhead.
    pub fn step(&self) -> usize {
        (self.pos as f64 / self.song.samples_per_step(self.rate)) as usize % STEPS
    }

    /// Takes a new song. The voices that sound continue into it. Why: an edit or GENERATE must not stop the sound.
    pub fn set_song(&mut self, song: Song) {
        self.song = song;
    }

    /// Writes `n` frames into `out` (planar, TRACKS channels). Why: the flow writes planar blocks.
    pub fn fill(&mut self, out: &mut Vec<Vec<f64>>, n: usize) {
        out.resize(TRACKS, Vec::new());
        for ch in out.iter_mut() {
            ch.clear();
            ch.resize(n, 0.0);
        }
        let sps = self.song.samples_per_step(self.rate);
        let gains: Vec<f64> = self.song.tracks.iter().map(|t| t.level_db.map(|d| 10f64.powf(d / 20.0)).unwrap_or(0.0)).collect();
        for i in 0..n {
            // A step starts on this sample: its notes start.
            let p = self.pos as f64;
            let step_now = (p / sps).floor();
            if (p - step_now * sps) < 1.0 {
                let step = step_now as usize % STEPS;
                for (t, tr) in self.song.tracks.iter().enumerate().take(TRACKS) {
                    for nt in tr.notes.iter().filter(|nt| nt.step == step) {
                        if tr.wave == Wave::HatClosed {
                            // A closed hat chokes each open hat that rings.
                            for (u, other) in self.song.tracks.iter().enumerate().take(TRACKS) {
                                if other.wave == Wave::HatOpen {
                                    for h in self.voices[u].iter_mut().filter_map(|v| v.drum.as_mut()) {
                                        h.choking = true;
                                    }
                                }
                            }
                        }
                        self.hits = self.hits.wrapping_add(0x9e37_79b9_7f4a_7c15);
                        self.voices[t].push(Voice {
                            kind: tr.wave,
                            hz: self.song.hz(nt.pitch),
                            phase: 0.0,
                            vel: nt.vel,
                            gate: (nt.len as f64 * sps * 0.92) as u64,
                            env: 0.0,
                            releasing: false,
                            age: 0,
                            drum: tr.wave.is_drum().then(|| Box::new(Hit::new(tr.wave, tr.tune_hz, tr.decay_ms, self.rate, self.hits))),
                        });
                    }
                }
            }
            for t in 0..TRACKS {
                let mut acc = 0.0;
                for v in self.voices[t].iter_mut() {
                    if let Some(h) = v.drum.as_mut() {
                        match h.next(v.kind, v.age as f64 / self.rate, self.rate) {
                            Some(x) => acc += x * v.vel,
                            None => v.releasing = true,
                        }
                        v.age += 1;
                        continue;
                    }
                    let wave = v.kind;
                    if v.gate == 0 {
                        v.releasing = true;
                    } else {
                        v.gate -= 1;
                    }
                    v.env = if v.releasing { (v.env - self.release).max(0.0) } else { (v.env + self.attack).min(1.0) };
                    let dp = v.hz / self.rate;
                    let mut s = wave.at(v.phase, dp) * v.env * v.vel;
                    if wave == Wave::Pluck {
                        s *= (-(v.age as f64) / (0.18 * self.rate)).exp();
                    }
                    acc += s;
                    v.phase = (v.phase + dp) % 1.0;
                    v.age += 1;
                }
                self.voices[t].retain(|v| !(v.releasing && (v.env <= 0.0 || v.drum.is_some())));
                // Headroom for chords, then a soft ceiling.
                let y = acc * 0.7 * gains.get(t).copied().unwrap_or(0.0);
                out[t][i] = y.tanh();
            }
            self.pos += 1;
            // Go back to the start at the end of the song, on a whole number of steps.
            if self.pos as f64 >= sps * STEPS as f64 {
                self.pos = 0;
            }
        }
    }
}
