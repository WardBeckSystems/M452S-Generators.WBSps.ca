// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! The Shepard tone as two diagonals: eight channels, one voice on each, one octave between neighbours.
//!
//! - ASCENDING: each voice climbs from `LOW_HERTZ` through eight octaves. Its level climbs with its pitch, by `SPAN_DECIBELS`.
//! - DESCENDING: the exact mirror in time. Pitch and level go down together.
//! - A voice at the end of its path fades in the last octave (`TOP_FADE`) and starts again at the other end. The other
//!   seven voices hide that, so the tone seems to climb (or fall) for ever.
//!
//! On eight bars the levels are one diagonal, and the diagonal moves along the channels.
//!
//! The place of each voice comes from an absolute sample index ([`Shepard::set_position`], from TAI (International Atomic Time)). The phase is the
//! sum of the frequency, so a change of speed or level gives no click.
//!
//! Why a separate file: the signal has its own law of pitch and level. Used by: the Tap's two Shepard flows.

use std::f64::consts::PI;

/// The voices, one for each channel. Why: one octave for each channel of an 8-channel flow.
pub const VOICES: usize = 8;
/// The lowest pitch. Why: eight octaves above it is 10 240 hertz, in the range of each loudspeaker and each ear.
pub const LOW_HERTZ: f64 = 40.0;
/// The level that a voice gains on its way up. Why: the eight bars then draw a clear diagonal.
pub const SPAN_DECIBELS: f64 = 35.0;
/// The part of the path, at the high end, in which a voice fades (one octave of eight). Why: no voice stops suddenly.
pub const TOP_FADE: f64 = 1.0 / VOICES as f64;
/// The part of the path, at the low end, in which a voice fades. Why: it is already `SPAN_DECIBELS` down, so it is short.
pub const LOW_FADE: f64 = TOP_FADE / 4.0;
/// The range of the level of the loudest voice, dBFS. Why: the API (application programming interface) and the face use the same limits.
pub const LEVEL_RANGE: (f64, f64) = (-60.0, 0.0);
/// The range of the time of one octave, seconds (the name is kept: the Tap's Shepard flows import it). Why: as for the
/// level.
pub const OCTAVE_SECONDS_RANGE: (f64, f64) = (0.5, 60.0);
/// The time constant of a level change, seconds. Why: a step of the knob gives no click.
const SMOOTH_SECONDS: f64 = 0.02;
/// The frames between two exact looks at the gain and the pitch. Why: two thirds of a millisecond at 48 kilohertz, in
/// which a voice moves far less than can be heard.
const CONTROL_FRAMES: usize = 32;

/// The way that the tone seems to go. Why: there is one generator for each.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Direction {
    Up,
    Down,
}

/// Gives the pitch at `place` (0 = low end, 1 = high end). Why: equal times give equal musical intervals.
pub fn pitch_hertz(place: f64) -> f64 {
    LOW_HERTZ * (place * VOICES as f64).exp2()
}

/// Gives the gain at `place`, where 1.0 is the level set. It climbs in decibels with the pitch; each end has a fade.
/// Why: the level and the pitch go together, and a voice comes and goes without a click.
pub fn gain(place: f64) -> f64 {
    let climb = (place / (1.0 - TOP_FADE)).min(1.0);
    let edge = (place / LOW_FADE).min((1.0 - place) / TOP_FADE).clamp(0.0, 1.0);
    10f64.powf((climb - 1.0) * SPAN_DECIBELS / 20.0) * (0.5 - 0.5 * (PI * edge).cos())
}

/// The generator of one direction. Why: each Shepard flow owns one.
pub struct Shepard {
    rate: f64,
    direction: Direction,
    /// The time on the path, 0 … 1, of voice 1. The other voices are each 1/8 further.
    time: f64,
    phase: [f64; VOICES],
    octave_seconds: f64,
    /// The amplitude now and the amplitude set.
    amplitude: f64,
    want: f64,
}

impl Shepard {
    /// Makes the generator. Why: the flow's rate and direction do not change.
    pub fn new(rate: u32, direction: Direction, level_dbfs: f64, octave_seconds: f64) -> Self {
        let mut generator = Shepard { rate: rate.max(1) as f64, direction, time: 0.0, phase: [0.0; VOICES], octave_seconds: 1.0, amplitude: 0.0, want: 0.0 };
        generator.set(level_dbfs, octave_seconds);
        generator.amplitude = generator.want;
        generator
    }

