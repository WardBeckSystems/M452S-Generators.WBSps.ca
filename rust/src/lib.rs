// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! Ward-Beck generators, the Tap side: the sample math of the Tap's MXL (Media eXchange Layer) generator flows and of the Test Signals grains.
//!
//! Why: the user asked for every test-signal generator in one place, for the XTM (Ward-Beck XTM console, web/) and the Tap (this crate). This
//! crate has no I/O: the callers own the rings.
//!
//! Files:
//! - tone.rs: the POD-33 calibrated tone (`Tone`) and the ABP-1 walking 1s (`WalkingOnes`).
//! - grains.rs: the Test Signals grains (`synthesize_test_signal_buffer`: sine, pink noise, sweep, PRBS-15, silence).
//! - spitter.rs: the M452S Bit Spitter, one AES (Audio Engineering Society) pair.
//! - spitter8.rs: the Bit Spitter banks (1, 2, 4, 8, 16 channels).
//! - arpeggio.rs (and arpeggio/): the 8-channel arpeggio song and its synthesizer.
//! - multichannel.rs: the 8-channel test signals (channel ID, diagonal).
//! - identity.rs: the tones that say which channel they are (the stereo patterns of the POD-33, the surround signals of the POD-33S).
//! - nrc.rs: the NRC (National Research Council Canada time service) time signal (pips, ten seconds of silence, the tone on the mark).
//! - ltc.rs (and ltc/): SMPTE (Society of Motion Picture and Television Engineers) ST 12-1 LTC (Linear Timecode), generator and reader.
//!
//! Build with it: `examples/use_it.rs`.

pub mod spitter;
pub mod spitter8;
pub mod arpeggio;
pub mod multichannel;
pub mod shepard;
pub mod identity;
pub mod ltc;
pub mod nrc;
mod grains;
mod tone;

pub use grains::synthesize_test_signal_buffer;
pub use tone::{Tone, WalkingOnes};
