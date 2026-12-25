# Ward-Beck Generators

<!-- made:top -->
| Module | What it does | Live module | Archive document | Core code |
|---|---|---|---|---|
| **POD-33 Reference Tone** | FOUR REFERENCE TONES TO LINE UP LEVELS | [#reftones](https://xtm.wbsps.ca/#reftones) | [POD33](https://github.com/WardBeckSystems/PRODUCTS.PODS/tree/main/POD33) | [wbs-mxl-app](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap/blob/main/apps/mxl/src/reftones.rs) |
| **POD-33A Ascending Shepard Tone** | A TONE THAT GOES UP FOR EVER | [#reftones](https://xtm.wbsps.ca/#reftones) | new; from [POD33](https://github.com/WardBeckSystems/PRODUCTS.PODS/tree/main/POD33) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
| **POD-33D Descending Shepard Tone** | A TONE THAT GOES DOWN FOR EVER | [#reftones](https://xtm.wbsps.ca/#reftones) | new; from [POD33](https://github.com/WardBeckSystems/PRODUCTS.PODS/tree/main/POD33) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
| **M446 McCurdy OT157 Multi-Frequency Oscillator** | A SINE, 20 HZ TO 20 KHZ, -50 TO +18 DBU | [#reftones](https://xtm.wbsps.ca/#reftones) | new module | [web/views/ot157-panel.ts](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/blob/main/web/views/ot157-panel.ts) |
| **M452S Bit Spitter** | AN AES TEST SIGNAL ON ONE PAIR | [#generators](https://xtm.wbsps.ca/#generators) | new; from [M452](https://github.com/WardBeckSystems/MODULES.MONITORING.M452-Oscillator-Module) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
| **M452S Bit Spitter Extras** | THE SOURCE AND THE FAULTS OF THE BIT SPITTER | [#generators](https://xtm.wbsps.ca/#generators) | new; from [M452](https://github.com/WardBeckSystems/MODULES.MONITORING.M452-Oscillator-Module) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
| **M452S Bit Spitter Set** | ONE FLOW OF 1 TO 16 CHANNELS | [#generators](https://xtm.wbsps.ca/#generators) | new; from [M452](https://github.com/WardBeckSystems/MODULES.MONITORING.M452-Oscillator-Module) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
| **M452S Bit Spitter Pair** | ONE AES PAIR OF THE SET | [#generators](https://xtm.wbsps.ca/#generators) | new; from [M452](https://github.com/WardBeckSystems/MODULES.MONITORING.M452-Oscillator-Module) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
| **M452F Bit Flooding Batch** | MANY ODD AES67 FLOWS AT ONE TIME | [#generators](https://xtm.wbsps.ca/#generators) | new; from [M452](https://github.com/WardBeckSystems/MODULES.MONITORING.M452-Oscillator-Module) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
| **M452M Arpeggio Channel** | ONE TRACK OF THE SONG, WITH ITS NOTES | [#arpeggio](https://xtm.wbsps.ca/#arpeggio) | new; from [M452](https://github.com/WardBeckSystems/MODULES.MONITORING.M452-Oscillator-Module) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
| **M452M Arpeggio Tracks** | THE LEVELS OF THE EIGHT CHANNELS | [#arpeggio](https://xtm.wbsps.ca/#arpeggio) | new; from [M452](https://github.com/WardBeckSystems/MODULES.MONITORING.M452-Oscillator-Module) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
| **M452M Arpeggio Control** | PLAYS AND WRITES THE SONG | [#arpeggio](https://xtm.wbsps.ca/#arpeggio) | new; from [M452](https://github.com/WardBeckSystems/MODULES.MONITORING.M452-Oscillator-Module) | [wbs-generators](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src) |
<!-- /made:top -->

Every Ward-Beck test-signal generator in one place, shared by the XTM and the
Ward-Beck Audio Tap daemon. Use them to line up levels, to check a path, and to see what a receiver does with a bad
signal.

| Model | Module | Where it is in the XTM |
|---|---|---|
| **POD-33** | REFERENCE TONE, four of them | TONES → REF TONES |
| **POD-33A**, **POD-33D** | ASCENDING, DESCENDING: the two Shepard tones | TONES → REF TONES |
| **M446** | McCurdy OT157 multi-frequency oscillator (a homage) | TONES → REF TONES |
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
| M446 McCurdy OT157: one sine, 20 Hz to 20 kHz (RANGE × FREQUENCY), OUTPUT LEVEL −50 … +18 dBu (0 dBu = −18 dBFS), TRIM ±1 dB. It plays on this computer. With a Tap it also plays in the flow `wbs-flow-ot157` | `views/ot157-panel.ts`, `ot157.css` | the Tap's `apps/mxl/src/ot157.rs` |
| NRC (National Research Council Canada) time signal: pips at seconds 40 … 49, silence, then a long tone on the minute or hour | — (the LTC module uses it) | `nrc` |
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
out 2 × 2. Module faces: brand top left, model number (POD-33, POD-33A, POD-33D, M446, M452S, M452F, M452M) top right, what it does at the foot.

## Front

<!-- made:front -->
<img src="docs/front.png" alt="The front of the POD-33 Reference Tone" height="420">
<img src="docs/front-pod-33a.png" alt="The front of the POD-33A Ascending Shepard Tone" height="420">
<img src="docs/front-pod-33d.png" alt="The front of the POD-33D Descending Shepard Tone" height="420">
<img src="docs/front-m452s-bit-spitter.png" alt="The front of the M452S Bit Spitter" height="420">
<img src="docs/front-m452s-xtm-extras.png" alt="The front of the M452S Bit Spitter Extras" height="420">
<img src="docs/front-m452s-set.png" alt="The front of the M452S Bit Spitter Set" height="420">
<img src="docs/front-m452s-aes-1-2.png" alt="The front of the M452S Bit Spitter Pair" height="420">
<img src="docs/front-m452f.png" alt="The front of the M452F Bit Flooding Batch" height="420">
<img src="docs/front-m452m-ch.png" alt="The front of the M452M Arpeggio Channel" height="420">
<img src="docs/front-m452m-tracks.png" alt="The front of the M452M Arpeggio Tracks" height="420">
<img src="docs/front-m452m-arp.png" alt="The front of the M452M Arpeggio Control" height="420">
<!-- /made:front -->

## In its bucket

<!-- made:bucket -->
<img src="docs/bucket.png" alt="The whole bucket: REFTONES in the XTM" width="100%">
<!-- /made:bucket -->

## Its board

<!-- made:board -->
Hold the model number POD-33 for 0.6 s: the board opens.

<img src="docs/pcb.png" alt="The board: IN, GUIDE, CIRCUIT, SETTINGS, OUT" width="100%">
<!-- /made:board -->

## How to use

<!-- made:use -->
Open the XTM at [#reftones](https://xtm.wbsps.ca/#reftones), [#generators](https://xtm.wbsps.ca/#generators) and [#arpeggio](https://xtm.wbsps.ca/#arpeggio). The [Ward-Beck Audio Tap](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap) must run on the same computer.

**POD-33 Reference Tone**

1. TURN L at FREQUENCY Hz to 1k.
2. TURN R to L: right copies left.
3. TURN LEVEL to -20. The tone plays.
4. TURN CHANNEL to ST for both sides.
5. WATCH the meter show the tone.

**POD-33A Ascending Shepard Tone**

1. TURN LEVEL to -20. The tone plays.
2. TURN SEC / OCTAVE to set the speed.
3. WATCH the bars move up, without end.

**POD-33D Descending Shepard Tone**

1. TURN LEVEL to -20. The tone plays.
2. TURN SEC / OCTAVE to set the speed.
3. WATCH the bars move down, without end.

**M446 McCurdy OT157 Multi-Frequency Oscillator**

1. SET RANGE to x100, FREQUENCY to 10.
2. TURN OUTPUT LEVEL to 0 dBu.
3. PUSH the toggle up to ON.
4. LISTEN to the tone on this computer.
5. WATCH the meter show the level.

**M452S Bit Spitter**

1. PUSH the M452S key until it lights.
2. SET LEVEL dBFS with BACK and NEXT.
3. SET CHANNEL B to NORMAL.
4. WATCH the two bars show the signal.

**M452S Bit Spitter Extras**

1. PUSH the M452S key on the Bit Spitter.
2. PICK the signal at SOURCE.
3. PICK a fault at LINE FAULT, or CLEAN.
4. SET CHANNEL STATUS to PRO.
5. WATCH the bars of the Bit Spitter follow.

**M452S Bit Spitter Set**

1. SET CHANNELS to the width you need.
2. PUSH ACTIVE until it lights. The flow plays.
3. PUSH TX to send it on the network.
4. SET NETWORK to GOOD.
5. WATCH the bars, one for each channel.

**M452S Bit Spitter Pair**

1. PUSH ACTIVE at SET until the key lights.
2. PICK the module with your pair, AES 1/2.
3. PICK the signal at SOURCE.
4. SET LEVEL dBFS with BACK and NEXT.
5. SET LINE FAULT to CLEAN.
6. WATCH the two bars show the signal.

**M452F Bit Flooding Batch**

1. PUSH BATCH. All the flows start.
2. WATCH the BATCH key light.
3. WATCH each strip light while it sends.

**M452M Arpeggio Channel**

1. PUSH the bottom screw to open the voice.
2. PICK a voice at TONE or DRUM.
3. SET LEVEL dBFS.
4. PUSH the screw again to close it.
5. PUSH the roll to add a note.
6. WATCH the notes fall while it plays.

**M452M Arpeggio Tracks**

1. PUSH NEW on the ARP module.
2. PUSH PLAY beside it.
3. WATCH the eight bars move with the song.

**M452M Arpeggio Control**

1. PUSH NEW to write a song.
2. PUSH PLAY. The song plays.
3. SET TEMPO with − and +.
4. PICK the NOTE length for the rolls.
5. PUSH TX to send it on the network.
6. WATCH the notes fall in each roll.
<!-- /made:use -->

## Controls

<!-- made:controls -->
**POD-33 Reference Tone**

| Control | Kind | Range |
|---|---|---|
| Click: write on it, colour it or draw on it | key | – |
| FREQUENCY L | knob | 0 … 6 |
| FREQUENCY R | knob | 0 … 6 |
| LEVEL (dBFS) | knob | 0 … 7 |
| CHANNEL | knob | 0 … 3 |
| BEEP | knob | 0 … 7 |
| BEEP L ONLY | key | – |

**POD-33A Ascending Shepard Tone**

| Control | Kind | Range |
|---|---|---|
| SPEED (seconds for one octave) | knob | 0 … 7 |
| LEVEL of the loudest voice (dBFS), OFF stops the tone | knob | 0 … 7 |

**POD-33D Descending Shepard Tone**

| Control | Kind | Range |
|---|---|---|
| SPEED (seconds for one octave) | knob | 0 … 7 |
| LEVEL of the loudest voice (dBFS), OFF stops the tone | knob | 0 … 7 |

**M452S Bit Spitter**

| Control | Kind |
|---|---|
| Bit Spitter on / off | key |
| LEVEL dBFS: the list | key |
| BACK: -12 dBFS | key |
| NEXT: Off | key |
| SAMPLE RATE: the list | key |
| BACK: EXT | key |
| NEXT: 44.1 kHz | key |
| TONE: the list | key |
| BACK: 400 Hz | key |
| NEXT: 400 Hz | key |
| VALIDITY: the list | key |
| BACK: Invalid | key |
| NEXT: Invalid | key |
| CHANNEL B: the list | key |
| BACK: Muted | key |
| NEXT: Cycle | key |

**M452S Bit Spitter Extras**

| Control | Kind |
|---|---|
| SOURCE: the list | key |
| BACK: WAV / MP3… | key |
| NEXT: Sweep down | key |
| LINE FAULT: the list | key |
| BACK: No clock | key |
| NEXT: Noise | key |
| CHANNEL STATUS: the list | key |
| BACK: Consumer | key |
| NEXT: Consumer | key |
| DATA: the list | key |
| BACK: Non-audio | key |
| NEXT: Non-audio | key |

**M452S Bit Spitter Set**

| Control | Kind |
|---|---|
| Bit Spitter flows: the list | key |
| BACK: 4 ch | key |
| NEXT: 16 ch | key |
| Flow quality: the list | key |
| BACK: Ugly | key |
| NEXT: Bad | key |
| ACTIVATE | key |
| TRANSMIT | key |

**M452S Bit Spitter Pair**

| Control | Kind |
|---|---|
| AES 1/2 SOURCE: the list | key |
| BACK: Min/Max | key |
| NEXT: Sweep down | key |
| AES 1/2 LINE FAULT: the list | key |
| BACK: No clock | key |
| NEXT: Noise | key |
| AES 1/2 LEVEL dBFS: the list | key |
| BACK: -12 dBFS | key |
| NEXT: Off | key |
| AES 1/2 TONE: the list | key |
| BACK: 400 Hz | key |
| NEXT: 400 Hz | key |
| AES 1/2 CHANNEL B: the list | key |
| BACK: Muted | key |
| NEXT: Cycle | key |

**M452F Bit Flooding Batch**

| Control | Kind |
|---|---|
| Needs the TAP | key |

**M452M Arpeggio Channel**

| Control | Kind |
|---|---|
| CH 1 voice: tone or drum, level, tune, decay | key |

**M452M Arpeggio Control**

| Control | Kind |
|---|---|
| The song plays | key |
| AES67 .22 · 8 ch L24 48k on the network | key |
| Slower | key |
| Faster | key |
| 1/16 | key |
| 1/8 | key |
| 1/4 | key |
| 1/2 | key |
| 1 bar | key |
| Write a new 8-channel song | key |
| Every track empty | key |
<!-- /made:controls -->

## Ins and outs

<!-- made:io -->
| Module |  | Flow | Channels | Rate |
|---|---|---|---|---|
| POD-33 | out | `wbs-flow-ref-tone-<n>`, `wbs-flow-ref-tone-low` | 6 | 48000 Hz |
| POD-33A | out | `wbs-flow-shepard-up` | 8 | 48000 Hz |
| POD-33D | out | `wbs-flow-shepard-down` | 8 | 48000 Hz |
| M452S | out | `wbs-flow-bit-spitter` | 6 | 48000 Hz |
| M452S | out | `wbs-flow-bit-spitter-<n>` | 8 | 48000 Hz |
| M452F | out | `wbs-flow-batch-<n>-<n>`, `wbs-flow-batch-<n>` | 1, 2, 3, 4, 5, 6, 8, 16 | 48000, 44100, 96000, 88200 Hz |
| M452M | out | `wbs-flow-bit-spitter-arp` | 8 | 48000 Hz |
<!-- /made:io -->

## API

<!-- made:api -->
The Tap answers on `http://localhost:8467`. The answers below are from a Tap with no settings, cut where "…" stands. Send a body with `curl -s localhost:8467/<route> -d '<body>'`. The plugin `mxl` of the Tap answers here; its code is not in this repo.

<details>
<summary>The routes of <code>mxl</code> (9)</summary>

**`GET /api/mxl`**

```json
{
  "domain_id": "domain-wbs-dmf-01",
  "shm_base_dir": "/dev/shm/mxl",
  "active_source": "wbs_input_bus.monitor",
  "flows": [
    {
      "flow_id": "wbs-flow-master-stereo",
      "label": "Ward-Beck Master Bus (Float32 5.1)",
      "media_type": "audio/float32",
      "sample_rate": 48000,
      "channel_count": 6,
      "…": "9 more keys"
    },
    "… 9 more"
  ],
  "domains": {
    "Ward-Beck Test Signals": {
      "id": "25030192-0000-0202-0000-000000000000",
      "label": "Ward-Beck Test Signals",
      "path": "/dev/shm/mxl/domain-wbs-test-signals",
      "flows": ["… 9 items"],
      "description": "Ward-Beck Systems Broadcast Calibration & Precision Test Sig …"
    },
    "domain-wbs-dmf-01": {
      "id": "domain-wbs-dmf-01",
      "label": "domain-wbs-dmf-01",
      "path": "/dev/shm/mxl/domain-wbs-dmf-01",
      "flows": ["… 339 items"]
    }
  },
  "tai_epoch_ns": 1797520890096697300,
  "ntp_sec": 1797520000,
  "second_of_10": 3.0967,
  "buffer_duration_sec": 10
}
```

**`GET /api/mxl/rings`**

```json
{
  "tai_ns": 1797520890113517000,
  "ntp_sec": 1797520000,
  "flows": [
    {
      "flow_id": "wbs-flow-master-stereo",
      "label": "Ward-Beck Master Bus (Float32 5.1)",
      "kind": "program",
      "sample_rate": 48000,
      "channel_count": 6,
      "…": "7 more keys"
    },
    "… 338 more"
  ],
  "test_point": { "active": false, "point": null },
  "receivers": {
    "network": {
      "active": false,
      "flow_id": "wbs-network-rx",
      "fold_flow_id": "wbs-network-ams81",
      "ams81": "1/2",
      "point": null
    },
    "moip": {
      "active": false,
      "flow_id": "wbs-moip-rx",
      "fold_flow_id": "wbs-moip-ams81",
      "ams81": "1/2",
      "point": null
    },
    "rx1": {
      "active": false,
      "flow_id": "wbs-rx1",
      "fold_flow_id": "wbs-rx1-ams81",
      "ams81": "1/2",
      "point": null
    },
    "rx2": {
      "active": false,
      "flow_id": "wbs-rx2",
      "fold_flow_id": "wbs-rx2-ams81",
      "ams81": "1/2",
      "point": null
    },
    "rx3": {
      "active": false,
      "flow_id": "wbs-rx3",
      "fold_flow_id": "wbs-rx3-ams81",
      "ams81": "1/2",
      "point": null
    },
    "rx4": {
      "active": false,
      "flow_id": "wbs-rx4",
      "fold_flow_id": "wbs-rx4-ams81",
      "ams81": "1/2",
      "point": null
    },
    "rx5": {
      "active": false,
      "flow_id": "wbs-rx5",
      "fold_flow_id": "wbs-rx5-ams81",
      "ams81": "1/2",
      "point": null
    },
    "rx6": {
      "active": false,
      "flow_id": "wbs-rx6",
      "fold_flow_id": "wbs-rx6-ams81",
      "ams81": "1/2",
      "point": null
    },
    "…": "10 more keys"
  }
}
```

**`GET /api/graph`**

```json
{
  "nodes": [
    {
      "id": "wbs-flow-master-stereo",
      "label": "Ward-Beck Master Bus (Float32 5.1)",
      "kind": "program",
      "channel_count": 6,
      "peak_db": -120,
      "…": "4 more keys"
    },
    "… 377 more"
  ],
  "edges": [
    { "from": "origin:PipeWire source wbs_input_bus.monitor", "to": "wbs-flow-master-stereo" },
    "… 226 more"
  ],
  "flows": 339,
  "origins": 39,
  "faults": []
}
```

**`GET /api/bitspitters`**

```json
{
  "sizes": [1, 2, "… 3 more"],
  "spitters": [
    {
      "active": false,
      "running": false,
      "refused": null,
      "flow_id": "wbs-flow-bit-spitter-1",
      "label": "ABS-1 Bit Spitter (1 ch)",
      "…": "4 more keys"
    },
    "… 4 more"
  ],
  "variants": [
    {
      "active": false,
      "running": false,
      "refused": null,
      "flow_id": "wbs-flow-bit-spitter-8-44k1",
      "label": "ABS-1 Bit Spitter (8 ch, 44.1 kHz)",
      "…": "4 more keys"
    },
    "… 2 more"
  ]
}
```

**`GET /api/arpeggio`**

```json
{
  "bpm": 108,
  "base_midi": 36,
  "seed": 1,
  "tracks": [{ "name": "Bass", "wave": "saw", "level_db": -6, "notes": ["… 12 items"] }, "… 7 more"],
  "active": false,
  "refused": null,
  "running": false,
  "flow_id": "wbs-flow-bit-spitter-arp",
  "label": "ABS-1 Bit Spitter Arpeggio (8 ch)",
  "channel_count": 8,
  "sample_rate": 48000,
  "step": 0,
  "bars": 4,
  "steps": 64,
  "…": "3 more keys"
}
```

**`POST /api/arpeggio`**. The answer is the new state, as `GET` gives it.

```jsonc
{"bpm":120}
```

**`GET /api/shepard`**

```json
{
  "channels": 8,
  "refused": null,
  "up": {
    "active": true,
    "level_db": -12,
    "octave_s": 5,
    "running": true,
    "flow_id": "wbs-flow-shepard-up",
    "label": "WBS Shepard Tone Ascending (8 ch)"
  },
  "down": {
    "active": true,
    "level_db": -12,
    "octave_s": 5,
    "running": true,
    "flow_id": "wbs-flow-shepard-down",
    "label": "WBS Shepard Tone Descending (8 ch)"
  }
}
```

**`POST /api/shepard`**. The answer is the new state, as `GET` gives it.

```jsonc
{"dir":"up","level_db":-20}
```

**`GET /api/mxl/waveform`**

```json
{
  "flow_id": "wbs-flow-master-stereo",
  "sample_rate": 48000,
  "channel_count": 6,
  "buffer_length": 480000,
  "duration_sec": 10,
  "write_head": 0,
  "write_seq": 0,
  "tai_timestamp_ns": 1797520910476057300,
  "ntp_sec": 1797520000,
  "second_of_10": 3.4761,
  "head_sec": 0,
  "bins": 720,
  "ch0_min": [0, 0, "… 718 more"],
  "ch0_max": [0, 0, "… 718 more"],
  "…": "2 more keys"
}
```

**`POST /api/mxl/low_tone`**

```jsonc
{"hz":100}
   → { "hz": 100 }
```

**`POST /api/bitspitter8`**

```jsonc
{"active":false}
   → {
     "active": false,
     "running": false,
     "refused": null,
     "flow_id": "wbs-flow-bit-spitter-8",
     "label": "ABS-1 Bit Spitter (8 ch)",
     "key": "8",
     "channel_count": 8,
     "sample_rate": 48000,
     "…": "1 more key"
   }
```

</details>
<!-- /made:api -->

## Hooks and handles

<!-- made:hooks -->
### DSP and engine

Crate [`wbs-generators`](https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca/tree/main/rust/src)

<details>
<summary>145 public items</summary>

| Public item | What it does |
|---|---|
| `const SWEEP_SECONDS: f64 = 10.0` (`spitter`) | The length of one 20 hertz → 20 kilohertz sweep (seconds). |
| `struct SpitterFile` (`spitter`) | A looped file: interleaved stereo f32 at `rate`. |
| `struct SpitterParams` (`spitter`) | The settings of one Bit Spitter pair, as the panel sets them. |
| `struct LinSweep` (`spitter`) | The linear sweep's START, STOP (hertz) and TIME (seconds). |
| `fn frequency_at(&self, seconds: f64) -> f64` (`spitter`, `LinSweep`) | Gives the frequency at `seconds` (the sweep repeats each TIME). |
| `struct SpitterSynth` (`spitter`) | The synthesizer of one Bit Spitter pair: the source, channel B and the line fault, one stereo frame at a time. |
| `fn new(settings: SpitterParams, sample_rate: f64) -> Self` (`spitter`, `SpitterSynth`) | Makes a synthesizer with the settings `settings` at `sample_rate`. |
| `fn next(&mut self) -> (f64, f64)` (`spitter`, `SpitterSynth`) | Gives the next stereo frame: the source, then channel B (off, invert, cycle), the mute, and the line fault. |
| `const PAIRS: usize = 4` (`spitter8`) | The AES pairs on the 8-channel spitter. |
| `const CHANNELS: usize = 2 * PAIRS` (`spitter8`) | The channels out (two for each pair). |
| `struct Pair8` (`spitter8`) | The front-panel settings of one pair, as the panel and the Tap's API (application programming interface) send them. |
| `fn params(&self) -> SpitterParams` (`spitter8`, `Pair8`) | Gives the `SpitterParams` that this pair plays. |
| `const SIZES: [usize; 5] = [1, 2, 4, 8, 16]` (`spitter8`) | The flow sizes that the Bit Spitter transmits: 1, 2, 4, 8 and 16 channels. |
| `fn pairs_for(channels: usize) -> usize` (`spitter8`) | Gives the AES pairs that a `channels`-channel spitter needs (a 1-channel flow is one pair, channel A only). |
| `struct SpitterBank` (`spitter8`) | A Bit Spitter of any width: `pairs_for(channels)` M452S pairs side by side, one for each AES pair. |
| `fn new(pairs: &[Pair8], channels: usize, sample_rate: f64) -> Self` (`spitter8`, `SpitterBank`) | Makes a bank of `channels` channels. |
| `fn channels(&self) -> usize` (`spitter8`, `SpitterBank`) | Gives the number of channels. |
| `fn pair_count(&self) -> usize` (`spitter8`, `SpitterBank`) | Gives the number of pairs. |
| `fn set_pair(&mut self, pair_index: usize, pair: &Pair8)` (`spitter8`, `SpitterBank`) | Sets new settings for pair `pair_index`. |
| `fn next_into(&mut self, out: &mut [f64])` (`spitter8`, `SpitterBank`) | Writes one frame into `out` (`channels` long): [AES1 A, AES1 B, AES2 A, AES2 B, …]. |
| `fn fill(&mut self, out: &mut Vec<Vec<f64>>, frame_count: usize)` (`spitter8`, `SpitterBank`) | Writes `frame_count` frames, planar: one vector for each channel (`out` is resized to the bank's channels). |
| `struct Spitter8` (`spitter8`) | The 8-channel spitter (four pairs): a `SpitterBank` of 8. |
| `fn new(pairs: &[Pair8; PAIRS], sample_rate: f64) -> Self` (`spitter8`, `Spitter8`) | Makes the spitter with four pairs. |
| `fn set_pair(&mut self, pair_index: usize, pair: &Pair8)` (`spitter8`, `Spitter8`) | Sets new settings for pair `pair_index` (0..4). |
| `fn next(&mut self) -> [f64; CHANNELS]` (`spitter8`, `Spitter8`) | Gives one 8-channel frame: [AES1 A, AES1 B, AES2 A, AES2 B, …]. |
| `fn fill(&mut self, out: &mut [Vec<f64>; CHANNELS], frame_count: usize)` (`spitter8`, `Spitter8`) | Writes `frame_count` frames, planar: one vector for each channel. |
| `struct ArpSynth` | Plays a song on a loop, one track for each channel. |
| `fn new(song: Song, rate: f64) -> ArpSynth` (`ArpSynth`) | Makes a player for `song` at `rate`. |
| `fn step(&self) -> usize` (`ArpSynth`) | Gives the step that plays now. |
| `fn set_song(&mut self, song: Song)` (`ArpSynth`) | Takes a new song. |
| `fn fill(&mut self, out: &mut Vec<Vec<f64>>, frame_count: usize)` (`ArpSynth`) | Writes `frame_count` frames into `out` (planar, TRACKS channels). |
| `const BARS: usize = 4` (`arpeggio`) | The bars in a song. |
| `const STEPS_PER_BAR: usize = 16` (`arpeggio`) | The sixteenth steps in each bar. |
| `const STEPS: usize = BARS * STEPS_PER_BAR` (`arpeggio`) | The steps in a song (64). |
| `const OCTAVES: usize = 4` (`arpeggio`) | The octaves of the roll. |
| `const PITCHES: usize = OCTAVES * 12` (`arpeggio`) | The semitones in the roll (pitch 0 = `base_midi`). |
| `const TRACKS: usize = 8` (`arpeggio`) | The tracks: one for each channel. |
| `enum Wave` (`arpeggio`) | The voice of a track: a tone wave or a drum. |
| `const ALL: [Wave; 9] = [Wave::Sine, Wave::Triangle, Wave::Saw, Wave::Square …` (`arpeggio`, `Wave`) | Each voice. |
| `const TONES: [Wave; 5] = [Wave::Sine, Wave::Triangle, Wave::Saw, Wave::Square …` (`arpeggio`, `Wave`) | The tone voices. |
| `const DRUMS: [Wave; 4] = [Wave::Kick, Wave::Snare, Wave::HatClosed, Wave::Ha …` (`arpeggio`, `Wave`) | The drum voices. |
| `fn is_drum(self) -> bool` (`arpeggio`, `Wave`) | Is true for a drum voice. |
| `fn label(self) -> &'static str` (`arpeggio`, `Wave`) | Gives the name for people ("Closed hat"). |
| `fn drum_defaults(self) -> (f64, f64)` (`arpeggio`, `Wave`) | Gives the default (tune in hertz, decay in milliseconds) of a drum; a tone has neither (0, 0). |
| `fn tune_range(self) -> (f64, f64)` (`arpeggio`, `Wave`) | Gives the TUNE range of a drum, in hertz (kick: its pitch, snare: its body, hats: the high-pass). |
| `fn name(self) -> &'static str` (`arpeggio`, `Wave`) | Gives the API name ("hat_closed"). |
| `fn parse(text: &str) -> Option<Wave>` (`arpeggio`, `Wave`) | Gives the voice of an API name (any case). |
| `struct Note` (`arpeggio`) | One note on the roll (the field names `len` and `vel` are kept: the Tap's arpeggio flow reads them). |
| `fn new(step: usize, length: usize, pitch: usize, velocity: f64) -> Note` (`arpeggio`, `Note`) | Makes a note, with each value put in its range. |
| `struct Track` (`arpeggio`) | One track (one channel): its name, voice, level, drum settings and notes. |
| `fn new(name: &str, wave: Wave, level_decibels: f64) -> Track` (`arpeggio`, `Track`) | Makes an empty track with the drum defaults of its wave. |
| `fn set_wave(&mut self, wave: Wave)` (`arpeggio`, `Track`) | Sets a new wave. |
| `fn set_drum(&mut self, tune_hertz: Option<f64>, decay_milliseconds: Option<f64>)` (`arpeggio`, `Track`) | Sets the tune and decay of a drum, in their ranges (a tone keeps 0, 0). |
| `fn toggle(&mut self, step: usize, pitch: usize, length: usize)` (`arpeggio`, `Track`) | Adds a note at that step and pitch, or removes the note that covers them. |
| `struct Song` (`arpeggio`) | The song: the tempo, the bottom note of the roll, the eight tracks, and the seed. |
| `fn empty() -> Song` (`arpeggio`, `Song`) | Gives an empty song (8 named tracks, no notes): four tones, then a kit of four drums. |
| `fn generate(seed: u64) -> Song` (`arpeggio`, `Song`) | Generates an 8-channel song from `seed`: a key, major or minor, a 4-chord progression, and one part for each channel. |
| `fn samples_per_step(&self, rate: f64) -> f64` (`arpeggio`, `Song`) | Gives the samples in each sixteenth step at `rate`. |
| `fn frequency(&self, pitch: usize) -> f64` (`arpeggio`, `Song`) | Gives the frequency (hertz) of a pitch on the roll. |
| `const CHANNELS: usize = 8` (`multichannel`) | The channels of each signal. |
| `const ID_LEVEL_DBFS: f64 = -18.0` (`multichannel`) | The level of the channel ID tones (0 VU (Volume Unit) on the EBU (European Broadcasting Union) scale). |
| `const ID_STEP_HERTZ: f64 = 100.0` (`multichannel`) | The channel ID spacing: channel n is n × this. |
| `const DIAGONAL_FREQUENCY_HERTZ: f64 = 1000.0` (`multichannel`) | The diagonal's tone. |
| `const DIAGONAL_LOW_DBFS: f64 = -38.0` (`multichannel`) | The lowest step of the diagonal. |
| `const DIAGONAL_HIGH_DBFS: f64 = -3.0` (`multichannel`) | The highest step of the diagonal. |
| `const DIAGONAL_HOLD_SECONDS: f64 = 2.0` (`multichannel`) | The seconds that each half (rising, falling) holds. |
| `const DIAGONAL_FADE_SECONDS: f64 = 0.010` (`multichannel`) | The crossfade at each change, in seconds. |
| `struct ChannelId` (`multichannel`) | The channel ID signal: channel n at n × 100 hertz, −18 dBFS. |
| `fn new(sample_rate: u32) -> Self` (`multichannel`, `ChannelId`) | Makes the signal at `sample_rate`. |
| `fn frequency(channel: usize) -> f64` (`multichannel`, `ChannelId`) | Gives the frequency of channel `channel` (0-based). |
| `fn set_position(&mut self, index: u64)` (`multichannel`, `ChannelId`) | Sets the absolute sample index of the next sample. |
| `fn fill(&mut self, out: &mut [Vec<f64>])` (`multichannel`, `ChannelId`) | Fills `out[channel]` for each channel given (usually `CHANNELS`). |
| `struct Diagonal` (`multichannel`) | The diagonal: a level staircase that changes direction each `DIAGONAL_HOLD_SECONDS`. |
| `fn new(sample_rate: u32) -> Self` (`multichannel`, `Diagonal`) | Makes the signal at `sample_rate`. |
| `fn rising_level_dbfs(channel: usize) -> f64` (`multichannel`, `Diagonal`) | Gives the phase A level of channel `channel` (0-based): equal decibel steps, low to high. |
| `fn level_dbfs(channel: usize, falling: bool) -> f64` (`multichannel`, `Diagonal`) | Gives the level of channel `channel` in the given phase (false = rising, true = falling). |
| `fn falling_at(&self, index: u64) -> bool` (`multichannel`, `Diagonal`) | Is true while sample `index` is in the falling half (after the crossfade). |
| `fn set_position(&mut self, index: u64)` (`multichannel`, `Diagonal`) | Sets the absolute sample index of the next sample. |
| `fn fill(&mut self, out: &mut [Vec<f64>])` (`multichannel`, `Diagonal`) | Fills `out[channel]` for each channel given (at most `CHANNELS`). |
| `const VOICES: usize = 8` (`shepard`) | The voices, one for each channel. |
| `const LOW_HERTZ: f64 = 40.0` (`shepard`) | The lowest pitch. |
| `const SPAN_DECIBELS: f64 = 35.0` (`shepard`) | The level that a voice gains on its way up. |
| `const TOP_FADE: f64 = 1.0 / VOICES as f64` (`shepard`) | The part of the path, at the high end, in which a voice fades (one octave of eight). |
| `const LOW_FADE: f64 = TOP_FADE / 4.0` (`shepard`) | The part of the path, at the low end, in which a voice fades. |
| `const LEVEL_RANGE: (f64, f64) = (-60.0, 0.0)` (`shepard`) | The range of the level of the loudest voice, dBFS. |
| `const OCTAVE_S_RANGE: (f64, f64) = (0.5, 60.0)` (`shepard`) | The range of the time of one octave, seconds (the name is kept: the Tap's Shepard flows import it). |
| `enum Direction` (`shepard`) | The way that the tone seems to go. |
| `fn pitch_hertz(place: f64) -> f64` (`shepard`) | Gives the pitch at `place` (0 = low end, 1 = high end). |
| `fn gain(place: f64) -> f64` (`shepard`) | Gives the gain at `place`, where 1.0 is the level set. |
| `struct Shepard` (`shepard`) | The generator of one direction. |
| `fn new(rate: u32, direction: Direction, level_dbfs: f64, octave_seconds: f64) -> Self` (`shepard`, `Shepard`) | Makes the generator. |
| `fn set(&mut self, level_dbfs: f64, octave_seconds: f64)` (`shepard`, `Shepard`) | Sets the level of the loudest voice (dBFS) and the time of one octave (seconds). |
| `fn set_position(&mut self, index: u64)` (`shepard`, `Shepard`) | Sets the absolute sample index of the next sample. |
| `fn place(&self, channel: usize) -> f64` (`shepard`, `Shepard`) | Gives the place (0 = low, 1 = high) of voice `channel` now. |
| `fn fill(&mut self, out: &mut [Vec<f64>])` (`shepard`, `Shepard`) | Fills `out[channel]` for each voice (at most `VOICES`). |
| `struct Word` | A word as the reader reads it: the label, its flags, the user bits and the 80 bits. |
| `struct Decoder` | The LTC reader: pulse-code modulation in, one block at a time. |
| `fn new(sample_rate: u32) -> Self` (`Decoder`) | Makes a reader at `sample_rate`. |
| `fn cell(&self) -> f64` (`Decoder`) | Gives the bit cell that it learnt, in samples (the frame rate is sample_rate / (80 · cell)). |
| `fn fps(&self) -> f64` (`Decoder`) | Gives the frames each second, from the cell that it learnt. |
| `fn peak(&self) -> f32` (`Decoder`) | Gives the peak of the level (0 … 1). |
| `fn push(&mut self, input: &[f32]) -> Vec<Word>` (`Decoder`) | Reads a block, and gives the words that it closed. |
| `fn rate_of(highest_frame: u32, drop: bool) -> String` | Gives the frame rate that a run of words shows: the highest frame label seen + 1, drop frame from the flag (30 + DF = 29.97, 60 + DF = 59.94). |
| `struct Rate` (`ltc`) | One LTC rate: the XTM's (Ward-Beck XTM console) model number (TC24 …), the frames each second as a ratio, and drop frame. |
| `fn nominal(&self) -> u64` (`ltc`, `Rate`) | Gives the frames each second of the labels (30 for 29.97). |
| `fn fps(&self) -> f64` (`ltc`, `Rate`) | Gives the real frames each second. |
| `fn name(&self) -> String` (`ltc`, `Rate`) | Gives the name of the rate ("29.97 DF", "25"). |
| `const RATES: [Rate; 7]` (`ltc`) | The seven rates. |
| `const DAY_S: u64 = 86_400` (`ltc`) | The seconds in one day (`DAY_S`: day, seconds; the name is kept, the timecode modules import it). |
| `const LEVEL: f64 = 0.5` (`ltc`) | The output level: half scale, −6 dBFS. |
| `struct Tc` (`ltc`) | A timecode label: hours, minutes, seconds, frames (the field names `h`, `m`, `s`, `f` are kept: the timecode modules build and read them). |
| `fn label(rate: &Rate, frame_number: u64) -> Tc` (`ltc`) | Gives the label of real frame `frame_number` since midnight. |
| `fn group(nominal: u64) -> u32` (`ltc`) | Gives the frames for each label at a rate: 1 up to 30 fps, 2 at 59.94 / 60, 4 at 100. |
| `fn word(rate: &Rate, timecode: Tc) -> [bool; 80]` (`ltc`) | Gives the 80 bits of a word (bit 0 first), with empty user bits. |
| `struct UserBits` (`ltc`) | The data in a word next to the time: the eight user-bit groups (group 1 first, one nibble each) and the binary group flags BGF0 / BGF1 / BGF2 (BGF: binary … |
| `const NONE: UserBits = UserBits` (`ltc`, `UserBits`) | No user bits. |
| `fn st309(year: u32, month: u32, day: u32, zone_minutes: i32) -> UserBits` (`ltc`, `UserBits`) | Gives the SMPTE ST 309 date and time zone (YYMMDD form): groups 1-2 the day, 3-4 the month, 5-6 the year (units first), 7-8 the zone code. |
| `fn hex(&self) -> String` (`ltc`, `UserBits`) | Gives the groups as hexadecimal digits, group 1 first (as `Word::user` reads them; the name `hex` is kept, the LTC module calls it). |
| `fn word_with_user_bits(rate: &Rate, timecode: Tc, user_bits: &UserBits) -> [bool; 80]` (`ltc`) | Gives the 80 bits of a word (bit 0 first) that carries `user_bits`. |
| `struct Ltc` (`ltc`) | The sample source of one generator: the rate, the PCM (pulse-code modulation) rate, and the frame that it built last (it builds a word one time for each frame). |
| `fn new(rate: Rate, sample_rate: u32) -> Self` (`ltc`, `Ltc`) | Makes a generator at `rate` and `sample_rate`. |
| `fn set_user(&mut self, user_bits: UserBits)` (`ltc`, `Ltc`) | Sets the user bits from the next word. |
| `fn fill(&mut self, day_sample: u64, out: &mut [f64])` (`ltc`, `Ltc`) | Fills `out.len()` samples, from sample `day_sample` since midnight (it wraps at midnight). |
| `fn label_at(&self, day_sample: u64) -> Tc` (`ltc`, `Ltc`) | Gives the label at sample `day_sample` since midnight. |
| `const PIP_HERTZ: f64 = 785.0` (`nrc`) | The pitch of the ten pips before the mark, hertz. |
| `const DASH_HERTZ: f64 = 880.0` (`nrc`) | The pitch of the long tone on the mark, hertz: A5 (the A above concert A). |
| `const LEVEL: f64 = 0.25` (`nrc`) | The level of the tone, linear (−12 dBFS). |
| `const PIP_SECONDS: f64 = 0.3` (`nrc`) | The length of each pip, seconds. |
| `const DASH_SECONDS: f64 = 1.0` (`nrc`) | The length of the tone on the mark, seconds. |
| `const RAMP_SECONDS: f64 = 0.003` (`nrc`) | The rise and the fall of each pip and of the tone, seconds. |
| `const FIRST_PIP: u64 = 40` (`nrc`) | The pips: seconds 40 … 49 of the minute before the mark. |
| `const LAST_PIP: u64 = 49` (`nrc`) | – |
| `enum Part` (`nrc`) | Where the signal is at a time of day. |
| `fn part(time_of_day: f64, every_minute: bool) -> Part` (`nrc`) | Gives the part of the signal at `time_of_day` seconds of the (local) day, with marks each hour or, `every_minute`, each minute. |
| `fn envelope(time_of_day: f64, every_minute: bool) -> f64` (`nrc`) | Gives the loudness of the tone at `time_of_day` (0 … 1): 1 in a pip or the tone, the ramps at their edges, else 0. |
| `fn sample(time_of_day: f64, every_minute: bool) -> f64` (`nrc`) | Gives the sample at `time_of_day` seconds of the day. |
| `fn fill(start_time: f64, rate: u32, every_minute: bool, out: &mut [f32])` (`nrc`) | Fills `out` from `start_time` seconds of the day, `rate` samples a second. |
| `fn to_mark(time_of_day: f64, every_minute: bool) -> f64` (`nrc`) | Gives the seconds from `time_of_day` to the next mark (the next top of the hour or minute). |
| `fn synthesize_test_signal_buffer(signal_type: &str, frame_count: usize, sample_rate: u32) -> Vec<u8>` | Makes IEEE 754 Float32 *interleaved* stereo samples of a broadcast test signal (the same bytes that the Python wrote to each Test Signals `channels` file). |
| `struct Tone` | The POD-33 calibrated tone: a continuous sine, one block at a time. |
| `fn new(frequency: f64, level_dbfs: f64, sample_rate: f64) -> Self` (`Tone`) | Makes a tone at `frequency` hertz and `level_dbfs` (for example −18.0 for 0 VU (Volume Unit) on the EBU (European Broadcasting Union) scale). |
| `fn fill(&mut self, out: &mut [f64])` (`Tone`) | Fills `out` with the next samples. |
| `struct WalkingOnes` | The ABP-1 walking 1s: one bit each second, as a 1 kHz bipolar square at the weight of that bit (−6, −12 … −60 dBFS for `bits` = 10). |
| `fn new(sample_rate: usize, bits: usize) -> Self` (`WalkingOnes`) | Makes the generator. |
| `fn fill(&mut self, out: &mut [f64], head: usize, ring_length: usize)` (`WalkingOnes`) | Fills `out`. |

</details>

Crate [`wbs-mxl-app`](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap/blob/main/apps/mxl/src/reftones.rs)

| Public item | What it does |
|---|---|
| `const REFS: usize = 4` (`reftones`) | The number of REFs on the POD-33. |
| `fn flow_id(n: usize) -> String` (`reftones`) | Gives the flow id of REF `n` (0 … 3). |
| `fn label(n: usize) -> String` (`reftones`) | Gives the flow label of REF `n` (0 … 3). |
| `struct Spec` (`reftones`) | The setting of one REF, as /api/test_tone takes it. |
| `fn from_json(v: &Value) -> Spec` (`reftones`, `Spec`) | Reads a setting from JSON. |
| `fn is_on(n: usize) -> bool` (`reftones`) | Gives true when REF `n` is set to play (not off). |
| `fn set(n: usize, spec: Option<Value>)` (`reftones`) | Sets REF `n` on (with its setting) or off (None). |
| `struct Gen` (`reftones`) | The synth of one REF: its phases, and the sample count from the UTC second (beeps and pulses on the clock). |
| `fn new() -> Gen` (`reftones`, `Gen`) | Makes a synth with zero phases and no setting. |
| `fn fill(&mut self, n: usize, l: &mut [f64], r: &mut [f64])` (`reftones`, `Gen`) | Fills L / R with the tone of REF `n` (silence while it is off). |

### Face

<details>
<summary>42 exports</summary>

| Export | File | What it is |
|---|---|---|
| `createPinkNoiseBuffer(audioContext)` | [web/dsp/pink-noise.ts](web/dsp/pink-noise.ts) | Makes a 4-second stereo buffer of Paul Kellet pink noise. |
| `startPinkNoise(audioContext, destination)` | [web/dsp/pink-noise.ts](web/dsp/pink-noise.ts) | Starts looped pink noise into `destination` and gives the node. |
| `startSineTone(audioContext, destination, frequencyHertz)` | [web/dsp/sine.ts](web/dsp/sine.ts) | Starts a sine at `frequencyHertz` into `destination` and gives the oscillator. |
| `startSweep(engine, audioContext, destination, linear)` | [web/dsp/sweep.ts](web/dsp/sweep.ts) | Starts the repeated sweep into `destination` (`linear`: a linear ramp), and keeps its timer on the engine. |
| `const hooks` | [web/host.ts](web/host.ts) | The hooks in use: no bus until the host configures them. |
| `configureGenerators(hookPatch)` | [web/host.ts](web/host.ts) | Sets the host's hooks. |
| `setSpitterFile(file)` | [web/sources/bitbuddy-generator.ts](web/sources/bitbuddy-generator.ts) | Sets the looped file (null: none). |
| `startBitBuddyGenerator(engine, bitBuddySettings)` | [web/sources/bitbuddy-generator.ts](web/sources/bitbuddy-generator.ts) | Starts the ABB-1 Audio Bit Buddy / M452S Bit Spitter with `config`. |
| `stopBitBuddyGenerator(engine, notify)` | [web/sources/bitbuddy-generator.ts](web/sources/bitbuddy-generator.ts) | Stops the Bit Spitter. |
| `const DEFAULT_POD33_CONFIG` | [web/sources/generator-configs.ts](web/sources/generator-configs.ts) | The POD-33 at the start: 1 kHz at −18 dBFS, stereo. |
| `const DEFAULT_BITBUDDY_CONFIG` | [web/sources/generator-configs.ts](web/sources/generator-configs.ts) | The Bit Spitter at the start: sweep at −20 dBFS, 48 kHz, professional, clean. |
| `updateGeneratorEngineStatus(engine)` | [web/sources/generator-status.ts](web/sources/generator-status.ts) | Tells the engine's status listener what plays now: the POD-33, the Bit Spitter, or both. |
| `startPod33Generator(engine, pod33Settings)` | [web/sources/pod33-generator.ts](web/sources/pod33-generator.ts) | Starts the POD-33 tone with `config`. |
| `stopPod33Generator(engine, notify)` | [web/sources/pod33-generator.ts](web/sources/pod33-generator.ts) | Stops the POD-33 tone. |
| `linearSweepHertz(sweep, timeSeconds)` | [web/sources/spitter-synth.ts](web/sources/spitter-synth.ts) | Gives the linear sweep's frequency at `timeSeconds` (it repeats each `TIME`). |
| `const SWEEP_SECONDS` | [web/sources/spitter-synth.ts](web/sources/spitter-synth.ts) | The length of one 20 hertz → 20 kHz sweep (seconds); the Tap's `SWEEP_S`. |
| `class SpitterSynthesizer` | [web/sources/spitter-synth.ts](web/sources/spitter-synth.ts) | The synthesizer of one Bit Spitter pair: one stereo frame at a time. |
| `const SPITTER8_PAIRS` | [web/sources/spitter8-synth.ts](web/sources/spitter8-synth.ts) | The AES pairs on the 8-channel spitter. |
| `const SPITTER8_CHANNELS` | [web/sources/spitter8-synth.ts](web/sources/spitter8-synth.ts) | The channels out (two for each pair). |
| `const DEFAULT_SPITTER8_PAIR` | [web/sources/spitter8-synth.ts](web/sources/spitter8-synth.ts) | A pair at the start: sweep at −20 dBFS, 1 kHz, B the same, clean. |
| `spitter8PairParameters(pair)` | [web/sources/spitter8-synth.ts](web/sources/spitter8-synth.ts) | Gives the SpitterParameters that a pair plays. |
| `class Spitter8Synthesizer` | [web/sources/spitter8-synth.ts](web/sources/spitter8-synth.ts) | The 8-channel bank: four SpitterSynthesizer pairs. |
| `startTestGenerator(engine, type)` | [web/sources/test-generator.ts](web/sources/test-generator.ts) | Starts the Test Generator with `type`. |
| `setToneCalibration(engine, calibrationDecibels)` | [web/sources/test-generator.ts](web/sources/test-generator.ts) | Sets the calibration level of the test tone (−24, −20, −18, −14, −12, −6, 0 dBFS), with a 50 millisecond ramp. |
| `whenRunning(engine, key, start)` | [web/sources/when-running.ts](web/sources/when-running.ts) | Keeps a start for later when the AudioContext is not running. |
| `class ArpeggioPanel` | [web/views/arpeggio-panel.ts](web/views/arpeggio-panel.ts) | The arpeggio modules: HTML (HyperText Markup Language), clicks, polls, paint, rolls and API (Application Programming Interface) card. |
| `class BitSetPanel` | [web/views/bit-set-panel.ts](web/views/bit-set-panel.ts) | The BIT SPITTER and XTM EXTRAS modules: their HTML (HyperText Markup Language), clicks, paint and API card. |
| `class BitSpitterBatchPanel` | [web/views/bit-spitter-batch-panel.ts](web/views/bit-spitter-batch-panel.ts) | The M452F BATCH module: HTML (HyperText Markup Language), click, poll, paint and API (Application Programming Interface) card. |
| `const SPITTER_SIZES` | [web/views/bit-spitter-set-panel.ts](web/views/bit-spitter-set-panel.ts) | The flow sizes of the SET (channels). |
| `class BitSpitterSetPanel` | [web/views/bit-spitter-set-panel.ts](web/views/bit-spitter-set-panel.ts) | The M452S SET and its pair modules: HTML, clicks, polls, paint and API card. |
| `class GeneratorsView` | [web/views/generators-view.ts](web/views/generators-view.ts) | The generators' view: the POD-33, the CBC tools, the Bit Spitters and the arpeggio, with their events and paint. |
| `mountOt157(bay)` | [web/views/ot157-panel.ts](web/views/ot157-panel.ts) | Puts the M446 at the end of the reference tones bay and starts it. |
| `const POD_KNOBS` | [web/views/pod33-panel.ts](web/views/pod33-panel.ts) | The reference tone panel's knobs. |
| `const POD_PANEL` | [web/views/pod33-panel.ts](web/views/pod33-panel.ts) | The reference tone panel's layout (the M464's style). |
| `const podTapes` | [web/views/pod33-panel.ts](web/views/pod33-panel.ts) | The masking tapes on the reference tone meters (`REF 1` … 4 until the user writes on them). |
| `const podSettings` | [web/views/pod33-panel.ts](web/views/pod33-panel.ts) | Gives a reference tone's panel settings: the knobs' positions and the L ONLY key. |
| `quads(quarters)` | [web/views/quads.ts](web/views/quads.ts) | Gives the HTML (HyperText Markup Language) of four quadrants: top left, top right, bottom left, bottom right. |
| `strip(title, lines, aria, role)` | [web/views/quads.ts](web/views/quads.ts) | Gives the HTML of a group of choices: one red dot-matrix screen for each line, with its latching key next to it as the selector. |
| `const spitterMeter` | [web/views/quads.ts](web/views/quads.ts) | Gives the meter slots on top of a spitter module: one bar for each channel in `chans` of `flow`. |
| `class ShepardPanel` | [web/views/shepard-panel.ts](web/views/shepard-panel.ts) | The two modules: their HTML (HyperText Markup Language), their knobs and their paint. |
| `const SOURCES` | [web/views/spitter-options.ts](web/views/spitter-options.ts) | The SOURCE ring (dot-step.ts): two rows on the screen, what it is and what kind. |
| `const FAULTS` | [web/views/spitter-options.ts](web/views/spitter-options.ts) | The LINE FAULT ring: two rows on the screen, what it is and what it does. |

</details>

`data-*` handles (the code looks for them): `data-abb-pat`, `data-arp`, `data-arp-len`, `data-arp-level`, `data-arp-roll`, `data-arp-trk`, `data-arp-wave`, `data-batch-flow`, `data-batch-power`, `data-bs-flow`, `data-bsset-act`, `data-bsset-row`, `data-cbc-lvl`, `data-cbc-svc`, `data-chin`, `data-chins`, `data-ir-key`, `data-ir-mod`, `data-key`, `data-mc-needle`, `data-mc-toggle`, `data-pod-ref`, `data-pod-row`, `data-pod-scope`, `data-pod-vu`, `data-shep`, `data-shep-flow`, `data-step`, `data-title`.

`data-*` marks (the face writes them; the XTM's shell or CSS reads them): `data-arp-screw`, `data-homage`, `data-mc-model`, `data-meter-ch`, `data-rack-group`.
<!-- /made:hooks -->

## Build with it

<!-- made:build -->
In `Cargo.toml`:

```toml
[dependencies]
wbs-generators = { git = "https://github.com/WardBeckSystems/M452S-Generators.WBSps.ca" }
```

The example [rust/examples/use_it.rs](rust/examples/use_it.rs):

```rust
//! A four-channel Bit Spitter: 1 kHz on AES (Audio Engineering Society) 1/2 and pink noise on AES 3/4, both at -20 dBFS.
//! Run it: cargo run --example use_it
use wbs_generators::spitter8::{Pair8, SpitterBank};

fn main() {
    let tone = Pair8 { pattern: "tone".into(), tone_hz: 1000.0, level_db: Some(-20.0), ..Pair8::default() };
    let pink = Pair8 { pattern: "pink".into(), ..tone.clone() };
    let mut bank = SpitterBank::new(&[tone, pink], 4, 48_000.0);
    let mut out = Vec::new(); // one vector for each channel
    bank.fill(&mut out, 48_000); // one second; call it again for the next one
    for (channel, samples) in out.iter().enumerate() {
        let peak = samples.iter().fold(0.0f64, |largest, sample| largest.max(sample.abs()));
        println!("channel {}: peak {:.1} dBFS", channel + 1, 20.0 * peak.log10());
    }
}
```

Build and test:

```sh
cargo test --manifest-path rust/Cargo.toml
cargo run --manifest-path rust/Cargo.toml --example use_it

# the face, in the XTM
git clone --recurse-submodules https://github.com/WardBeckSystems/XTM.WBSps.ca && cd XTM.WBSps.ca
npm install && npx vite
```
<!-- /made:build -->

## Reuse it

<!-- made:reuse -->
- **As a crate**: `wbs-generators` depends on no host. Add the Cargo line above to any Rust program.
- **As a crate**: the DSP is [`wbs-mxl-app`](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap/blob/main/apps/mxl/src/reftones.rs), in its own repo.
- **Its engine** is the plugin `mxl` of the [Ward-Beck Audio Tap](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap): use it through the routes above.
- **As a face**: the XTM mounts this repo as `Generators.WBSps.ca/`. The face imports the parts that it shares (the module shell, the dot screens) from the `src/` of the XTM, so it runs inside the XTM or a page with that folder. The XTM uses it so (`src/app.ts`):

  ```ts
  const loadGenerators = () => import('../Generators.WBSps.ca/web/views/generators-view'); // the view alone (#243)
  ```
- **Licence**: Apache 2.0 ([LICENSE](LICENSE), [NOTICE](NOTICE)). Keep the notices. Ward-Beck Systems is a trademark; the licence does not cover the name.
<!-- /made:reuse -->

## Test

<!-- made:test -->
The tests and the procedure by hand: [TEST.md](TEST.md). From the XTM's folder:

```sh
node tools/module-test.mjs Generators.WBSps.ca
```
<!-- /made:test -->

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

In the XTM: **REF TONES**, **SPITTERS** and **ARPEGGIO**, in the **TONES** menu of the footer. The XTM itself imports
`web/host.ts` and `web/views/generators-view.ts` directly.

## Audio Tap endpoints

| Endpoint | |
|---|---|
| `POST /api/test_tone` | the POD-33 REF playing |
| `GET` / `POST /api/mxl/ot157` | the M446 oscillator: `{"on", "freq": 20 … 20000, "level_db": -69 … 1}` (dBFS) |
| `POST /api/mxl/low_tone` | the POD-33 low tone flow: `{"hz": 400 \| 100}` |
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
| `rust/src/arpeggio/synthesizer.rs` | `ArpSynth`: the song played, one frame at a time |
| `rust/src/shepard.rs` | `Shepard`: the two Shepard tones |
| `rust/src/nrc.rs` | The NRC time signal |
| `rust/src/ltc.rs` | The LTC generator: SMPTE ST 12-1 timecode as PCM |
| `rust/src/ltc/decode.rs` | The LTC decoder: `Word`, `Decoder`, `rate_of` |
| `web/index.ts` | The package entry for a host |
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
| `web/views/ot157-panel.ts`, `web/views/ot157.css` | The M446 module |
| `web/views/shepard-panel.ts` | The POD-33A and POD-33D modules |
| `web/views/pod33-panel.ts` | The REF panel's knobs and layout |
| `web/views/bit-set-panel.ts` | The M452S BIT SPITTER and XTM EXTRAS modules |
| `web/views/spitter-options.ts` | The SOURCE and LINE FAULT rings |
| `web/views/bit-spitter-set-panel.ts` | The M452S SET and its pair modules |
| `web/views/bit-spitter-batch-panel.ts` | The M452F BATCH module |
| `web/views/arpeggio-panel.ts` | The arpeggio modules and their note rolls |
| `web/views/quads.ts` | The quadrants, the dot-matrix key groups and the meter slots |
| `web/*.css` | The styles of the faces |
| `test/module-test.json` | The checks for `tools/module-test.mjs` (see [TEST.md](TEST.md)) |

## MIDI 2.0

The draft profile is [midi/README.md](midi/README.md) and [midi/profile.json](midi/profile.json) (generated): plugin
`mxl`, bucket CONTROL, profile `7D 00 00 13 01`. It publishes no parameters yet. MIDI means Musical Instrument
Digital Interface.

## Install and deploy

This repository does not install alone.

- **Engine:** build the Audio Tap, where this repository is the folder `Generators/`. Start the new Tap.
- **Faces:** the XTM build (`npm run build` in the XTM) contains them. The XTM maintainer publishes the XTM with
  `python3 deploy.py`.
- Without a Tap, the POD-33, the M452S Bit Spitter and the M446 can play in the browser only.

## Used by

- [XTM.WBSps.ca](https://xtm.wbsps.ca): submodule `Generators.WBSps.ca/`
- [Ward-Beck Audio Tap](https://github.com/WardBeckSystems/Ward-Beck-Audio-Tap): submodule `Generators/`

## Licence

Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca).
