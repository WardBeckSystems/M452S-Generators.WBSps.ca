/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The M452S Bit Spitter, sample by sample: the source (sweep, tone, pink / white / brown noise, walking 1s, PRBS-15,
 * minimum / maximum, a looped WAV (Waveform Audio File Format) / MP3), the channel B buttons, then a fault on the AES (Audio Engineering Society)
 * line (AES3).
 *
 * Why a separate file: the synthesizer of one AES pair is one job. The Tap runs the same synthesizer in Rust
 * (Generators/rust/src/spitter.rs): keep the two the same.
 *
 * Used by: sources/bitbuddy-generator.ts, sources/spitter8-synth.ts.
 */

/** The `SOURCE` of a pair. Why: the same names as the Tap's API (Application Programming Interface). */
export type SpitterPattern = 'sweep' | 'sweepdown' | 'sweeplin' | 'tone' | 'pink' | 'white' | 'brown' | 'walk1s' | 'prbs' | 'minmax' | 'file';
/** The LINE FAULT of a pair. Why: the same names as the Tap's API. */
export type SpitterFault = 'clean' | 'noise' | 'badeq' | 'jitter' | 'drop' | 'slip' | 'biphase' | 'noclock';

/** The settings of one pair. Why: the synthesizer plays them; the same fields as the Tap's `SpitterParams`. */
export interface SpitterParameters {
  pattern: SpitterPattern;
  level: number | null; // dBFS; null = OFF.
  tone: number;         // hertz.
  cycle: boolean;
  invert: boolean;
  bOff: boolean;
  muted: boolean;       // `EXT` (external) with no reference: the clock stopped.
  fault: SpitterFault;
  /** The looped file, 48 kHz (any rate: `rate`). */
  file?: { left: Float32Array; right: Float32Array; rate: number } | null;
  /** The linear sweep's `START`, `STOP` (hertz) and `TIME` (seconds), `sweeplin` only (XTM.WBSps.ca#145); unset: 20 hertz → 20 kHz in SWEEP_SECONDS. */
  lin?: LinearSweep;
}

/** The linear sweep's `START` and `STOP` (hertz) and `TIME` (seconds); `STOP` under `START` sweeps down. The Tap's `LinSweep`. */
export interface LinearSweep { startHz: number; stopHz: number; timeS: number }

/** Gives the linear sweep's frequency at `timeSeconds` (it repeats each `TIME`). Why: the same hertz added each second (Rust `LinSweep::freq`). */
export function linearSweepHertz(sweep: LinearSweep, timeSeconds: number): number {
  const time = Math.max(0.1, sweep.timeS);
  return sweep.startHz + (sweep.stopHz - sweep.startHz) * ((timeSeconds % time) / time);
}

/** 2π. Why: each phase step. */
const TWO_PI = Math.PI * 2;
/** The length of one 20 hertz → 20 kHz sweep (seconds); the Tap's `SWEEP_S`. Why: the sweep repeats at this period. */
export const SWEEP_SECONDS = 10;

/**
 * The synthesizer of one Bit Spitter pair: one stereo frame at a time.
 *
 * Why: the browser's Bit Spitter and the 8-channel bank play it. The state continues across blocks.
 */
export class SpitterSynthesizer {
  private samplesSinceStart = 0; // The samples since the start.
  private phase = 0;
  private lfsr = 0x7ace;
  private seed = 0x2545f491;
  private pink = [0, 0, 0, 0, 0, 0, 0];
  private brown = 0;
  private filePosition = 0;
  // The faults.
  private smoothedLeft = 0; private smoothedRight = 0;
  private eventIn = 0;      // The samples until the next fault event.
  private eventLeft = 0;    // The samples left in the current event.
  private lastLeft = 0; private lastRight = 0;
  private delayLineLeft = new Float32Array(256); private delayLineRight = new Float32Array(256); private delayWritePosition = 0;

  /** Makes a synthesizer with the settings `parameters` at the rate `sampleRate`. Why: a pair starts again when its settings change. */
  constructor(private parameters: SpitterParameters, private sampleRate: number) {
    this.eventIn = Math.round(sampleRate * 0.5);
  }

