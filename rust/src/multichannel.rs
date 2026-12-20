// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! Eight-channel test signals, planar (one buffer for each channel):
//!
//! - [`ChannelId`]: channel n (1-8) has a sine at n × 100 hertz, all at −18 dBFS. Thus each leg of an 8-channel path is
//!   different by ear or on an analyser.
//! - [`Diagonal`]: a 1 kilohertz tone on each channel, at levels in equal decibel steps from `DIAGONAL_LOW_DBFS` (channel 1)
//!   to `DIAGONAL_HIGH_DBFS` (channel 8). Each `DIAGONAL_HOLD_SECONDS`, it changes to the mirror image (channel 1 high …
//!   channel 8 low) through a
//!   short raised-cosine crossfade. Thus four stereo meters side by side draw a diagonal up, then down.
//!
//! An absolute sample index drives both. Set it from TAI (International Atomic Time) with `set_position`, and the changes come on even seconds.
//! Each frequency is a whole number of hertz, so each sine repeats each `rate` samples. The phase comes from
//! `index mod rate` and does not drift.
//!
//! Why a separate file: the 8-channel signals are one job. Used by: the Tap's 8-channel generator flows.

use std::f64::consts::PI;

/// The channels of each signal. Why: both signals are 8 channels wide.
pub const CHANNELS: usize = 8;
/// The level of the channel ID tones (0 VU (Volume Unit) on the EBU (European Broadcasting Union) scale). Why: a known level on each channel.
pub const ID_LEVEL_DBFS: f64 = -18.0;
/// The channel ID spacing: channel n is n × this. Why: each channel has its own frequency.
pub const ID_STEP_HERTZ: f64 = 100.0;
/// The diagonal's tone. Why: one frequency on all channels, so that only the level changes.
pub const DIAGONAL_FREQUENCY_HERTZ: f64 = 1000.0;
/// The lowest step of the diagonal. Why: the bottom of the staircase.
pub const DIAGONAL_LOW_DBFS: f64 = -38.0;
/// The highest step of the diagonal. Why: the top of the staircase.
pub const DIAGONAL_HIGH_DBFS: f64 = -3.0;
/// The seconds that each half (rising, falling) holds. Why: the meters show each half for this time.
pub const DIAGONAL_HOLD_SECONDS: f64 = 2.0;
/// The crossfade at each change, in seconds. Why: a change with no crossfade gives a click.
pub const DIAGONAL_FADE_SECONDS: f64 = 0.010;

/// Changes decibels to a linear amplitude. Why: the levels are set in dBFS.
fn decibels_to_amplitude(decibels: f64) -> f64 {
    10f64.powf(decibels / 20.0)
}

/// Gives sin(2π × frequency × index / rate). It is exact for each index when the frequency is a whole number of hertz.
///
/// Why: the phase comes from the sample index, so the sine does not drift over a long run.
fn sine_at(frequency: f64, index: u64, sample_rate: u64) -> f64 {
    let index_in_second = (index % sample_rate) as f64;
    (2.0 * PI * frequency * index_in_second / sample_rate as f64).sin()
}

/// The channel ID signal: channel n at n × 100 hertz, −18 dBFS.
///
/// Why: it identifies each leg of an 8-channel path.
pub struct ChannelId {
    sample_rate: u64,
    index: u64,
    amplitude: f64,
}

impl ChannelId {
    /// Makes the signal at `sample_rate`. Why: the flow's rate.
    pub fn new(sample_rate: u32) -> Self {
        ChannelId { sample_rate: sample_rate.max(1) as u64, index: 0, amplitude: decibels_to_amplitude(ID_LEVEL_DBFS) }
    }

    /// Gives the frequency of channel `channel` (0-based). Why: the face and the tests show it.
    pub fn frequency(channel: usize) -> f64 {
        ID_STEP_HERTZ * (channel + 1) as f64
    }

    /// Sets the absolute sample index of the next sample. Why: the Tap locks the signal to International Atomic Time.
    pub fn set_position(&mut self, index: u64) {
        self.index = index;
    }

    /// Fills `out[channel]` for each channel given (usually `CHANNELS`). All buffers have the same length.
    ///
    /// Why: the flow writes planar blocks.
    pub fn fill(&mut self, out: &mut [Vec<f64>]) {
        let frames = out.iter().map(|channel_samples| channel_samples.len()).min().unwrap_or(0);
        for (channel, channel_samples) in out.iter_mut().enumerate() {
            let frequency = Self::frequency(channel);
            for (frame, sample) in channel_samples.iter_mut().take(frames).enumerate() {
                *sample = self.amplitude * sine_at(frequency, self.index + frame as u64, self.sample_rate);
            }
        }
        self.index += frames as u64;
    }
}