    /// Sets the level of the loudest voice (dBFS) and the time of one octave (seconds). Why: the LEVEL and SPEED knobs.
    pub fn set(&mut self, level_dbfs: f64, octave_seconds: f64) {
        self.want = 10f64.powf(level_dbfs.clamp(LEVEL_RANGE.0, LEVEL_RANGE.1) / 20.0);
        self.octave_seconds = octave_seconds.clamp(OCTAVE_SECONDS_RANGE.0, OCTAVE_SECONDS_RANGE.1);
    }

    /// Sets the absolute sample index of the next sample. Why: two Taps on the same International Atomic Time play the same place.
    pub fn set_position(&mut self, index: u64) {
        self.time = (index as f64 / (self.rate * self.octave_seconds * VOICES as f64)).fract();
    }

    /// Gives the place (0 = low, 1 = high) of voice `channel` now. Why: the tests and the fill use one law.
    pub fn place(&self, channel: usize) -> f64 {
        self.place_at(self.time, channel)
    }

    /// Gives the place of voice `channel` when voice 1 is at `time` on the path.
    fn place_at(&self, time: f64, channel: usize) -> f64 {
        let place = (time + channel as f64 / VOICES as f64).fract();
        // Down is the mirror: on the bars the one diagonal climbs to the right and the other falls to the right.
        match self.direction {
            Direction::Up => place,
            Direction::Down => 1.0 - place,
        }
    }

