// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! Ward-Beck generators, the Tap side: the sample math of the Tap's MXL generator flows and of the Test Signals grains.
//!
//! Why: the user asked for every test-signal generator in one place, for the XTM (web/) and the Tap (this crate). This
//! crate has no I/O: the callers own the rings.
//!
//! Files:
//! - tone.rs: the POD-33 calibrated tone (`Tone`) and the ABP-1 walking 1s (`WalkingOnes`).
//! - grains.rs: the Test Signals grains (`synthesize_test_signal_buffer`: sine, pink noise, sweep, PRBS-15, silence).
//! - spitter.rs: the M452S Bit Spitter, one AES pair.
//! - spitter8.rs: the Bit Spitter banks (1, 2, 4, 8, 16 channels).
//! - arpeggio.rs (and arpeggio/): the 8-channel arpeggio song and its synth.
//! - multichannel.rs: the 8-channel test signals (channel ID, diagonal).
//! - nrc.rs: the NRC time signal (pips, ten seconds of silence, the tone on the mark).
//! - ltc.rs (and ltc/): SMPTE ST 12-1 LTC, generator and reader.
//!
//! Build with it: `examples/use_it.rs`.

pub mod spitter;
pub mod spitter8;
pub mod arpeggio;
pub mod multichannel;
pub mod shepard;
pub mod ltc;
pub mod nrc;
mod grains;
mod tone;

pub use grains::synthesize_test_signal_buffer;
pub use tone::{Tone, WalkingOnes};
