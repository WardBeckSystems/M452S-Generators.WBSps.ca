// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The Test Signals grains: one buffer of interleaved stereo f32 for each signal type (sine, pink noise, sweep, PRBS-15,
//! silence).
//!
//! Why a separate file: a grain is one whole buffer, made in one call. The block generators are in tone.rs. Used by:
//! lib.rs (re-exported as `wbs_generators::synthesize_test_signal_buffer`), the Tap's Test Signals.

/// A small PRNG in place of Python's random.random() (pink noise only).
///
/// Why: the grains were first made in Python; this keeps the same kind of noise without a crate.
struct SplitMix(u64);

impl SplitMix {
    /// Makes a generator seeded from the time and the process id. Why: each grain of noise is different.
    fn seeded() -> Self {
        let t = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0x1234_5678);
        SplitMix(t ^ ((std::process::id() as u64) << 32))
    }
    /// Gives the next 64 random bits (SplitMix64). Why: the base of `random`.
    fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    /// Gives a random number in 0 … 1. Why: the white noise of the pink filter.
    fn random(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 / (1u64 << 53) as f64
    }
}

/// Makes IEEE 754 Float32 *interleaved* stereo samples of a broadcast test signal (the same bytes that the Python wrote
/// to each Test Signals `channels` file).
///
/// Why: the Tap's Test Signals send these grains. `signal_type` is sine_1000, sine_400, sine_100, silence, pink_noise,
/// sweep, sweep_lin (linear, XTM.WBSps.ca#145) or bitbuddy; another value gives sine_1000. The result has `num_frames` × 8 bytes.
pub fn synthesize_test_signal_buffer(signal_type: &str, num_frames: usize, sample_rate: u32) -> Vec<u8> {
    let sr = sample_rate as f64;
    let mut out: Vec<u8> = Vec::with_capacity(num_frames * 8);
    let mut push = |v: f64| {
        let b = (v as f32).to_le_bytes();
        out.extend_from_slice(&b);
        out.extend_from_slice(&b);
    };
    let sine = |freq: f64, push: &mut dyn FnMut(f64)| {
        let amp = 0.1;
        let phase_inc = 2.0 * std::f64::consts::PI * freq / sr;
        for i in 0..num_frames {
            push(amp * (phase_inc * i as f64).sin());
        }
    };
    match signal_type {
        "sine_1000" => sine(1000.0, &mut push),
        "sine_400" => sine(400.0, &mut push),
        "sine_100" => sine(100.0, &mut push),
        "silence" => return vec![0u8; num_frames * 2 * 4],
        "pink_noise" => {
            let mut rng = SplitMix::seeded();
            let amp = 0.08;
            let (mut b0, mut b1, mut b2, mut b3, mut b4, mut b5, mut b6) = (0.0f64, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
            for _ in 0..num_frames {
                let white = rng.random() * 2.0 - 1.0;
                b0 = 0.99886 * b0 + white * 0.0555179;
                b1 = 0.99332 * b1 + white * 0.0750759;
                b2 = 0.96900 * b2 + white * 0.1538520;
                b3 = 0.86650 * b3 + white * 0.3104856;
                b4 = 0.55000 * b4 + white * 0.5329522;
                b5 = -0.7616 * b5 - white * 0.0168980;
                let pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11 * amp;
                b6 = white * 0.115926;
                push(pink);
            }
        }
        "sweep" => {
            let f_start = 20.0f64;
            let f_end = 20000.0f64;
            let duration = num_frames as f64 / sr;
            let amp = 0.1;
            let log_ratio = (f_end / f_start).ln();
            for i in 0..num_frames {
                let t = i as f64 / sr;
                let phase = 2.0 * std::f64::consts::PI * f_start * ((f_end / f_start).powf(t / duration) - 1.0)
                    / (log_ratio / duration);
                push(amp * phase.sin());
            }
        }
        "sweep_lin" => {
            // 20 Hz → 20 kHz, linear over the buffer: phase = 2π (f0 t + (f1 − f0) t² / 2T)
            let (f0, f1) = (20.0f64, 20000.0f64);
            let duration = num_frames as f64 / sr;
            for i in 0..num_frames {
                let t = i as f64 / sr;
                let phase = 2.0 * std::f64::consts::PI * (f0 * t + (f1 - f0) * t * t / (2.0 * duration));
                push(0.1 * phase.sin());
            }
        }
        "bitbuddy" => {
            let amp = 0.1;
            let mut lfsr: u32 = 0x7ACE;
            for _ in 0..num_frames {
                let bit = (lfsr ^ (lfsr >> 1)) & 1;
                lfsr = (lfsr >> 1) | (bit << 14);
                push(if bit != 0 { amp } else { -amp });
            }
        }
        _ => sine(1000.0, &mut push),
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grains_are_stereo_f32() {
        for t in ["sine_1000", "sine_400", "sine_100", "silence", "pink_noise", "sweep", "sweep_lin", "bitbuddy", "master"] {
            assert_eq!(synthesize_test_signal_buffer(t, 64, 48000).len(), 64 * 8, "{}", t);
        }
    }

    #[test]
    fn sweep_lin_crossings_rise_linearly() {
        // One second, 20 Hz → 20 kHz: the crossings in the 10 windows of 100 ms rise by the same step (about 400).
        let b = synthesize_test_signal_buffer("sweep_lin", 48000, 48000);
        let l: Vec<f32> = b.chunks(8).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect();
        let z: Vec<f64> = l.chunks(4800).map(|w| w.windows(2).filter(|p| (p[0] >= 0.0) != (p[1] >= 0.0)).count() as f64).collect();
        let steps: Vec<f64> = z.windows(2).map(|w| w[1] - w[0]).collect();
        assert!(steps.iter().all(|d| (d - 399.6).abs() < 4.0), "{z:?}");
    }
}
