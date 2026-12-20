// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The Test Signals grains: one buffer of interleaved stereo f32 for each signal type (sine, pink noise, sweep, PRBS-15,
//! silence).
//!
//! Why a separate file: a grain is one whole buffer, made in one call. The block generators are in tone.rs. Used by:
//! lib.rs (re-exported as `wbs_generators::synthesize_test_signal_buffer`), the Tap's Test Signals.

/// A small PRNG (pseudo-random number generator) in place of Python's random.random() (pink noise only).
///
/// Why: the grains were first made in Python; this keeps the same kind of noise without a crate.
struct SplitMix(u64);

impl SplitMix {
    /// Makes a generator seeded from the time and the process id. Why: each grain of noise is different.
    fn seeded() -> Self {
        let nanoseconds = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|since_epoch| since_epoch.as_nanos() as u64)
            .unwrap_or(0x1234_5678);
        SplitMix(nanoseconds ^ ((std::process::id() as u64) << 32))
    }
    /// Gives the next 64 random bits (SplitMix64). Why: the base of `random`.
    fn next_unsigned_64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut mixed = self.0;
        mixed = (mixed ^ (mixed >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        mixed = (mixed ^ (mixed >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        mixed ^ (mixed >> 31)
    }
    /// Gives a random number in 0 … 1. Why: the white noise of the pink filter.
    fn random(&mut self) -> f64 {
        (self.next_unsigned_64() >> 11) as f64 / (1u64 << 53) as f64
    }
}

/// Makes IEEE 754 Float32 *interleaved* stereo samples of a broadcast test signal (the same bytes that the Python wrote
/// to each Test Signals `channels` file).
///
/// Why: the Tap's Test Signals send these grains. `signal_type` is sine_1000, sine_400, sine_100, silence, pink_noise,
/// sweep, sweep_lin (linear, XTM.WBSps.ca#145; the XTM (Ward-Beck XTM console) issue) or bitbuddy; another value gives sine_1000. The result has `frame_count` × 8 bytes.
pub fn synthesize_test_signal_buffer(signal_type: &str, frame_count: usize, sample_rate: u32) -> Vec<u8> {
    let rate = sample_rate as f64;
    let mut out: Vec<u8> = Vec::with_capacity(frame_count * 8);
    let mut push = |value: f64| {
        let bytes = (value as f32).to_le_bytes();
        out.extend_from_slice(&bytes);
        out.extend_from_slice(&bytes);
    };
    let sine = |frequency: f64, push: &mut dyn FnMut(f64)| {
        let amplitude = 0.1;
        let phase_increment = 2.0 * std::f64::consts::PI * frequency / rate;
        for frame in 0..frame_count {
            push(amplitude * (phase_increment * frame as f64).sin());
        }
    };
    match signal_type {
        "sine_1000" => sine(1000.0, &mut push),
        "sine_400" => sine(400.0, &mut push),
        "sine_100" => sine(100.0, &mut push),
        "silence" => return vec![0u8; frame_count * 2 * 4],
        "pink_noise" => {
            let mut random_source = SplitMix::seeded();
            let amplitude = 0.08;
            // The seven filter stages of Paul Kellett's pink filter.
            let mut stages = [0.0f64; 7];
            for _ in 0..frame_count {
                let white = random_source.random() * 2.0 - 1.0;
                stages[0] = 0.99886 * stages[0] + white * 0.0555179;
                stages[1] = 0.99332 * stages[1] + white * 0.0750759;
                stages[2] = 0.96900 * stages[2] + white * 0.1538520;
                stages[3] = 0.86650 * stages[3] + white * 0.3104856;
                stages[4] = 0.55000 * stages[4] + white * 0.5329522;
                stages[5] = -0.7616 * stages[5] - white * 0.0168980;
                let pink = (stages[0] + stages[1] + stages[2] + stages[3] + stages[4] + stages[5] + stages[6] + white * 0.5362) * 0.11 * amplitude;
                stages[6] = white * 0.115926;
                push(pink);
            }
        }
        "sweep" => {
            let start_frequency = 20.0f64;
            let end_frequency = 20000.0f64;
            let duration = frame_count as f64 / rate;
            let amplitude = 0.1;
            let log_ratio = (end_frequency / start_frequency).ln();
            for frame in 0..frame_count {
                let time = frame as f64 / rate;
                let phase = 2.0 * std::f64::consts::PI * start_frequency * ((end_frequency / start_frequency).powf(time / duration) - 1.0)
                    / (log_ratio / duration);
                push(amplitude * phase.sin());
            }
        }
        "sweep_lin" => {
            // 20 hertz → 20 kilohertz, linear over the buffer:
            // phase = 2π (start × time + (end − start) × time² / (2 × duration))
            let (start_frequency, end_frequency) = (20.0f64, 20000.0f64);
            let duration = frame_count as f64 / rate;
            for frame in 0..frame_count {
                let time = frame as f64 / rate;
                let phase = 2.0 * std::f64::consts::PI * (start_frequency * time + (end_frequency - start_frequency) * time * time / (2.0 * duration));
                push(0.1 * phase.sin());
            }
        }
        "bitbuddy" => {
            let amplitude = 0.1;
            let mut shift_register: u32 = 0x7ACE;
            for _ in 0..frame_count {
                let bit = (shift_register ^ (shift_register >> 1)) & 1;
                shift_register = (shift_register >> 1) | (bit << 14);
                push(if bit != 0 { amplitude } else { -amplitude });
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
    fn grains_are_stereo_float_32() {
        for signal_type in ["sine_1000", "sine_400", "sine_100", "silence", "pink_noise", "sweep", "sweep_lin", "bitbuddy", "master"] {
            assert_eq!(synthesize_test_signal_buffer(signal_type, 64, 48000).len(), 64 * 8, "{}", signal_type);
        }
    }

    #[test]
    fn linear_sweep_crossings_rise_linearly() {
        // One second, 20 hertz → 20 kilohertz: the crossings in the 10 windows of 100 milliseconds rise by the same step (about 400).
        let bytes = synthesize_test_signal_buffer("sweep_lin", 48000, 48000);
        let left: Vec<f32> = bytes.chunks(8).map(|frame| f32::from_le_bytes([frame[0], frame[1], frame[2], frame[3]])).collect();
        let crossings: Vec<f64> = left.chunks(4800).map(|window| window.windows(2).filter(|pair| (pair[0] >= 0.0) != (pair[1] >= 0.0)).count() as f64).collect();
        let steps: Vec<f64> = crossings.windows(2).map(|pair| pair[1] - pair[0]).collect();
        assert!(steps.iter().all(|step| (step - 399.6).abs() < 4.0), "{crossings:?}");
    }
}
