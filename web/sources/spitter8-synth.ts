/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The M452S ×4 Bit Spitter, 8 channels: four M452S pairs side by side, one for each AES (Audio Engineering Society) pair (AES 1/2, 3/4, 5/6, 7/8).
 * Each pair is its own SpitterSynthesizer, with its own source, level, tone, channel B and line fault.
 *
 * Why a separate file: the bank puts pairs side by side; one pair is in spitter-synth.ts. The Tap runs the same bank
 * in Rust (Generators/rust/src/spitter8.rs): keep the two the same.
 *
 * Used by: views/bit-spitter-set-panel.ts (the pair type and its default).
 */

import { SpitterSynthesizer } from './spitter-synth';
import type { SpitterParameters, SpitterPattern, SpitterFault } from './spitter-synth';

/** The AES pairs on the 8-channel spitter. Why: the bank has a fixed width. */
export const SPITTER8_PAIRS = 4;
/** The channels out (two for each pair). Why: see SPITTER8_PAIRS. */
export const SPITTER8_CHANNELS = 2 * SPITTER8_PAIRS;

/** `CHANNEL B` of a pair, as the API (Application Programming Interface) sends it. Why: the same words as the Tap's Pair8. */
export type Spitter8SecondChannelMode = 'same' | 'cycle' | 'invert' | 'off';

/** The front-panel settings of one pair, as the panel and the Tap's API send them. Why: the same fields as the Tap's Pair8. */
export interface Spitter8Pair {
  pattern: Exclude<SpitterPattern, 'file'>;
  level_db: number | null; // dBFS; null = OFF.
  tone_hz: number;
  ch_b: Spitter8SecondChannelMode;
  fault: SpitterFault;
}

/** A pair at the start: sweep at −20 dBFS, 1 kHz, B the same, clean. Why: the same as the Tap's default. */
export const DEFAULT_SPITTER8_PAIR: Spitter8Pair = { pattern: 'sweep', level_db: -20, tone_hz: 1000, ch_b: 'same', fault: 'clean' };

/** Gives the SpitterParameters that a pair plays. Why: the bank makes each synthesizer from them. */
export function spitter8PairParameters(pair: Spitter8Pair): SpitterParameters {
  return {
    pattern: pair.pattern, level: pair.level_db, tone: pair.tone_hz,
    cycle: pair.ch_b === 'cycle', invert: pair.ch_b === 'invert', bOff: pair.ch_b === 'off',
    muted: false, fault: pair.fault,
  };
}

/** The 8-channel bank: four SpitterSynthesizer pairs. Why: the browser's copy of the Tap's Spitter8. */
export class Spitter8Synthesizer {
  private pairs: SpitterSynthesizer[];

  /** Makes the bank; missing pairs play the default. Why: a bank from the saved pairs. */
  constructor(pairs: readonly Spitter8Pair[], private sampleRate: number) {
    this.pairs = Array.from({ length: SPITTER8_PAIRS }, (_, pairIndex) =>
      new SpitterSynthesizer(spitter8PairParameters(pairs[pairIndex] ?? DEFAULT_SPITTER8_PAIR), sampleRate));
  }

  /** Sets new settings for pair `pairIndex` (0..3). That pair starts again; the other pairs continue. Why: one module changed. */
  setPair(pairIndex: number, pair: Spitter8Pair): void {
    if (pairIndex >= 0 && pairIndex < SPITTER8_PAIRS) this.pairs[pairIndex] = new SpitterSynthesizer(spitter8PairParameters(pair), this.sampleRate);
  }

  /** Gives one 8-channel frame: [AES1 A, AES1 B, AES2 A, AES2 B, …]. Why: interleaved output. */
  next(): number[] {
    const out = new Array<number>(SPITTER8_CHANNELS);
    for (let pairIndex = 0; pairIndex < SPITTER8_PAIRS; pairIndex++) {
      const [firstSample, secondSample] = this.pairs[pairIndex].next();
      out[2 * pairIndex] = firstSample; out[2 * pairIndex + 1] = secondSample;
    }
    return out;
  }

  /** Writes `out[c].length` frames, planar: one array for each channel. Why: planar blocks. */
  fill(out: Float32Array[]): void {
    const frameCount = out[0]?.length ?? 0;
    for (let frameIndex = 0; frameIndex < frameCount; frameIndex++) {
      const frame = this.next();
      for (let channelIndex = 0; channelIndex < SPITTER8_CHANNELS && channelIndex < out.length; channelIndex++) out[channelIndex][frameIndex] = frame[channelIndex];
    }
  }
}
