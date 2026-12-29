# MIDI 2.0 profile: Generators.WBSps.ca

Draft, under the development manufacturer identifier 7D. Written by `tools/midi2_profiles.py`; do not edit by hand.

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

Profile `7D 00 00 13 01`. Resources: ResourceList, DeviceInfo, State.

| Parameter | Kind |
|---|---|
| `mxl/arpeggio/active` | bool |
| `mxl/arpeggio/base_note` | number |
| `mxl/arpeggio/tempo` | number |
| `mxl/bitspitter/N/active` | bool |
| `mxl/bitspitter/4-88k2/active` | bool |
| `mxl/bitspitter/4-96k/active` | bool |
| `mxl/bitspitter/8-44k1/active` | bool |
| `mxl/ot157/frequency` | number |
| `mxl/ot157/level` | number |
| `mxl/ot157/on` | bool |
| `mxl/shepard/down/active` | bool |
| `mxl/shepard/down/level` | number |
| `mxl/shepard/down/octave_time` | number |
| `mxl/shepard/up/active` | bool |
| `mxl/shepard/up/level` | number |
| `mxl/shepard/up/octave_time` | number |
