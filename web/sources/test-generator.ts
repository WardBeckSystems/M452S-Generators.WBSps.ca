/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The built-in Test Generator source for tests and calibration ('sine1k', 'sine400', 'pink', 'sweep', 'sweeplin': linear, XTM (Ward-Beck XTM console) issue XTM.WBSps.ca#145).
 *
 * Why a separate file: the Test Generator is one source of the host's engine, apart from the POD-33 and the Bit
 * Spitter. Used by: index.ts (`testGen`), the XTM's audio engine.
 */

import type { GeneratorEngine } from '../host';
import { startSineTone } from '../dsp/sine';
import { startPinkNoise } from '../dsp/pink-noise';
import { startSweep } from '../dsp/sweep';
import { hooks } from '../host';
import { whenRunning } from './when-running';

/** Is true for a calibration tone (its level follows the tone calibration). Why: the start and `setToneCalibration`. */
const isCalTone = (type: string): boolean => type === 'sine1k' || type === 'sine400';

/**
 * Starts the Test Generator with `type`. It replaces the engine's source.
 *
 * Why: the host's test source. Before the first click, the start waits until the AudioContext runs (when-running.ts).
 */
export function startTestGenerator(engine: GeneratorEngine, type = 'sine1k'): void {
  hooks.resumeAudio(engine.audioContext);
  if (whenRunning(engine, 'test', () => startTestGenerator(engine, type))) return;
  engine.stopCurrentSource();
  engine.sourceType = 'test';
  engine.testType = type;

  const audioContext = engine.audioContext;
  if (!audioContext) return;
  engine.testGain = audioContext.createGain();
  const gainValue = isCalTone(type) ? Math.pow(10, engine.toneCalibrationDecibels / 20) : (type === 'pink' ? 0.35 : 0.5);
  engine.testGain.gain.value = gainValue;

  if (isCalTone(type)) {
    engine.testOsc = startSineTone(audioContext, engine.testGain, type === 'sine1k' ? 1000 : 400);
  } else if (type === 'pink') {
    engine.testOsc = startPinkNoise(audioContext, engine.testGain);
  } else if (type === 'sweep' || type === 'sweeplin') {
    engine.testOsc = startSweep(engine, audioContext, engine.testGain, type === 'sweeplin');
  }

  engine.setupAudioGraph(engine.testGain, true);
  if (engine.onStatusChange) engine.onStatusChange({ type: 'test', label: `Test Generator (${type})` });
}

/**
 * Sets the calibration level of the test tone (−24, −20, −18, −14, −12, −6, 0 dBFS), with a 50 millisecond ramp.
 *
 * Why: the host's tone calibration setting changes the level of a tone that plays.
 */
export function setToneCalibration(engine: GeneratorEngine, calibrationDecibels: number): void {
  engine.toneCalibrationDecibels = calibrationDecibels;
  if (engine.testGain && engine.audioContext && isCalTone(engine.testType)) {
    const linearGain = Math.pow(10, calibrationDecibels / 20);
    try {
      engine.testGain.gain.cancelScheduledValues(engine.audioContext.currentTime);
      engine.testGain.gain.linearRampToValueAtTime(linearGain, engine.audioContext.currentTime + 0.05);
    } catch (_) {
      engine.testGain.gain.value = linearGain;
    }
  }
}
