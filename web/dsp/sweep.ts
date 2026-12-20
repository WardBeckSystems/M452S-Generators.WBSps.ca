/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * A test signal: a 20 hertz – 20 kHz sine sweep (8 seconds), repeated each 9 seconds; logarithmic, or linear (`LIN`: the same hertz each
 * second, XTM.WBSps.ca#145, the M412 sweep mode).
 *
 * Why a separate file: each test-tone source of test-generator.ts is one file in dsp/. Used by:
 * sources/test-generator.ts.
 */

import type { GeneratorEngine } from '../host';

/** The start frequency. Why: the bottom of the audio band. */
const SWEEP_START_HERTZ = 20;
/** The end frequency. Why: the top of the audio band. */
const SWEEP_END_HERTZ = 20000;
/** The length of one sweep. Why: a slow sweep that a meter can follow. */
const SWEEP_SECONDS = 8;
/** The period of the repeat. Why: a short gap between sweeps. */
const SWEEP_REPEAT_MILLISECONDS = 9000;

/** Schedules one sweep on `osc` from now; `linear`: a linear ramp. Why: the start and each repeat. */
function scheduleSweep(osc: OscillatorNode, audioContext: AudioContext, linear: boolean): void {
  osc.frequency.setValueAtTime(SWEEP_START_HERTZ, audioContext.currentTime);
  if (linear) osc.frequency.linearRampToValueAtTime(SWEEP_END_HERTZ, audioContext.currentTime + SWEEP_SECONDS);
  else osc.frequency.exponentialRampToValueAtTime(SWEEP_END_HERTZ, audioContext.currentTime + SWEEP_SECONDS);
}

/** Starts the repeated sweep into `destination` (`linear`: a linear ramp), and keeps its timer on the engine. Why: the Test Generator's 'sweep' and 'sweeplin'. */
export function startSweep(engine: GeneratorEngine, audioContext: AudioContext, destination: AudioNode, linear = false): OscillatorNode {
  const type = linear ? 'sweeplin' : 'sweep';
  const osc = audioContext.createOscillator();
  osc.type = 'sine';
  scheduleSweep(osc, audioContext, linear);
  osc.connect(destination);
  osc.start();
  engine.testOsc = osc;

  // Repeat the sweep each 9 seconds.
  engine.sweepTimer = setInterval(() => {
    if (engine.sourceType === 'test' && engine.testType === type && engine.testOsc) {
      try {
        const oscillator = engine.testOsc as OscillatorNode;
        oscillator.frequency.cancelScheduledValues(audioContext.currentTime);
        scheduleSweep(oscillator, audioContext, linear);
      } catch (_) {}
    }
  }, SWEEP_REPEAT_MILLISECONDS);
  return osc;
}