  /** Gives a random number in 0 … 1 (xorshift32). Why: the noises and the faults; the same generator as the Tap. */
  private random(): number {
    let state = this.seed;
    state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0;
    this.seed = state;
    return state / 4294967296;
  }
  /** Gives a random number in a … b. Why: the random gaps and lengths of fault events. */
  private between(low: number, high: number): number { return low + (high - low) * this.random(); }

  /** Gives the next frame of the source, before channel B: [A, B]. Why: `next` adds the rest. */
  private source(): [number, number] {
    const parameters = this.parameters, sampleRate = this.sampleRate;
    const amplitude = parameters.level === null ? 0 : Math.pow(10, parameters.level / 20);
    let sample = 0;
    switch (parameters.pattern) {
      case 'tone':
        sample = amplitude * Math.sin(this.phase);
        this.phase = (this.phase + TWO_PI * parameters.tone / sampleRate) % TWO_PI;
        break;
      case 'sweep': case 'sweepdown': { // 20 hertz → 20 kHz, logarithmic, each SWEEP_SECONDS; sweepdown falls 20 kHz → 20 hertz.
        const sweepTime = (this.samplesSinceStart / sampleRate) % SWEEP_SECONDS;
        const up = parameters.pattern === 'sweep' ? sweepTime / SWEEP_SECONDS : 1 - sweepTime / SWEEP_SECONDS;
        sample = amplitude * Math.sin(this.phase);
        this.phase = (this.phase + TWO_PI * 20 * Math.pow(1000, up) / sampleRate) % TWO_PI;
        break;
      }
      case 'sweeplin': { // START → STOP, linear (XTM.WBSps.ca#145, the M412 sweep mode).
        sample = amplitude * Math.sin(this.phase);
        this.phase = (this.phase + TWO_PI * linearSweepHertz(parameters.lin ?? { startHz: 20, stopHz: 20000, timeS: SWEEP_SECONDS }, this.samplesSinceStart / sampleRate) / sampleRate) % TWO_PI;
        break;
      }
      case 'white':
        sample = amplitude * (this.random() * 2 - 1);
        break;
      case 'pink': { // Paul Kellet's refined filter.
        const white = this.random() * 2 - 1, poleStates = this.pink;
        poleStates[0] = 0.99886 * poleStates[0] + white * 0.0555179; poleStates[1] = 0.99332 * poleStates[1] + white * 0.0750759;
        poleStates[2] = 0.969 * poleStates[2] + white * 0.153852; poleStates[3] = 0.8665 * poleStates[3] + white * 0.3104856;
        poleStates[4] = 0.55 * poleStates[4] + white * 0.5329522; poleStates[5] = -0.7616 * poleStates[5] - white * 0.016898;
        sample = amplitude * 0.11 * (poleStates[0] + poleStates[1] + poleStates[2] + poleStates[3] + poleStates[4] + poleStates[5] + poleStates[6] + white * 0.5362);
        poleStates[6] = white * 0.115926;
        break;
      }
      case 'brown':
        this.brown = (this.brown + 0.02 * (this.random() * 2 - 1)) / 1.02;
        sample = amplitude * this.brown * 3.5;
        break;
      case 'walk1s': { // One bit each second, a 1 kHz square at the weight of that bit.
        const bit = Math.floor(this.samplesSinceStart / sampleRate) % 10;
        sample = Math.pow(2, -(bit + 1)) * (Math.sin(this.phase) >= 0 ? 1 : -1);
        this.phase = (this.phase + TWO_PI * 1000 / sampleRate) % TWO_PI;
        break;
      }
      case 'prbs': {
        const bit = (this.lfsr ^ (this.lfsr >> 1)) & 1;
        this.lfsr = (this.lfsr >> 1) | (bit << 14);
        sample = bit ? 0.35 : -0.35;
        break;
      }
      case 'minmax':
        sample = this.phase < Math.PI ? 0.95 : -0.95;
        this.phase = (this.phase + TWO_PI * 60 / sampleRate) % TWO_PI;
        break;
      case 'file': {
        const file = parameters.file;
        if (!file || !file.left.length) return [0, 0];
        const frameIndex = Math.floor(this.filePosition) % file.left.length;
        this.filePosition = (this.filePosition + file.rate / sampleRate) % file.left.length;
        return [amplitude * file.left[frameIndex], amplitude * file.right[frameIndex]];
      }
    }
    return [sample, sample];
  }

