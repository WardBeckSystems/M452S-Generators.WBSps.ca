// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The drum voices of the arpeggio: the hit of a kick, a snare or a hi-hat, and its high-pass filter.
//!
//! Why a separate file: the drum synthesis is one job; the player (synthesizer.rs) only starts and mixes the hits. Used
//! by: synthesizer.rs.

use super::Wave;

/// The TR-808 hi-hat oscillator ratios (205.3, 304.4, 369.6, 522.7, 540, 800 hertz) to the first. Why: the metal sound
/// of the hats.
const HAT_RATIOS: [f64; 6] = [1.0, 1.4827, 1.8003, 2.5460, 2.6303, 3.8967];

/// A two-pole high-pass filter (Robert Bristow-Johnson's audio equaliser cookbook). Why: the snares' noise and the hats.
#[derive(Clone, Debug, Default)]
struct HighPass {
    /// The feed-forward coefficients.
    forward: [f64; 3],
    /// The feedback coefficients.
    feedback: [f64; 2],
    /// The last two inputs and outputs.
    inputs: [f64; 2],
    outputs: [f64; 2],
}

impl HighPass {
    /// Makes the filter at `cutoff_hertz` (at most 0.45 × rate) and `quality`. Why: each hit has its own filter.
    fn new(cutoff_hertz: f64, quality: f64, rate: f64) -> HighPass {
        let angular_frequency = std::f64::consts::TAU * cutoff_hertz.min(rate * 0.45) / rate;
        let (sine, cosine) = angular_frequency.sin_cos();
        let alpha = sine / (2.0 * quality);
        let normaliser = 1.0 + alpha;
        HighPass {
            forward: [(1.0 + cosine) / 2.0 / normaliser, -(1.0 + cosine) / normaliser, (1.0 + cosine) / 2.0 / normaliser],
            feedback: [-2.0 * cosine / normaliser, (1.0 - alpha) / normaliser],
            ..Default::default()
        }
    }
    /// Filters one sample. Why: the hit's noise goes through it sample by sample.
    fn run(&mut self, input: f64) -> f64 {
        let output = self.forward[0] * input + self.forward[1] * self.inputs[0] + self.forward[2] * self.inputs[1]
            - self.feedback[0] * self.outputs[0]
            - self.feedback[1] * self.outputs[1];
        self.inputs = [input, self.inputs[0]];
        self.outputs = [output, self.outputs[0]];
        output
    }
}

/// One drum hit: its tune and decay as they were at the strike.
///
/// Why: a change of TUNE or DECAY does not change a hit that rings.
#[derive(Clone, Debug)]
pub(super) struct Hit {
    tune: f64,
    /// The seconds to −60 decibels.
    decay: f64,
    phases: [f64; 6],
    noise: u64,
    high_pass: HighPass,
    /// 1, falling quickly after a closed hat chokes it.
    choke: f64,
    pub(super) choking: bool,
}

impl Hit {
    /// Makes a hit of `kind`, with its tune, decay and noise seed. Why: synthesizer.rs starts one for each drum note.
    pub(super) fn new(kind: Wave, tune: f64, decay_milliseconds: f64, rate: f64, seed: u64) -> Hit {
        let high_pass = match kind {
            Wave::Snare => HighPass::new(1800.0, 0.7, rate),
            _ => HighPass::new(tune, 0.9, rate),
        };
        Hit { tune, decay: (decay_milliseconds / 1000.0).max(0.005), phases: [0.0; 6], noise: seed | 1, high_pass, choke: 1.0, choking: false }
    }

    /// Gives white noise, −1 … 1. Why: the click, the snares and the hats.
    fn noise(&mut self) -> f64 {
        let mut state = self.noise;
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        self.noise = state;
        (state >> 11) as f64 / (1u64 << 52) as f64 - 1.0
    }

    /// Gives the next sample, `seconds` after the strike; None after it has died away.
    ///
    /// Why: synthesizer.rs mixes the hit and removes it at None.
    pub(super) fn next(&mut self, kind: Wave, seconds: f64, rate: f64) -> Option<f64> {
        use std::f64::consts::TAU;
        let envelope = (-6.907_755 * seconds / self.decay).exp();
        if self.choking {
            self.choke *= (-1.0 / (0.004 * rate)).exp();
        }
        if envelope * self.choke < 1e-4 {
            return None;
        }
        let sample = match kind {
            Wave::Kick => {
                let frequency = self.tune * (1.0 + 3.0 * (-seconds / 0.012).exp());
                self.phases[0] = (self.phases[0] + frequency / rate) % 1.0;
                let click = self.noise() * (-seconds / 0.0015).exp() * 0.25;
                ((TAU * self.phases[0]).sin() + click) * envelope
            }
            Wave::Snare => {
                self.phases[0] = (self.phases[0] + self.tune / rate) % 1.0;
                self.phases[1] = (self.phases[1] + self.tune * 1.47 / rate) % 1.0;
                let body = (0.6 * (TAU * self.phases[0]).sin() + 0.4 * (TAU * self.phases[1]).sin()) * (-6.907_755 * seconds / (self.decay * 0.5)).exp();
                let noise = self.noise();
                let snares = self.high_pass.run(noise) * envelope;
                0.55 * body + 0.75 * snares
            }
            _ => {
                // Six squares a little apart, and noise, through a high-pass at the tune.
                let base_frequency = 205.3 * self.tune / 8000.0;
                let mut metal = 0.0;
                for (phase, ratio) in self.phases.iter_mut().zip(HAT_RATIOS) {
                    *phase = (*phase + base_frequency * ratio / rate) % 1.0;
                    metal += if *phase < 0.5 { 1.0 } else { -1.0 };
                }
                let noise = self.noise();
                let mixed = metal / 6.0 * 0.6 + noise * 0.5;
                // A short attack, so that the start is not a step.
                self.high_pass.run(mixed) * envelope * (seconds / 0.0005).min(1.0) * 1.6
            }
        };
        Some(sample * self.choke)
    }
}
