// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The continuous tone generators of the Tap's MXL (Media eXchange Layer) generator flows: the POD-33 calibrated tone and the ABP-1 walking 1s.
//!
//! Why a separate file: these generators make one block at a time for a ring. The Test Signals grains (grains.rs) make
//! one whole buffer. Used by: lib.rs (re-exported as `wbs_generators::Tone` and `wbs_generators::WalkingOnes`), the Tap's
//! generator flows.

/// The POD-33 calibrated tone: a continuous sine, one block at a time.
///
/// Why: the Tap's POD-33 generator flow needs a tone at an exact level that continues across blocks.
pub struct Tone {
    phase: f64,
    phase_increment: f64,
    amplitude: f64,
}

impl Tone {
    /// Makes a tone at `frequency` hertz and `level_dbfs` (for example −18.0 for 0 VU (Volume Unit) on the EBU (European Broadcasting Union) scale).
    ///
    /// Why: each POD-33 reference sets its frequency and level.
    pub fn new(frequency: f64, level_dbfs: f64, sample_rate: f64) -> Self {
        Tone { phase: 0.0, phase_increment: 2.0 * std::f64::consts::PI * frequency / sample_rate, amplitude: 10f64.powf(level_dbfs / 20.0) }
    }
    /// Fills `out` with the next samples. Why: the generator flow writes one block into the ring at a time.
    pub fn fill(&mut self, out: &mut [f64]) {
        let two_pi = 2.0 * std::f64::consts::PI;
        for sample in out.iter_mut() {
            *sample = self.amplitude * self.phase.sin();
            self.phase += self.phase_increment;
            if self.phase > two_pi {
                self.phase -= two_pi;
            }
        }
    }
}

/// The ABP-1 walking 1s: one bit each second, as a 1 kHz bipolar square at the weight of that bit
/// (−6, −12 … −60 dBFS for `bits` = 10). The steps are locked to the ring position.
///
/// Why: a walking-1s signal shows each bit of a digital path; a stuck or lost bit shows as a wrong step.
pub struct WalkingOnes {
    /// The sample rate (hertz).
    pub sample_rate: usize,
    /// The number of steps in the walk.
    pub bits: usize,
    sample_index: usize,
}

impl WalkingOnes {
    /// Makes the generator. Why: the Tap gives the flow's rate and the number of bits to walk.
    pub fn new(sample_rate: usize, bits: usize) -> Self {
        WalkingOnes { sample_rate, bits, sample_index: 0 }
    }
    /// Fills `out`. `head` is the ring's write head and `ring_length` is the ring length (frames).
    ///
    /// Why: the step comes from the ring position, so that each step starts on the second of the ring.
    pub fn fill(&mut self, out: &mut [f64], head: usize, ring_length: usize) {
        let half_period = self.sample_rate / 2000;
        for (offset, sample) in out.iter_mut().enumerate() {
            let step = (((head + offset) % ring_length) / self.sample_rate) % self.bits;
            let amplitude = 2f64.powi(-(step as i32 + 1));
            *sample = if ((self.sample_index + offset) / half_period) % 2 == 0 { amplitude } else { -amplitude };
        }
        self.sample_index += out.len();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tone_level() {
        let mut tone = Tone::new(1000.0, -18.0, 48000.0);
        let mut block = vec![0.0; 4800];
        tone.fill(&mut block);
        let peak = block.iter().fold(0.0f64, |largest, sample| largest.max(sample.abs()));
        assert!((20.0 * peak.log10() + 18.0).abs() < 0.01);
    }

    #[test]
    fn walking_ones_steps() {
        let mut walking = WalkingOnes::new(48000, 10);
        let mut block = vec![0.0; 4];
        walking.fill(&mut block, 0, 480000);
        assert_eq!(block[0], 0.5);
        walking.fill(&mut block, 48000 * 3, 480000);
        assert_eq!(block[0].abs(), 1.0 / 16.0);
    }
}
