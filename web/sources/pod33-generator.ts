/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The WBS (Ward-Beck Systems) POD-33 digital audio reference and precision tone generator in the browser: the start and the stop.
 *
 * - POD-33: a reference sine (100 hertz … 20 kHz, or a split left / right), digital silence, calibrated output levels
 *   (0 … −60 dBFS), and channel routing: stereo, left, right, or inverted phase (Ø 180°). `BEEP` and `PPS` (pulses per second) gate it on the
 *   UTC (Coordinated Universal Time) second.
 * - The POD-33 and the M452S Bit Spitter (bitbuddy-generator.ts) run at the same time ("Dual Flow Spitting"). Each makes
 *   its own MXL (Media eXchange Layer) / audio flow: POD-33 wbs-flow-ref-tone, Bit Spitter wbs-flow-bit-spitter.
 *
 * Why a separate file: the POD-33 is one generator. The file also re-exports the Bit Spitter and the settings, so that
 * `pod33Gen` (index.ts) keeps its old API (Application Programming Interface).
 *
 * Used by: index.ts (`pod33Gen`), the XTM's (Ward-Beck XTM console) audio engine.
 */

import type { GeneratorEngine } from '../host';
import { hooks } from '../host';
import { whenRunning } from './when-running';
import { DEFAULT_POD33_SETTINGS, type Pod33Settings } from './generator-configs';
import { updateGeneratorEngineStatus } from './generator-status';

export { DEFAULT_POD33_SETTINGS, DEFAULT_BITBUDDY_SETTINGS, type Pod33Settings, type BitBuddySettings } from './generator-configs';
export { setSpitterFile, startBitBuddyGenerator, stopBitBuddyGenerator } from './bitbuddy-generator';

/**
 * Starts the POD-33 tone with `config`. It stops a POD-33 that plays, and leaves the Bit Spitter as it is.
 *
 * Why: the Web Router starts the POD-33 when a reference tone plays. Before the first click, the start waits until the
 * AudioContext runs (when-running.ts).
 */
export function startPod33Generator(engine: GeneratorEngine, pod33Settings: Pod33Settings = DEFAULT_POD33_SETTINGS): void {
  hooks.resumeAudio(engine.audioContext);
  if (whenRunning(engine, 'pod33', () => startPod33Generator(engine, pod33Settings))) return;
  const bus = hooks.ensureAudioGraph(engine);
  const audioContext = engine.audioContext;
  if (!audioContext || !bus) return;

  // Stop the POD-33 node that plays. Do not stop the Bit Buddy.
  stopPod33Generator(engine, false);
  // A generator replaces an MXL flow feed (it cannot mix with it).
  if (engine.mxlFeed) { engine.mxlFeed.stop(); engine.mxlFeed = null; }

  engine.sourceType = 'test';
  engine.testType = `pod33_${pod33Settings.freq}_${pod33Settings.levelDb}_${pod33Settings.channelMode}`;

  const linearGain = pod33Settings.levelDb <= -90 ? 0.0 : Math.pow(10, pod33Settings.levelDb / 20);

  if (pod33Settings.freq > 0 && linearGain > 0) {
    const osc = audioContext.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = pod33Settings.freq;

    const merger = audioContext.createChannelMerger(2);
    const leftGain = audioContext.createGain();
    const rightGain = audioContext.createGain();

    const leftMultiplier = pod33Settings.channelMode === 'right' ? 0.0 : linearGain;
    let rightMultiplier = linearGain;
    if (pod33Settings.channelMode === 'left') {
      rightMultiplier = 0.0;
    } else if (pod33Settings.channelMode === 'invert') {
      rightMultiplier = -linearGain; // Exactly 180° out of phase.
    }

    leftGain.gain.value = leftMultiplier;
    rightGain.gain.value = rightMultiplier;

    osc.connect(leftGain);
    leftGain.connect(merger, 0, 0);

    // Split tone: the right channel has its own oscillator.
    let rightOscillator: OscillatorNode | null = null;
    if (pod33Settings.freqR && pod33Settings.freqR !== pod33Settings.freq) {
      rightOscillator = audioContext.createOscillator();
      rightOscillator.type = 'sine';
      rightOscillator.frequency.value = pod33Settings.freqR;
      rightOscillator.connect(rightGain);
      rightOscillator.start();
    } else osc.connect(rightGain);
    rightGain.connect(merger, 0, 1);

    const outGain = audioContext.createGain();
    outGain.gain.value = 1.0;
    merger.connect(outGain);

    // Beep: the tone is on for half of each 1/n s, on both channels or on the left only.
    let beepOsc: OscillatorNode | null = null;
    if (pod33Settings.beep && pod33Settings.beep > 0) {
      beepOsc = audioContext.createOscillator();
      beepOsc.type = 'square';
      beepOsc.frequency.value = pod33Settings.beep;
      const depth = audioContext.createGain();
      depth.gain.value = 0.5;
      beepOsc.connect(depth);
      // On the clock: the square starts high at the next UTC second (silent until then), as the Tap counts it.
      const startAt = audioContext.currentTime + (1000 - (Date.now() % 1000)) / 1000;
      for (const gateGain of pod33Settings.beepLeft ? [leftGain] : [leftGain, rightGain]) {
        const gate = audioContext.createGain();
        gate.gain.value = 0;
        gate.gain.setValueAtTime(0.5, startAt); // 0.5 ± 0.5 = on / off.
        depth.connect(gate.gain);
        // Send the channel through its gate.
        gateGain.disconnect();
        gateGain.connect(gate);
        gate.connect(merger, 0, gateGain === leftGain ? 0 : 1);
      }
      beepOsc.start(startAt);
    }
    outGain.connect(bus);

    osc.start();

    (engine as any).pod33Node = { osc, oscR: rightOscillator, beepOsc, leftGain, rightGain, merger, outGain, config: pod33Settings };
    (engine as any).testOsc = osc;
    (engine as any).testGain = merger;
  } else {
    // Calibrated digital silence.
    const silenceGain = audioContext.createGain();
    silenceGain.gain.value = 0.0;
    silenceGain.connect(bus);
    (engine as any).pod33Node = { outGain: silenceGain, config: pod33Settings };
  }

  updateGeneratorEngineStatus(engine);
}

/**
 * Stops the POD-33 tone. The Bit Spitter continues. With `notify`, the status line changes.
 *
 * Why: a reference tone that stops, and each new start (it stops the old nodes first).
 */
export function stopPod33Generator(engine: GeneratorEngine, notify = true): void {
  delete (engine as any)._pendingGen?.pod33;
  const node = (engine as any).pod33Node;
  if (node) {
    if (node.osc) {
      try { node.osc.stop(); } catch (_) {}
      try { node.osc.disconnect(); } catch (_) {}
    }
    if (node.beepOsc) {
      try { node.beepOsc.stop(); } catch (_) {}
    }
    if (node.oscR) {
      try { node.oscR.stop(); } catch (_) {}
      try { node.oscR.disconnect(); } catch (_) {}
    }
    if (node.outGain) {
      try { node.outGain.disconnect(); } catch (_) {}
    }
    (engine as any).pod33Node = null;
  }
  if ((engine as any).testOsc === node?.osc) {
    (engine as any).testOsc = null;
  }
  if (notify) updateGeneratorEngineStatus(engine);
}