    /// Fills `out[channel]` for each voice (at most `VOICES`). Why: the flow writes planar blocks.
    ///
    /// The gain and the pitch are worked out each `CONTROL_FRAMES` frames and go in a straight line between: a voice
    /// needs 40 seconds or more for its path, and a power, an exponential and a cosine for each sample of sixteen voices cost most
    /// of the generator's processor time (Ward-Beck-Audio-Tap#38).
    pub fn fill(&mut self, out: &mut [Vec<f64>]) {
        let frames = out.iter().map(|channel_samples| channel_samples.len()).min().unwrap_or(0);
        let step = 1.0 / (self.rate * self.octave_seconds * VOICES as f64);
        let smooth = 1.0 - (-1.0 / (SMOOTH_SECONDS * self.rate)).exp();
        let mut done = 0;
        while done < frames {
            let length = (frames - done).min(CONTROL_FRAMES);
            let (amplitude_before, time_before) = (self.amplitude, self.time);
            for (channel, channel_samples) in out.iter_mut().enumerate().take(VOICES) {
                let (mut amplitude, mut time, mut phase) = (amplitude_before, time_before, self.phase[channel]);
                let first = self.place_at(time_before, channel);
                let last = self.place_at((time_before + step * length as f64).fract(), channel);
                // A voice that starts again in this stretch jumps: it is worked out frame by frame.
                let jumps = (last - first).abs() > 0.5;
                let (mut level, mut increment) = (gain(first), pitch_hertz(first) / self.rate);
                let level_change = (gain(last) - level) / length as f64;
                let increment_change = (pitch_hertz(last) / self.rate - increment) / length as f64;
                for sample in &mut channel_samples[done..done + length] {
                    amplitude += (self.want - amplitude) * smooth;
                    if jumps {
                        let place = self.place_at(time, channel);
                        (level, increment) = (gain(place), pitch_hertz(place) / self.rate);
                    }
                    *sample = amplitude * level * (2.0 * PI * phase).sin();
                    phase = (phase + increment).fract();
                    if !jumps {
                        level += level_change;
                        increment += increment_change;
                    }
                    time = (time + step).fract();
                }
                self.phase[channel] = phase;
            }
            for _ in 0..length {
                self.amplitude += (self.want - self.amplitude) * smooth;
                self.time = (self.time + step).fract();
            }
            done += length;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: u32 = 48000;

    /// The straight lines between the looks give the sound of the exact law, also over the jump of a voice. Why:
    /// Ward-Beck-Audio-Tap#38.
    #[test]
    fn the_fill_follows_the_exact_law() {
        for direction in [Direction::Up, Direction::Down] {
            let played = play(direction, 0.0, 12.0);
            let exact = Shepard::new(RATE, direction, -12.0, 5.0);
            let step = 1.0 / (exact.rate * exact.octave_seconds * VOICES as f64);
            let amplitude = 10f64.powf(-12.0 / 20.0);
            for (channel, channel_samples) in played.iter().enumerate() {
                let (mut time, mut phase) = (0.0f64, 0.0f64);
                let mut worst = 0.0f64;
                for sample in channel_samples {
                    let place = exact.place_at(time, channel);
                    worst = worst.max((sample - amplitude * gain(place) * (2.0 * PI * phase).sin()).abs());
                    phase = (phase + pitch_hertz(place) / exact.rate).fract();
                    time = (time + step).fract();
                }
                assert!(worst < 0.001, "{direction:?} voice {}: {worst}", channel + 1);
            }
        }
    }

    /// Plays `seconds` from `at` seconds. Why: the tests hear the generator as a flow does.
    fn play(direction: Direction, at: f64, seconds: f64) -> Vec<Vec<f64>> {
        let mut generator = Shepard::new(RATE, direction, -12.0, 5.0);
        generator.set_position((at * RATE as f64) as u64);
        let mut out = vec![vec![0.0; (seconds * RATE as f64) as usize]; VOICES];
        generator.fill(&mut out);
        out
    }

    /// Gives the frequency from the rising zero crossings. Why: the tests measure the sound, not the law.
    fn measured_hertz(samples: &[f64]) -> f64 {
        samples.windows(2).filter(|pair| pair[0] < 0.0 && pair[1] >= 0.0).count() as f64 * RATE as f64 / samples.len() as f64
    }

    /// Gives the peak level in dBFS. Why: as above.
    fn peak_decibels(samples: &[f64]) -> f64 {
        20.0 * samples.iter().fold(0.0f64, |largest, sample| largest.max(sample.abs())).log10()
    }

    /// Ascending: each voice that is not in a fade gains pitch and level. Descending: each loses both.
    #[test]
    fn pitch_and_level_go_together() {
        for (direction, sign) in [(Direction::Up, 1.0), (Direction::Down, -1.0)] {
            let (earlier, later) = (play(direction, 1.0, 0.25), play(direction, 3.5, 0.25));
            let clear = (0..VOICES).filter(|&channel| {
                let place_at = |at: f64| { let mut generator = Shepard::new(RATE, direction, -12.0, 5.0); generator.set_position((at * RATE as f64) as u64); generator.place(channel) };
                [1.0, 3.75].iter().all(|&time| place_at(time) > LOW_FADE && place_at(time) < 1.0 - TOP_FADE)
            });
            let mut voices_looked_at = 0;
            for channel in clear {
                let (pitch_ratio, level_change) = (measured_hertz(&later[channel]) / measured_hertz(&earlier[channel]), peak_decibels(&later[channel]) - peak_decibels(&earlier[channel]));
                // 2.5 seconds at 5 seconds for each octave: half an octave, and 2.5 decibels (35 decibels in seven octaves).
                assert!((pitch_ratio.log2() * sign - 0.5).abs() < 0.12, "{direction:?} ch{} pitch x{pitch_ratio}", channel + 1);
                assert!((level_change * sign - 2.5).abs() < 0.3, "{direction:?} ch{} level {level_change} dB", channel + 1);
                voices_looked_at += 1;
            }
            assert!(voices_looked_at >= 5, "{voices_looked_at} voices looked at");
        }
    }

    /// After the time of one octave the sound is the same, one channel over. Why: this is what makes it endless.
    #[test]
    fn one_octave_later_each_channel_is_its_neighbour() {
        for direction in [Direction::Up, Direction::Down] {
            let (mut earlier, mut later) = (Shepard::new(RATE, direction, -12.0, 5.0), Shepard::new(RATE, direction, -12.0, 5.0));
            earlier.set_position(RATE as u64);
            later.set_position(6 * RATE as u64);
            for channel in 0..VOICES {
                assert!((later.place(channel) - earlier.place((channel + 1) % VOICES)).abs() < 1e-9, "{direction:?} ch{}", channel + 1);
            }
        }
    }

    /// The loudest voice is at the level set, the sum of the levels stays even, and no sample jumps at a wrap.
    #[test]
    fn level_is_steady_and_the_wrap_is_silent() {
        for direction in [Direction::Up, Direction::Down] {
            let out = play(direction, 0.0, 40.0);
            let power = |from: usize| out.iter().map(|channel_samples| channel_samples[from..from + 24000].iter().map(|sample| sample * sample).sum::<f64>()).sum::<f64>();
            let powers: Vec<f64> = (0..79).map(|half_second| 10.0 * power(half_second * 24000).log10()).collect();
            let (lowest, highest) = powers.iter().fold((f64::MAX, f64::MIN), |(low, high), &power| (low.min(power), high.max(power)));
            assert!(highest - lowest < 3.0, "{direction:?} the whole moves {} dB", highest - lowest);
            for (channel, channel_samples) in out.iter().enumerate() {
                assert!((peak_decibels(channel_samples) + 12.0).abs() < 0.2, "{direction:?} ch{} peak {}", channel + 1, peak_decibels(channel_samples));
            }
        }
        assert!(gain(0.0) < 1e-9 && gain(1.0) < 1e-9);
    }
}
