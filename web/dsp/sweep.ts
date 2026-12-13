/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * A test signal: a 20 Hz – 20 kHz sine sweep (8 s), repeated each 9 s; logarithmic, or linear (LIN: the same hertz each
 * second, XTM.WBSps.ca#145, the M412 sweep mode).
 *
 * Why a separate file: each test-tone source of test-generator.ts is one file in dsp/. Used by:
 * sources/test-generator.ts.
 */

import type { GeneratorEngine } from '../host';

/** The start frequency. Why: the bottom of the audio band. */
const SWEEP_START_HZ = 20;
/** The end frequency. Why: the top of the audio band. */
const SWEEP_END_HZ = 20000;
/** The length of one sweep. Why: a slow sweep that a meter can follow. */
const SWEEP_SECONDS = 8;
/** The period of the repeat. Why: a short gap between sweeps. */
const SWEEP_REPEAT_MS = 9000;

/** Schedules one sweep on `osc` from now; `lin`: a linear ramp. Why: the start and each repeat. */
function scheduleSweep(osc: OscillatorNode, ctx: AudioContext, lin: boolean): void {
  osc.frequency.setValueAtTime(SWEEP_START_HZ, ctx.currentTime);
  if (lin) osc.frequency.linearRampToValueAtTime(SWEEP_END_HZ, ctx.currentTime + SWEEP_SECONDS);
  else osc.frequency.exponentialRampToValueAtTime(SWEEP_END_HZ, ctx.currentTime + SWEEP_SECONDS);
}

/** Starts the repeated sweep into `dest` (`lin`: linear), and keeps its timer on the engine. Why: the Test Generator's 'sweep' and 'sweeplin'. */
export function startSweep(engine: GeneratorEngine, ctx: AudioContext, dest: AudioNode, lin = false): OscillatorNode {
  const type = lin ? 'sweeplin' : 'sweep';
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  scheduleSweep(osc, ctx, lin);
  osc.connect(dest);
  osc.start();
  engine.testOsc = osc;

  // Repeat the sweep each 9 s.
  engine.sweepTimer = setInterval(() => {
    if (engine.sourceType === 'test' && engine.testType === type && engine.testOsc) {
      try {
        const o = engine.testOsc as OscillatorNode;
        o.frequency.cancelScheduledValues(ctx.currentTime);
        scheduleSweep(o, ctx, lin);
      } catch (_) {}
    }
  }, SWEEP_REPEAT_MS);
  return osc;
}