/// The diagonal: a level staircase that changes direction each `DIAGONAL_HOLD_SECONDS`.
///
/// Why: four stereo meters side by side show the level of each channel as one diagonal line.
pub struct Diagonal {
    sample_rate: u64,
    index: u64,
    hold: u64,
    fade: u64,
    /// Linear amplitude per channel, rising (phase A); phase B is this reversed.
    rising: [f64; CHANNELS],
}

impl Diagonal {
    /// Makes the signal at `sample_rate`. Why: the flow's rate.
    pub fn new(sample_rate: u32) -> Self {
        let rate = sample_rate.max(1) as u64;
        let mut rising = [0.0; CHANNELS];
        for (channel, amplitude) in rising.iter_mut().enumerate() {
            *amplitude = decibels_to_amplitude(Self::rising_level_dbfs(channel));
        }
        Diagonal {
            sample_rate: rate,
            index: 0,
            hold: ((DIAGONAL_HOLD_SECONDS * rate as f64).round() as u64).max(1),
            fade: (DIAGONAL_FADE_SECONDS * rate as f64).round() as u64,
            rising,
        }
    }

    /// Gives the phase A level of channel `channel` (0-based): equal decibel steps, low to high. Why: the staircase.
    pub fn rising_level_dbfs(channel: usize) -> f64 {
        let step = (DIAGONAL_HIGH_DBFS - DIAGONAL_LOW_DBFS) / (CHANNELS - 1) as f64;
        DIAGONAL_LOW_DBFS + step * channel as f64
    }

    /// Gives the level of channel `channel` in the given phase (false = rising, true = falling). Why: the tests and the face.
    pub fn level_dbfs(channel: usize, falling: bool) -> f64 {
        Self::rising_level_dbfs(if falling { CHANNELS - 1 - channel } else { channel })
    }

    /// Is true while sample `index` is in the falling half (after the crossfade). Why: `gain` selects the phase from it.
    pub fn falling_at(&self, index: u64) -> bool {
        (index / self.hold) % 2 == 1
    }

    /// Sets the absolute sample index of the next sample. Why: the Tap locks the signal to International Atomic Time.
    pub fn set_position(&mut self, index: u64) {
        self.index = index;
    }

    /// Gives the gain of channel `channel` at sample `index`. The new phase fades in over the first `fade` samples after
    /// each change.
    ///
    /// Why: a smooth change with no click.
    fn gain(&self, channel: usize, index: u64) -> f64 {
        let rising = self.rising[channel];
        let falling_gain = self.rising[CHANNELS - 1 - channel];
        let falling = self.falling_at(index);
        let (from, to) = if falling { (rising, falling_gain) } else { (falling_gain, rising) };
        let into = index % self.hold;
        // The very first block (index 0) starts settled.
        if into >= self.fade || index < self.hold {
            return to;
        }
        let progress = 0.5 - 0.5 * (PI * into as f64 / self.fade as f64).cos();
        from + (to - from) * progress
    }