  /** Gives the next stereo frame: the source, channel B, the mute and the line fault. Why: the callers take one frame at a time. */
  next(): [number, number] {
    const parameters = this.parameters, sampleRate = this.sampleRate;
    let [firstChannel, secondChannel] = this.source();
    if (parameters.bOff) secondChannel = 0;
    else {
      if (parameters.invert) secondChannel = -secondChannel;
      if (parameters.cycle && Math.floor(this.samplesSinceStart / (sampleRate * 0.52)) % 2 === 1) secondChannel = 0;
    }
    if (parameters.muted) { firstChannel = 0; secondChannel = 0; }
    this.samplesSinceStart++;
    return this.fault(firstChannel, secondChannel);
  }

  /** Puts the selected line fault on a frame: what a receiver makes of the line. Why: LINE FAULT. */
  private fault(left: number, right: number): [number, number] {
    const sampleRate = this.sampleRate;
    // The event clock of the faults that come in bursts.
    let inEvent = false;
    if (this.eventLeft > 0) { this.eventLeft--; inEvent = true; }
    else if (--this.eventIn <= 0) {
      const fault = this.parameters.fault;
      const [gap, eventLength] = fault === 'drop' ? [[0.5, 3], [0.02, 0.3]] : fault === 'badeq' ? [[0.7, 2.5], [0.01, 0.06]]
        : fault === 'biphase' ? [[0.2, 1.5], [0.003, 0.025]] : fault === 'slip' ? [[0.3, 1.2], [0, 0]] : [[1, 1], [0, 0]];
      this.eventIn = Math.round(sampleRate * this.between(gap[0], gap[1]));
      this.eventLeft = Math.max(1, Math.round(sampleRate * this.between(eventLength[0], eventLength[1])));
      inEvent = true;
    }
    const bitError = () => (this.random() < 0.5 ? -1 : 1) * this.between(0.2, 0.9);
    switch (this.parameters.fault) {
      case 'noise': // Hiss on the line and a bit error at times.
        left += (this.random() * 2 - 1) * 0.003; right += (this.random() * 2 - 1) * 0.003;
        if (this.random() < 0.0002) left = bitError();
        if (this.random() < 0.0002) right = bitError();
        break;
      case 'badeq': { // A long cable with no equaliser: no highs, and the eye closes at times.
        const smoothing = 1 - Math.exp(-TWO_PI * 2500 / sampleRate);
        this.smoothedLeft += smoothing * (left - this.smoothedLeft); this.smoothedRight += smoothing * (right - this.smoothedRight);
        left = this.smoothedLeft; right = this.smoothedRight;
        if (inEvent && this.random() < 0.08) { left = bitError(); right = bitError(); }
        break;
      }
      case 'jitter': { // A clock that wanders: the samples come early and late.
        this.delayLineLeft[this.delayWritePosition] = left; this.delayLineRight[this.delayWritePosition] = right;
        const timeSeconds = this.samplesSinceStart / sampleRate;
        const delaySamples = 24 + 10 * Math.sin(TWO_PI * 5.3 * timeSeconds) + 6 * Math.sin(TWO_PI * 0.37 * timeSeconds);
        const readPosition = (this.delayWritePosition - delaySamples + 256) % 256, lowerIndex = Math.floor(readPosition), fraction = readPosition - lowerIndex, upperIndex = (lowerIndex + 1) % 256;
        left = this.delayLineLeft[lowerIndex] * (1 - fraction) + this.delayLineLeft[upperIndex] * fraction;
        right = this.delayLineRight[lowerIndex] * (1 - fraction) + this.delayLineRight[upperIndex] * fraction;
        this.delayWritePosition = (this.delayWritePosition + 1) % 256;
        break;
      }
      case 'drop': // The receiver loses lock and mutes.
        if (inEvent) { left = 0; right = 0; }
        break;
      case 'slip': // A frame repeated: the clocks are not locked.
        if (inEvent) { left = this.lastLeft; right = this.lastRight; }
        break;
      case 'biphase': // Coding errors: bursts of crackle.
        if (inEvent && this.random() < 0.4) { left = bitError(); right = bitError(); }
        break;
      case 'noclock':
        left = 0; right = 0;
        break;
    }
    this.lastLeft = left; this.lastRight = right;
    return [left, right];
  }
}
