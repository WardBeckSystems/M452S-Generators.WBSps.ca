/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The SOURCE and LINE FAULT lists of the Bit Spitters: the keys of each ring, with the two rows of its screen.
 *
 * Why a separate file: the XTM (Ward-Beck XTM console) EXTRAS (bit-set-panel.ts) and the SET's pair modules (bit-spitter-set-panel.ts) show the
 * same rings. One list keeps them the same.
 *
 * Used by: views/bit-set-panel.ts, views/bit-spitter-set-panel.ts (re-exports them).
 */

import type { StepOption } from '../../../src/views/xtm/lib/dot-step';

/** The SOURCE ring (dot-step.ts): two rows on the screen, what it is and what kind. Why: the XTM EXTRAS and the SET pairs. */
export const SOURCES: readonly StepOption[] = [
  ['sweep', 'Sweep up', 'Ascending: 20 Hz → 20 kHz', ['SWEEP UP', '20-20K']], ['sweepdown', 'Sweep down', 'Descending: 20 kHz → 20 Hz', ['SWEEP DN', '20K-20']],
  ['sweeplin', 'Sweep linear', 'Linear: 20 Hz → 20 kHz, the same hertz each second', ['SWEEP LIN', '20-20K']],
  ['tone', 'Tone', undefined, ['TONE', 'SINE']],
  ['pink', 'Pink', undefined, ['PINK', 'NOISE']], ['white', 'White', undefined, ['WHITE', 'NOISE']], ['brown', 'Brown', undefined, ['BROWN', 'NOISE']],
  ['walk1s', 'Walking 1s', undefined, ['WALKING', '1S']], ['prbs', 'PRBS-15', undefined, ['PRBS-15', 'PATTERN']], ['minmax', 'Min/Max', undefined, ['MIN/MAX', 'PATTERN']],
];
/** The LINE FAULT ring: two rows on the screen, what it is and what it does. Why: the XTM EXTRAS and the SET pairs. */
export const FAULTS: readonly StepOption[] = [
  ['clean', 'Clean', undefined, ['CLEAN', 'LINE']], ['noise', 'Noise', 'Hiss on the line and the odd bit error', ['NOISE', 'HISS']],
  ['badeq', 'Bad EQ', 'Long cable, no equaliser', ['BAD EQ', 'CABLE']], ['jitter', 'Jitter', 'A wandering clock', ['JITTER', 'CLOCK']],
  ['drop', 'Dropouts', 'The receiver loses lock and mutes', ['DROPOUTS', 'MUTES']], ['slip', 'Slips', 'A frame repeated now and then', ['SLIPS', 'FRAMES']],
  ['biphase', 'Bi-phase', 'Coding errors: crackle bursts', ['BI-PHASE', 'ERRORS']], ['noclock', 'No clock', 'Silence', ['NO CLOCK', 'SILENCE']],
];
