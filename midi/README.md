# MIDI 2.0 profile: Generators.WBSps.ca

Draft, under the development manufacturer identifier 7D. Written by `midi2_profiles.py` of the site building tools; do not edit by hand.

## Profile messages (universal System Exclusive sub-ID 2)

| Sub-ID | Message |
|---|---|
| `20` | Profile Inquiry |
| `21` | Reply to Profile Inquiry |
| `22` | Set Profile On |
| `23` | Set Profile Off |
| `24` | Profile Enabled Report |
| `25` | Profile Disabled Report |

## mxl (bucket CONTROL, 19)

Profile `7D 00 00 13 01`. Resources: ResourceList, DeviceInfo, X-State, X-ParameterList, X-Blocks.

The order is that of every control protocol of the Tap: the inputs, then the named parameters, then bare numbered controls.

### Inputs (source connected, signal state, level)

The Tap knows no input of this device.

### Parameters

| Parameter | Kind |
|---|---|
| `mxl/arpeggio/active` | bool |
| `mxl/arpeggio/base_note` | number |
| `mxl/arpeggio/tempo` | number |
| `mxl/arpeggio/track/N/level` | number |
| `mxl/arpeggio/track/N/wave` | enum |
| `mxl/bitspitter/N/active` | bool |
| `mxl/bitspitter/N/pair/N/fault` | enum |
| `mxl/bitspitter/N/pair/N/level` | number |
| `mxl/bitspitter/N/pair/N/second_channel` | enum |
| `mxl/bitspitter/N/pair/N/source` | enum |
| `mxl/bitspitter/N/pair/N/tone` | number |
| `mxl/bitspitter/4-88k2/active` | bool |
| `mxl/bitspitter/4-88k2/pair/N/fault` | enum |
| `mxl/bitspitter/4-88k2/pair/N/level` | number |
| `mxl/bitspitter/4-88k2/pair/N/second_channel` | enum |
| `mxl/bitspitter/4-88k2/pair/N/source` | enum |
| `mxl/bitspitter/4-88k2/pair/N/tone` | number |
| `mxl/bitspitter/4-96k/active` | bool |
| `mxl/bitspitter/4-96k/pair/N/fault` | enum |
| `mxl/bitspitter/4-96k/pair/N/level` | number |
| `mxl/bitspitter/4-96k/pair/N/second_channel` | enum |
| `mxl/bitspitter/4-96k/pair/N/source` | enum |
| `mxl/bitspitter/4-96k/pair/N/tone` | number |
| `mxl/bitspitter/8-44k1/active` | bool |
| `mxl/bitspitter/8-44k1/pair/N/fault` | enum |
| `mxl/bitspitter/8-44k1/pair/N/level` | number |
| `mxl/bitspitter/8-44k1/pair/N/second_channel` | enum |
| `mxl/bitspitter/8-44k1/pair/N/source` | enum |
| `mxl/bitspitter/8-44k1/pair/N/tone` | number |
| `mxl/low_tone/frequency` | enum |
| `mxl/ot157/frequency` | number |
| `mxl/ot157/level` | number |
| `mxl/ot157/on` | bool |
| `mxl/shepard/down/active` | bool |
| `mxl/shepard/down/level` | number |
| `mxl/shepard/down/octave_time` | number |
| `mxl/shepard/up/active` | bool |
| `mxl/shepard/up/level` | number |
| `mxl/shepard/up/octave_time` | number |
