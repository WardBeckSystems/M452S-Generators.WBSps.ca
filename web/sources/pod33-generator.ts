/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The WBS POD-33 digital audio reference and precision tone generator in the browser: the start and the stop.
 *
 * - POD-33: a reference sine (100 Hz … 20 kHz, or a split left / right), digital silence, calibrated output levels
 *   (0 … −60 dBFS), and channel routing: stereo, left, right, or inverted phase (Ø 180°). BEEP and PPS gate it on the
 *   UTC second.
 * - The POD-33 and the ABS-1 Bit Spitter (bitbuddy-generator.ts) run at the same time ("Dual Flow Spitting"). Each makes
 *   its own MXL / audio flow: POD-33 wbs-flow-ref-tone, Bit Spitter wbs-flow-bit-spitter.
 *
 * Why a separate file: the POD-33 is one generator. The file also re-exports the Bit Spitter and the settings, so that
 * `pod33Gen` (index.ts) keeps its old API.
 *
 * Used by: index.ts (`pod33Gen`), the XTM's audio engine.
 */

import type { GeneratorEngine } from '../host';
import { hooks } from '../host';
import { whenRunning } from './when-running';
import { DEFAULT_POD33_CONFIG, type Pod33Config } from './generator-configs';
import { updateGeneratorEngineStatus } from './generator-status';

export { DEFAULT_POD33_CONFIG, DEFAULT_BITBUDDY_CONFIG, type Pod33Config, type BitBuddyConfig } from './generator-configs';
export { setSpitterFile, startBitBuddyGenerator, stopBitBuddyGenerator } from './bitbuddy-generator';

/**
 * Starts the POD-33 tone with `config`. It stops a POD-33 that plays, and leaves the Bit Spitter as it is.
 *
 * Why: the Web Router starts the POD-33 when a REF plays. Before the first click, the start waits until the
 * AudioContext runs (when-running.ts).
 */
export function startPod33Generator(engine: GeneratorEngine, config: Pod33Config = DEFAULT_POD33_CONFIG): void {
  hooks.resumeAudio(engine.ctx);
  if (whenRunning(engine, 'pod33', () => startPod33Generator(engine, config))) return;
  const bus = hooks.ensureAudioGraph(engine);
  const ctx = engine.ctx;
  if (!ctx || !bus) return;

  // Stop the POD-33 node that plays. Do not stop the Bit Buddy.
  stopPod33Generator(engine, false);
  // A generator replaces an MXL flow feed (it cannot mix with it).
  if (engine.mxlFeed) { engine.mxlFeed.stop(); engine.mxlFeed = null; }

  engine.sourceType = 'test';
  engine.testType = `pod33_${config.freq}_${config.levelDb}_${config.channelMode}`;

  const lin = config.levelDb <= -90 ? 0.0 : Math.pow(10, config.levelDb / 20);

  if (config.freq > 0 && lin > 0) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = config.freq;

    const merger = ctx.createChannelMerger(2);
    const leftGain = ctx.createGain();
    const rightGain = ctx.createGain();

    const leftMul = config.channelMode === 'right' ? 0.0 : lin;
    let rightMul = lin;
    if (config.channelMode === 'left') {
      rightMul = 0.0;
    } else if (config.channelMode === 'invert') {
      rightMul = -lin; // Exactly 180° out of phase.
    }

    leftGain.gain.value = leftMul;
    rightGain.gain.value = rightMul;

    osc.connect(leftGain);
    leftGain.connect(merger, 0, 0);

    // Split tone: the right channel has its own oscillator.
    let oscR: OscillatorNode | null = null;
    if (config.freqR && config.freqR !== config.freq) {
      oscR = ctx.createOscillator();
      oscR.type = 'sine';
      oscR.frequency.value = config.freqR;
      oscR.connect(rightGain);
      oscR.start();
    } else osc.connect(rightGain);
    rightGain.connect(merger, 0, 1);

    const outGain = ctx.createGain();
    outGain.gain.value = 1.0;
    merger.connect(outGain);

    // Beep: the tone is on for half of each 1/n s, on both channels or on the left only.
    let beepOsc: OscillatorNode | null = null;
    if (config.beep && config.beep > 0) {
      beepOsc = ctx.createOscillator();
      beepOsc.type = 'square';
      beepOsc.frequency.value = config.beep;
      const depth = ctx.createGain();
      depth.gain.value = 0.5;
      beepOsc.connect(depth);
      // On the clock: the square starts high at the next UTC second (silent until then), as the Tap counts it.
      const startAt = ctx.currentTime + (1000 - (Date.now() % 1000)) / 1000;
      for (const g of config.beepLeft ? [leftGain] : [leftGain, rightGain]) {
        const gate = ctx.createGain();
        gate.gain.value = 0;
        gate.gain.setValueAtTime(0.5, startAt); // 0.5 ± 0.5 = on / off.
        depth.connect(gate.gain);
        // Send the channel through its gate.
        g.disconnect();
        g.connect(gate);
        gate.connect(merger, 0, g === leftGain ? 0 : 1);
      }
      beepOsc.start(startAt);
    }
    outGain.connect(bus);

    osc.start();

    (engine as any).pod33Node = { osc, oscR, beepOsc, leftGain, rightGain, merger, outGain, config };
    (engine as any).testOsc = osc;
    (engine as any).testGain = merger;
  } else {
    // Calibrated digital silence.
    const silenceGain = ctx.createGain();
    silenceGain.gain.value = 0.0;
    silenceGain.connect(bus);
    (engine as any).pod33Node = { outGain: silenceGain, config };
  }

  updateGeneratorEngineStatus(engine);
}

/**
 * Stops the POD-33 tone. The Bit Spitter continues. With `notify`, the status line changes.
 *
 * Why: a REF that stops, and each new start (it stops the old nodes first).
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
