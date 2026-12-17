# Ward-Beck Generators

Every Ward-Beck test-signal generator in one place, shared by the XTM and the
Ward-Beck Audio Tap daemon. Use them to line up levels, to check a path, and to see what a receiver does with a bad
signal.

| Model | Module | Where it is in the XTM |
|---|---|---|
| **POD-33** | REFERENCE TONE, four of them | TONES → REF TONES |
| **POD-33A**, **POD-33D** | ASCENDING, DESCENDING: the two Shepard tones | TONES → REF TONES |
| **M452S** | BIT SPITTER, XTM EXTRAS, SET, and one module for each AES pair | TONES → SPITTERS |
| **M452F** | BATCH: many odd AES67 flows | TONES → SPITTERS |
| **M452M** | CH 1 … CH 8, TRACKS, ARP: the arpeggio | TONES → ARPEGGIO |

Modules with the same number do one job together; the name at the foot tells them apart. The pair modules of the SET
are copies: the foot shows the output pair (AES 1/2, AES 3/4 … AES 15/16). The numbers come from the
[M452 Oscillator Module](https://github.com/WardBeckSystems/MODULES.MONITORING.M452-Oscillator-Module). Until December
2026 the M452S was ABS-1, ABS-2, ABS-16 and ABS-12 … ABS-1516, and the M452F was ABF-1.

| Generator | Browser (`web/`) | Daemon (`rust/`) |
|---|---|---|
| POD-33 reference tones: four REF modules (FREQUENCY 100 Hz / 400 Hz / 1 kHz or a split left / right; LEVEL 0 … -40 dBFS, -18 EBU, -20 SMPTE, Off; CHANNEL stereo / left / right / Ø 180°; BEEP STEADY / L ONLY, 1 2 3 4 a second, 1 / 2 / 10 PPS on the UTC second), one plays at a time, and an OUTPUTS module with the four meters | `views/generators-view.ts`, `sources/pod33-generator.ts` | the Tap's `apps/mxl/src/reftones.rs`; `Tone` for its 400 / 100 Hz flow |
| M452S BIT SPITTER (after the ABS-1; the Bit Buddy input): LEVEL, TONE, SAMPLE RATE (EXT), CHANNEL B, VALIDITY; XTM EXTRAS (the fault generator): SOURCE (sweep up, down or linear, tone, pink / white / brown noise, walking 1s, PRBS-15, a looped WAV / MP3) and LINE FAULT, each a ring, CHANNEL STATUS, DATA | `views/bit-set-panel.ts`, `sources/spitter-synth.ts` | `spitter::SpitterSynth`, `WalkingOnes` |
| M452S SET (16 channels at most): 1, 2, 4, 8, 16-channel flows (`wbs-flow-bit-spitter-<n>`), a source / level / tone / channel B / line fault per AES pair, the output pair at the foot of each module (AES 1/2 … AES 15/16; SOURCE and LINE FAULT as rings), TRANSMIT on its own AES67 transmitter, FLOW GOOD / BAD / UGLY | `views/bit-spitter-set-panel.ts`, `sources/spitter8-synth.ts` | `spitter8::SpitterBank` (`SIZES`) |
| M452F BATCH (bit flooding): odd AES67 flows over the multicast blocks (1 to 16 channels, 44.1 to 96 kHz, 125 µs to 4 ms packets, each on SAP); one key, a strip per flow lit while it sends | `views/bit-spitter-batch-panel.ts` | — (the Tap's `wbs_plugin::batch`) |
| M452M arpeggio: an 8-channel song (`wbs-flow-bit-spitter-arp`), a track per channel, each a 4-bar × 4-octave note roll; tones (sine, triangle, saw, square, pluck) or drums (kick, snare, closed / open hat, TUNE and DECAY); GENERATE, PLAY, TEMPO. Modules CH 1 … CH 8 (each with its roll), TRACKS, ARP | `views/arpeggio-panel.ts`, `arpeggio.css` | `arpeggio::Song`, `ArpSynth` |
| POD-33A ASCENDING and POD-33D DESCENDING, beside the PHASE meter: a Shepard tone each way on 8 channels (`wbs-flow-shepard-up`, `-down`): eight voices an octave apart, 40 Hz to 10 kHz, one on each channel; pitch and level go up together (or down together), a voice at its end fades and starts again, so the tone goes on for ever and the eight bars draw a moving diagonal. SPEED 60 … 1 seconds for one octave, LEVEL OFF, -40 … -6 dBFS (the loudest voice) | `views/shepard-panel.ts` | `shepard::Shepard` |
| 8-channel test signals: channel ID (n × 100 Hz) and the 1 kHz diagonal | — | `multichannel::ChannelId`, `Diagonal` |
| Test tones: sine, pink noise, 20 Hz–20 kHz sweep (log, or linear: `sweeplin` / `sweep_lin`, the M412 sweep mode, XTM.WBSps.ca#145) | `sources/test-generator.ts`, `dsp/` | `synthesize_test_signal_buffer` |
| LTC: SMPTE ST 12-1 timecode as PCM, 24 / 25 / 29.97 DF / 30 / 59.94 DF / 60 / 100 fps (biphase mark, a pure function of the time of day; the TAP's TC24 … TC100 generators, UTC / computer / offset) | — | `ltc::Ltc` (`RATES`) |

Every spitter has a meter on top (the host's micro POD-22 bars, a bar per channel). A generator asked for before the
first click starts once the AudioContext runs (`sources/when-running.ts`). `views/quads.ts` lays a module's groups
out 2 × 2. Module faces: brand top left, model number (POD-33, POD-33A, POD-33D, M452S, M452F, M452M) top right, what it does at the foot.

## Browser

```ts
import { configureGenerators, GeneratorsView } from './Generators.WBSps.ca/web';
configureGenerators({ ensureAudioGraph, resumeAudio });   // once, from the host
new GeneratorsView(spittersEl, webRouter, null /* no CBC tools */, meters, refTonesEl, arpeggioEl,
  (host, n) => webRouter.refToneMeter(host, n)).build();
```

The host's audio engine and router fit the `GeneratorEngine` / `GeneratorRouter` shapes in `web/host.ts` (the XTM's
Web Router owns the POD-33 and Bit Buddy state). The views use three XTM helpers (`src/app/api-hover.ts`,
`src/modules/visible-loop.ts`, `src/views/xtm/lib/dot-step.ts`); frame loops and polls run only while on screen.
Rest the pointer on any control for its API call. Theme rules live in the XTM's `css/themes/`.

In the XTM: **ref tones**, **spitters** and **arpeggio**, in the footer's INPUTS drop-up.

## Audio Tap endpoints

| Endpoint | |
|---|---|
| `POST /api/test_tone` | the POD-33 REF playing |
| `GET` / `POST /api/bitbuddy`, `POST /api/bitbuddy/file` | the M452S BIT SPITTER (through the Web Router) |
| `GET /api/bitspitters`, `POST /api/bitspitter/<n>` | the SET's flows |
| `GET` / `POST /api/batch` | the BATCH |
| `GET` / `POST /api/arpeggio` | the arpeggio |
| `GET` / `POST /api/shepard` | the POD-33A and the POD-33D: `{"dir": "up" \| "down", "active", "level_db", "octave_s"}` |
| `GET` / `POST /api/aes67` | the transmitters the SET and arpeggio send on |
| `/api/cbc/…` | the CBC / Radio-Canada pattern studio (`GeneratorsView`'s `cbcHost`; the XTM passes `null`) |

With TEST MODE off (Tap SETTINGS), the Tap refuses a start of a Bit Spitter flow, the arpeggio, the batch or their
transmitters with 409 `{"refused": "TEST MODE off"}`. The key that sent it shows the yellow dot alarm **TEST MODE**
until the Tap's status has `refused: null` again (XTM `src/views/xtm/lib/refused-key.ts`).

## Daemon

```toml
[dependencies]
wbs-generators = { path = "Generators/rust" }
```

No I/O: the Tap owns the rings. The crate has no dependencies. [rust/examples/use_it.rs](rust/examples/use_it.rs) makes a
four-channel Bit Spitter; run it in `rust/` with `cargo run --example use_it`.

To reuse a generator:

1. Make it with its settings and the sample rate: `SpitterBank::new`, `Shepard::new`, `ArpSynth::new`, `Tone::new`.
2. Call `fill` for each block of sound. The signal continues from block to block.
3. Change it while it plays: `set_pair` for one pair of a bank, `set` for the Shepard tone, `set_song` for the arpeggio.

## Files

| File | Job |
|---|---|
| `rust/src/lib.rs` | The crate root: the modules and the re-exports |
| `rust/src/tone.rs` | `Tone` (a sine at a level) and `WalkingOnes` |
| `rust/src/grains.rs` | `synthesize_test_signal_buffer`: the sine, pink noise and sweep buffers of the test tones |
| `rust/examples/use_it.rs` | The example: a four-channel Bit Spitter |
| `rust/src/spitter.rs` | `SpitterSynth`: one M452S pair, sample by sample (the same synth as `web/sources/spitter-synth.ts`) |
| `rust/src/spitter8.rs` | `Spitter8` and `SpitterBank`: the pairs side by side, the SET's flows |
| `rust/src/multichannel.rs` | The 8-channel test signals: channel ID and the diagonal |
| `rust/src/arpeggio.rs` | The song: waves, notes, tracks, scales and a new song |
| `rust/src/arpeggio/drums.rs` | The drum voices: kick, snare, hats, the choke |
| `rust/src/arpeggio/synth.rs` | `ArpSynth`: the song played, one frame at a time |
| `rust/src/ltc.rs` | The LTC generator: SMPTE ST 12-1 timecode as PCM |
| `rust/src/ltc/decode.rs` | The LTC decoder: `Word`, `Decoder`, `rate_of` |
| `web/index.ts` | The entry: the XTM imports only from here |
| `web/host.ts` | The shapes the host fits and its hooks |
| `web/sources/test-generator.ts` | The Test Generator: sine, pink, sweep, with the tone calibration |
| `web/sources/pod33-generator.ts` | The POD-33 start and stop (it re-exports the Bit Spitter and the settings) |
| `web/sources/bitbuddy-generator.ts` | The M452S Bit Spitter start and stop, and its looped file |
| `web/sources/generator-configs.ts` | The POD-33 and Bit Spitter settings and their defaults |
| `web/sources/generator-status.ts` | The status line of the browser generators |
| `web/sources/when-running.ts` | The wait for a running AudioContext |
| `web/sources/spitter-synth.ts` | One M452S pair, sample by sample |
| `web/sources/spitter8-synth.ts` | The 8-channel bank of pairs |
| `web/dsp/sine.ts`, `pink-noise.ts`, `sweep.ts` | The test-tone signals |
| `web/views/generators-view.ts` | The view: all modules in their tabs, the POD-33 and the CBC tools |
| `web/views/pod33-panel.ts` | The REF panel's knobs and layout |
| `web/views/bit-set-panel.ts` | The M452S BIT SPITTER and XTM EXTRAS modules |
| `web/views/spitter-options.ts` | The SOURCE and LINE FAULT rings |
| `web/views/bit-spitter-set-panel.ts` | The M452S SET and its pair modules |
| `web/views/bit-spitter-batch-panel.ts` | The M452F BATCH module |
| `web/views/arpeggio-panel.ts` | The arpeggio modules and their note rolls |
| `web/views/quads.ts` | The quadrants, the dot-matrix key groups and the meter slots |
| `web/*.css` | The styles of the faces |
| `test/module-test.json` | The checks for `tools/module-test.mjs` (see [TEST.md](TEST.md)) |

## Used by

- [XTM.WBSps.ca](https://xtm.wbsps.ca): submodule `Generators.WBSps.ca/`
- [Ward-Beck Audio Tap](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap): submodule `Generators/`

Test procedure and link check: [TEST.md](TEST.md).

Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