    /// Fills `out[channel]` for each channel given (at most `CHANNELS`). Why: the flow writes planar blocks.
    pub fn fill(&mut self, out: &mut [Vec<f64>]) {
        let frames = out.iter().map(|channel_samples| channel_samples.len()).min().unwrap_or(0);
        for (channel, channel_samples) in out.iter_mut().enumerate().take(CHANNELS) {
            for (frame, sample) in channel_samples.iter_mut().take(frames).enumerate() {
                let index = self.index + frame as u64;
                *sample = self.gain(channel, index) * sine_at(DIAGONAL_FREQUENCY_HERTZ, index, self.sample_rate);
            }
        }
        self.index += frames as u64;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48000;

    fn channel_buffers(frames: usize) -> Vec<Vec<f64>> {
        vec![vec![0.0; frames]; CHANNELS]
    }

    fn peak_decibels(samples: &[f64]) -> f64 {
        20.0 * samples.iter().fold(0.0f64, |largest, sample| largest.max(sample.abs())).log10()
    }

    /// Positive-going zero crossings per second.
    fn measured_frequency(samples: &[f64]) -> f64 {
        let ups = samples.windows(2).filter(|pair| pair[0] < 0.0 && pair[1] >= 0.0).count();
        ups as f64 * RATE as f64 / samples.len() as f64
    }

    #[test]
    fn channel_id_frequencies_and_level() {
        let mut generator = ChannelId::new(RATE);
        let mut buffers = channel_buffers(RATE as usize);
        generator.fill(&mut buffers);
        for (channel, channel_samples) in buffers.iter().enumerate() {
            let want = 100.0 * (channel + 1) as f64;
            assert_eq!(ChannelId::frequency(channel), want);
            assert!((measured_frequency(channel_samples) - want).abs() <= 1.0, "channel{} {} Hz", channel + 1, measured_frequency(channel_samples));
            assert!((peak_decibels(channel_samples) - ID_LEVEL_DBFS).abs() < 0.01, "channel{} {} dB", channel + 1, peak_decibels(channel_samples));
        }
    }

    #[test]
    fn channel_id_is_continuous_across_blocks() {
        let mut one_block = ChannelId::new(RATE);
        let mut whole = channel_buffers(1024);
        one_block.fill(&mut whole);
        let mut two_blocks = ChannelId::new(RATE);
        let mut first = channel_buffers(256);
        let mut rest = channel_buffers(768);
        two_blocks.fill(&mut first);
        two_blocks.fill(&mut rest);
        for channel in 0..CHANNELS {
            assert_eq!(&whole[channel][..256], &first[channel][..]);
            assert_eq!(&whole[channel][256..], &rest[channel][..]);
        }
    }

    #[test]
    fn diagonal_levels_step_evenly() {
        assert_eq!(Diagonal::rising_level_dbfs(0), -38.0);
        assert_eq!(Diagonal::rising_level_dbfs(7), -3.0);
        for channel in 1..CHANNELS {
            let step = Diagonal::rising_level_dbfs(channel) - Diagonal::rising_level_dbfs(channel - 1);
            assert!((step - 5.0).abs() < 1e-9);
            assert_eq!(Diagonal::level_dbfs(channel, true), Diagonal::rising_level_dbfs(CHANNELS - 1 - channel));
        }
        // Measured: the first half rises, every channel at its step, 1 kilohertz.
        let mut generator = Diagonal::new(RATE);
        let mut buffers = channel_buffers(4800);
        generator.fill(&mut buffers);
        for (channel, channel_samples) in buffers.iter().enumerate() {
            assert!((peak_decibels(channel_samples) - Diagonal::level_dbfs(channel, false)).abs() < 0.01, "channel{}", channel + 1);
            assert!((measured_frequency(channel_samples) - 1000.0).abs() <= 10.0);
        }
    }

    #[test]
    fn diagonal_flips_every_two_seconds() {
        let generator = Diagonal::new(RATE);
        let hold = 2 * RATE as u64;
        assert!(!generator.falling_at(0));
        assert!(!generator.falling_at(hold - 1));
        assert!(generator.falling_at(hold));
        assert!(generator.falling_at(2 * hold - 1));
        assert!(!generator.falling_at(2 * hold));

        // 100 milliseconds just after the first flip, past the fade: falling (channel 1 -3, channel 8 -38).
        let fade = (DIAGONAL_FADE_SECONDS * RATE as f64) as u64;
        let mut generator = Diagonal::new(RATE);
        generator.set_position(hold + fade);
        let mut buffers = channel_buffers(4800);
        generator.fill(&mut buffers);
        for (channel, channel_samples) in buffers.iter().enumerate() {
            assert!((peak_decibels(channel_samples) - Diagonal::level_dbfs(channel, true)).abs() < 0.01, "channel{}", channel + 1);
        }
        // and back to rising at 4 seconds.
        generator.set_position(2 * hold + fade);
        generator.fill(&mut buffers);
        assert!((peak_decibels(&buffers[0]) + 38.0).abs() < 0.01);
        assert!((peak_decibels(&buffers[7]) + 3.0).abs() < 0.01);
    }

    #[test]
    fn diagonal_crossfade_has_no_jump() {
        // Across the flip, the gain moves in small steps over the 10 milliseconds fade.
        let generator = Diagonal::new(RATE);
        let hold = 2 * RATE as u64;
        let fade = (DIAGONAL_FADE_SECONDS * RATE as f64) as u64;
        assert_eq!(fade, 480);
        for channel in 0..CHANNELS {
            let mut previous = generator.gain(channel, hold - 1);
            for index in hold..hold + fade + 1 {
                let now = generator.gain(channel, index);
                assert!((now - previous).abs() < 0.01, "channel{} at {}", channel + 1, index);
                previous = now;
            }
            assert_eq!(generator.gain(channel, hold + fade), decibels_to_amplitude(Diagonal::level_dbfs(channel, true)));
        }
    }
}
