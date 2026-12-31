// Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
//! A four-channel Bit Spitter: 1 kHz on AES (Audio Engineering Society) 1/2 and pink noise on AES 3/4, both at -20 dBFS.
//! Run it: cargo run --example use_it
use wbs_generators::spitter8::{Pair8, SpitterBank};

fn main() {
    let tone = Pair8 { pattern: "tone".into(), tone_hertz: 1000.0, level_decibels: Some(-20.0), ..Pair8::default() };
    let pink = Pair8 { pattern: "pink".into(), ..tone.clone() };
    let mut bank = SpitterBank::new(&[tone, pink], 4, 48_000.0);
    let mut out = Vec::new(); // one vector for each channel
    bank.fill(&mut out, 48_000); // one second; call it again for the next one
    for (channel, samples) in out.iter().enumerate() {
        let peak = samples.iter().fold(0.0f64, |largest, sample| largest.max(sample.abs()));
        println!("channel {}: peak {:.1} dBFS", channel + 1, 20.0 * peak.log10());
    }
}
