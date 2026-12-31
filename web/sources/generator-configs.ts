/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The settings of the two browser generators: the POD-33 reference tone (`Pod33Settings`) and the M452S Bit Spitter
 * (`BitBuddySettings`), with their defaults.
 *
 * Why a separate file: the host (host.ts), both generators and the status line use these shapes. A file of its own
 * keeps the generators free of import loops.
 *
 * Used by: pod33-generator.ts (re-exports them), bitbuddy-generator.ts, generator-status.ts, host.ts,
 * views/bit-set-panel.ts, views/generators-view.ts, views/pod33-panel.ts.
 */

import type { StereoIdentity } from '../../../src/core/tone-identity';

/** The settings of one POD-33 reference tone. Why: the Web Router keeps them, and the generator plays them. */
export interface Pod33Settings {
  freq: number;            // 100, 400, 1000, 0 (silence).
  /** Split tone: the right channel's own frequency (for example 1 kHz left / 4 kHz right); null = same as left. */
  freqR?: number | null;
  /** Beeps per second (1, 2, 3, 4: a beep every 1/1, 1/2, 1/3, 1/4 s); 0 / absent = steady tone. */
  beep?: number;
  /** Beep the left channel only (the right stays steady): a stereo ident. */
  beepLeft?: boolean;
  /** The stereo identity pattern (XTM issue 434); absent = none. With a pattern, the beeps and the pulses do nothing. */
  identity?: StereoIdentity;
  /** Pulses per second (1, 2, 10): a 10 millisecond burst of a 400 hertz square on each tick of the UTC (Coordinated Universal Time) second; 0 / absent = none. */
  pps?: number;
  levelDb: number;         // 0, -6, -12, -14, -18, -20, -24, -40, -50, -60, -100 (off).
  refClock: 'video' | 'aes' | 'int48' | 'int96';
  channelMode: 'stereo' | 'left' | 'right' | 'invert';
}

/** The settings of the M452S Bit Spitter (and its XTM (Ward-Beck XTM console) `EXTRAS`). Why: the Web Router keeps them, and the generator plays them. */
export interface BitBuddySettings {
  /** Source: tone, noise, test patterns or a looped WAV (Waveform Audio File Format) / MP3 file. */
  pattern: 'sweep' | 'sweepdown' | 'sweeplin' | 'tone' | 'pink' | 'white' | 'brown' | 'walk1s' | 'prbs' | 'minmax' | 'file';
  sampleRate: 48000 | 44100 | 32000 | 96000;
  proMode: boolean;            // true = Professional AES3, false = Consumer S/PDIF.
  audioData: 'audio' | 'data'; // PCM (pulse-code modulation) audio or a non-audio bitstream.
  /* The ABS-1 Bit Spitter front panel (abs1v103.asm PROCESS). */
  level: 0 | -12 | -20 | null; // AUDIO LEVEL lamps: 0 / -12 / -20 dBFS, null = OFF.
  tone: 1000 | 400;            // `TONE`: 1 kHz / 400 hertz.
  ext: boolean;                // `SAMPLE RATE` at `EXT` (external: lock to an AES (Audio Engineering Society) reference).
  cycle: boolean;              // CHB CYCLE: channel B on/off each ~0.5 s.
  invert: boolean;             // CHB INVERT: channel B out of phase.
  bOff: boolean;               // CHB OFF: channel B muted.
  invalid: boolean;            // INVALID: the validity bit set on the AES stream.
  /** A fault on the AES3 line (what the receiver hears). */
  fault: 'clean' | 'noise' | 'badeq' | 'jitter' | 'drop' | 'slip' | 'biphase' | 'noclock';
  /** The looped file's name (pattern 'file'). */
  fileName?: string;
}

/** The POD-33 at the start: 1 kHz at −18 dBFS, stereo. Why: a reference tone that the host has not set. */
export const DEFAULT_POD33_SETTINGS: Pod33Settings = {
  freq: 1000,
  levelDb: -18, // Ward-Beck EBU (European Broadcasting Union) standard 0 VU (Volume Unit) calibration.
  refClock: 'int48',
  channelMode: 'stereo'
};

/** The Bit Spitter at the start: sweep at −20 dBFS, 48 kHz, professional, clean. Why: the settings before the first change. */
export const DEFAULT_BITBUDDY_SETTINGS: BitBuddySettings = {
  pattern: 'sweep',
  sampleRate: 48000,
  proMode: true,
  audioData: 'audio',
  level: -20,
  tone: 1000,
  ext: false,
  cycle: false,
  invert: false,
  bOff: false,
  invalid: false,
  fault: 'clean',
};
