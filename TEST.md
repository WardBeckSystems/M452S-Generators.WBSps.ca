# Test: Generators

The test-signal generators: the POD-33 reference tones, the ABS Bit Spitters and their SET, the ABF-1 BATCH and the
arpeggio.

## Automated test

Run this command in the XTM ([XTM.WBSps.ca](https://github.com/WardBeckSystems/XTM.WBSps.ca), where this repo is a
submodule):

```sh
node tools/module-test.mjs Generators.WBSps.ca
```

The command uses [test/module-test.json](test/module-test.json). It checks these items:

| Check | What it checks |
|---|---|
| Links | Each link in this repo's Markdown and HTML goes to a file that git tracks, and each `#anchor` goes to a heading |
| `cargo test` of `Generators/rust/Cargo.toml` (in the Audio Tap's clone) | The crate's tests |
| The XTM, headless, TONES → REF TONES | At least 5 modules; POD-33 shown; no part outside its module; no script error |
| The XTM, headless, TONES → SPITTERS | At least 8 modules; ABS-1, ABS-2, ABS-16, ABF-1 shown; no part outside its module; no script error |
| The XTM, headless, TONES → ARPEGGIO | At least 10 modules; `.rc-arp-roll`; no part outside its module; no script error |
| `GET` `/api/bitbuddy`, `/api/bitspitters`, `/api/batch`, `/api/arpeggio`, `/api/shepard` (only when the Tap answers on :8467) | Each gives 200 JSON with the listed keys |

Exit 0: each part passed or was skipped. A failure shows the cause below the summary table; the screenshot is in the
scratch folder.

## Test by hand

Start the Audio Tap (`http://localhost:8467`) and open the XTM.

1. Open TONES → REF TONES. On a REF module, set FREQUENCY to 1 kHz and LEVEL to −18 (EBU). Play it. Make sure that its
   meter and the console meters show the tone.
2. Set CHANNEL to Ø 180°. Make sure that the phase meter goes to −1. Set BEEP to 1 PPS. Make sure that the tone beeps
   on the UTC second.
3. Open TONES → SPITTERS. On the ABS-1, change LEVEL and TONE. Make sure that its micro POD-22 bars follow. On the
   ABS-2, select a SOURCE (pink noise, sweep, walking 1s) and a LINE FAULT. Make sure that the receiving meters show it.
4. On the ABS-16 SET module, push TX. Make sure that its flow shows in DISCOVERY and in the transmitters. Make sure
   that NETWORK GOOD / BAD / UGLY changes what a receiver hears.
5. Push the ABF-1 key. Make sure that one strip for each batch flow lights while it sends. Push it again. Make sure
   that they stop.
6. Open TONES → ARPEGGIO. Push NEW. Make sure that the eight note rolls change. Push PLAY. Make sure that the song
   starts, and that TEMPO changes its speed.

Last test by hand: no record.

## Links

[.github/workflows/links.yml](.github/workflows/links.yml) checks each Markdown link on each push, each pull request
and each week (two at a time; a 429 is not a failure). For outside links from here, add `--external` to the command
above.
