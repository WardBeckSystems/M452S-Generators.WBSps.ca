// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The drum voices of the arpeggio: the hit of a kick, a snare or a hi-hat, and its high-pass filter.
//!
//! Why a separate file: the drum synthesis is one job; the player (synth.rs) only starts and mixes the hits. Used by:
//! synth.rs.

use super::Wave;

/// The TR-808 hi-hat oscillator ratios (205.3, 304.4, 369.6, 522.7, 540, 800 Hz) to the first. Why: the metal sound of the hats.
const HAT_RATIOS: [f64; 6] = [1.0, 1.4827, 1.8003, 2.5460, 2.6303, 3.8967];

/// A two-pole high-pass filter (RBJ cookbook). Why: the snares' noise and the hats.
#[derive(Clone, Debug, Default)]
struct HighPass {
    b: [f64; 3],
    a: [f64; 2],
    x: [f64; 2],
    y: [f64; 2],
}

impl HighPass {
    /// Makes the filter at `hz` (max. 0.45 × rate) and `q`. Why: each hit has its own filter.
    fn new(hz: f64, q: f64, rate: f64) -> HighPass {
        let w = std::f64::consts::TAU * hz.min(rate * 0.45) / rate;
        let (sn, cs) = w.sin_cos();
        let al = sn / (2.0 * q);
        let a0 = 1.0 + al;
        HighPass {
            b: [(1.0 + cs) / 2.0 / a0, -(1.0 + cs) / a0, (1.0 + cs) / 2.0 / a0],
            a: [-2.0 * cs / a0, (1.0 - al) / a0],
            ..Default::default()
        }
    }
    /// Filters one sample. Why: the hit's noise goes through it sample by sample.
    fn run(&mut self, x: f64) -> f64 {
        let y = self.b[0] * x + self.b[1] * self.x[0] + self.b[2] * self.x[1] - self.a[0] * self.y[0] - self.a[1] * self.y[1];
        self.x = [x, self.x[0]];
        self.y = [y, self.y[0]];
        y
    }
}

/// One drum hit: its tune and decay as they were at the strike.
///
/// Why: a change of TUNE or DECAY does not change a hit that rings.
#[derive(Clone, Debug)]
pub(super) struct Hit {
    tune: f64,
    /// The seconds to −60 dB.
    decay: f64,
    phases: [f64; 6],
    noise: u64,
    hp: HighPass,
    /// 1, falling quickly after a closed hat chokes it.
    choke: f64,
    pub(super) choking: bool,
}

impl Hit {
    /// Makes a hit of `kind`, with its tune, decay and noise seed. Why: synth.rs starts one for each drum note.
    pub(super) fn new(kind: Wave, tune: f64, decay_ms: f64, rate: f64, seed: u64) -> Hit {
        let hp = match kind {
            Wave::Snare => HighPass::new(1800.0, 0.7, rate),
            _ => HighPass::new(tune, 0.9, rate),
        };
        Hit { tune, decay: (decay_ms / 1000.0).max(0.005), phases: [0.0; 6], noise: seed | 1, hp, choke: 1.0, choking: false }
    }

    /// Gives white noise, −1 … 1. Why: the click, the snares and the hats.
    fn noise(&mut self) -> f64 {
        let mut x = self.noise;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.noise = x;
        (x >> 11) as f64 / (1u64 << 52) as f64 - 1.0
    }

    /// Gives the next sample, `t` seconds after the strike; None after it has died away.
    ///
    /// Why: synth.rs mixes the hit and removes it at None.
    pub(super) fn next(&mut self, kind: Wave, t: f64, rate: f64) -> Option<f64> {
        use std::f64::consts::TAU;
        let env = (-6.907_755 * t / self.decay).exp();
        if self.choking {
            self.choke *= (-1.0 / (0.004 * rate)).exp();
        }
        if env * self.choke < 1e-4 {
            return None;
        }
        let s = match kind {
            Wave::Kick => {
                let f = self.tune * (1.0 + 3.0 * (-t / 0.012).exp());
                self.phases[0] = (self.phases[0] + f / rate) % 1.0;
                let click = self.noise() * (-t / 0.0015).exp() * 0.25;
                ((TAU * self.phases[0]).sin() + click) * env
            }
            Wave::Snare => {
                self.phases[0] = (self.phases[0] + self.tune / rate) % 1.0;
                self.phases[1] = (self.phases[1] + self.tune * 1.47 / rate) % 1.0;
                let body = (0.6 * (TAU * self.phases[0]).sin() + 0.4 * (TAU * self.phases[1]).sin()) * (-6.907_755 * t / (self.decay * 0.5)).exp();
                let n = self.noise();
                let snares = self.hp.run(n) * env;
                0.55 * body + 0.75 * snares
            }
            _ => {
                // Six squares a little apart, and noise, through a high-pass at the tune.
                let f0 = 205.3 * self.tune / 8000.0;
                let mut m = 0.0;
                for (ph, r) in self.phases.iter_mut().zip(HAT_RATIOS) {
                    *ph = (*ph + f0 * r / rate) % 1.0;
                    m += if *ph < 0.5 { 1.0 } else { -1.0 };
                }
                let n = self.noise();
                let x = m / 6.0 * 0.6 + n * 0.5;
                // A short attack, so that the start is not a step.
                self.hp.run(x) * env * (t / 0.0005).min(1.0) * 1.6
            }
        };
        Some(s * self.choke)
    }
}
