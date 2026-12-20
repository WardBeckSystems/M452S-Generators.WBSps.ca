/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * Test tones: a sine at a fixed frequency (the 1 kHz and 400 hertz alignment tones).
 *
 * Why a separate file: each test-tone source of test-generator.ts is one file in dsp/. Used by:
 * sources/test-generator.ts.
 */

/** Starts a sine at `frequencyHertz` into `destination` and gives the oscillator. Why: the Test Generator's 'sine1k' and 'sine400'. */
export function startSineTone(audioContext: AudioContext, destination: AudioNode, frequencyHertz: number): OscillatorNode {
  const osc = audioContext.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequencyHertz, audioContext.currentTime);
  osc.connect(destination);
  osc.start();
  return osc;
}
