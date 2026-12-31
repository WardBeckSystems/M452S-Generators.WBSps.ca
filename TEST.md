# Test: Generators

The test-signal generators: the POD-33 reference tones, the Shepard tones, the M446 oscillator, the M452S Bit Spitters and their SET, the
M452F BATCH and the M452M arpeggio.

## Automated test

From a clone of this repository alone: `node test/run.mjs` (it fetches the shell that
[module-interface.json](module-interface.json) names and writes `test/results/`; the guide is "Test a module" in the XTM's
[docs/SDK.md](https://github.com/WardBeckSystems/XTM.WBSps.ca/blob/main/docs/SDK.md#test-a-module)).

Run this command in the XTM ([XTM.WBSps.ca](https://github.com/WardBeckSystems/XTM.WBSps.ca), where this repo is a
submodule):

```sh
node tools/module-test.mjs Generators.WBSps.ca
```

The command uses [test/module-test.json](test/module-test.json). It checks these items:

| Check | What it checks |
|---|---|
| Links | Each link in this repo's Markdown and HTML goes to a file that git tracks, and each `#anchor` goes to a heading |
| `cargo test` of `Generators/rust/Cargo.toml` (in the Audio Tap's clone) | The crate's tests; the example compiles |
| The XTM, headless, TONES → REF TONES | At least 8 modules; POD-33, POD-33A, POD-33D, M446 shown; four M446 knobs; no part outside its module; no script error |
| The XTM, headless, TONES → SPITTERS | At least 8 modules; M452S, M452F shown; no part outside its module; no script error |
| The XTM, headless, TONES → ARPEGGIO | At least 10 modules; M452M shown; 8 × `.rc-arp-roll`; no part outside its module; no script error |
| `GET` `/api/bitbuddy`, `/api/bitspitters`, `/api/batch`, `/api/arpeggio`, `/api/shepard` (only when the Tap answers on :8467) | Each gives 200 JSON with the listed keys |

Exit 0: each part passed or was skipped. A failure shows the cause below the summary table; the screenshot is in the
scratch folder.

## Test by hand

Start the Audio Tap (`http://localhost:8467`) and open the XTM.

1. Open TONES → REF TONES. On a REF module, set FREQUENCY to 1 kHz and LEVEL to −18 (EBU). Play it. Make sure that its
   meter and the console meters show the tone.
2. Set CHANNEL to Ø 180°. Make sure that the phase meter goes to −1. Set BEEP to 1 PPS. Make sure that the tone beeps
   on the UTC second.
2a. Identity patterns (XTM #434; needs a stereo path and headphones, or a crossed stereo cable). Set CHANNEL to ST and
   BEEP to L1: the left drops for a quarter of a second in each 3 seconds, and the right never drops. Set BEEP to
   L1R2: in each 4 seconds the left drops one time, then the right two times. Cross the pair: the wrong side drops
   first. Listen for a click at each drop (there must be none at 1 kHz). On a 5.1 meter of the flow, only L and R
   move. With two Taps on one clock, the drops come at the same time. This step is not tested by a program.
3. Open TONES → SPITTERS. On the M452S BIT SPITTER, change LEVEL. Make sure that its micro POD-22 bars
   follow. On XTM EXTRAS, select a SOURCE (pink noise, sweep, walking 1s) and a LINE FAULT. Make sure that the receiving meters show it.
4. On the M452S SET module, push TX. Make sure that each pair module shows its output pair at the foot (AES 1/2 …). Make sure that its flow shows in DISCOVERY and in the transmitters. Make sure
   that NETWORK GOOD / BAD / UGLY changes what a receiver hears.
5. Push the M452F BATCH key. Make sure that one strip for each batch flow lights while it sends. Push it again. Make sure
   that they stop.
6. On TONES → REF TONES, push the toggle of the M446 to ON. Make sure that the tone plays. With a Tap, make sure that the
   flow `wbs-flow-ot157` shows on the meters.
7. Open TONES → ARPEGGIO. Push NEW. Make sure that the eight note rolls change. Push PLAY. Make sure that the song
   starts, and that TEMPO changes its speed.

Last test by hand: no record.

## Links

[.github/workflows/links.yml](.github/workflows/links.yml) checks each Markdown link on each push, each pull request
and each week (two at a time; a 429 is not a failure). For outside links from here, add `--external` to the command
above.
