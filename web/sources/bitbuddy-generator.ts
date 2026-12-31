/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The ABB-1 Audio Bit Buddy / M452S Bit Spitter generator in the browser: the start, the stop, and its looped file.
 *
 * Why a separate file: the Bit Spitter is a different generator from the POD-33 (pod33-generator.ts). The two run at
 * the same time, each on its own nodes.
 *
 * Used by: pod33-generator.ts (re-exports it), views/bit-set-panel.ts (the file), the XTM's (Ward-Beck XTM console) audio engine (through
 * `pod33Gen` in index.ts).
 */

import type { GeneratorEngine } from '../host';
import { hooks } from '../host';
import { whenRunning } from './when-running';
import { SpitterSynthesizer } from './spitter-synth';
import { DEFAULT_BITBUDDY_SETTINGS, type BitBuddySettings } from './generator-configs';
import { updateGeneratorEngineStatus } from './generator-status';

/** The looped file that the Bit Spitter plays (pattern 'file'), decoded by the page. Why: the XTM `EXTRAS` `SOURCE` WAV (Waveform Audio File Format) / MP3. */
let spitterFile: { left: Float32Array; right: Float32Array; rate: number } | null = null;
/** Sets the looped file (null: none). Why: bit-set-panel.ts decodes a file and gives it here. */
export function setSpitterFile(file: { left: Float32Array; right: Float32Array; rate: number } | null): void { spitterFile = file; }

/**
 * Starts the ABB-1 Audio Bit Buddy / M452S Bit Spitter with `config`. It stops a Bit Spitter that plays, and leaves
 * the POD-33 as it is.
 *
 * Why: the Web Router starts the Bit Spitter when the M452S goes on. Before the first click, the start waits until the
 * AudioContext runs (when-running.ts).
 */
export function startBitBuddyGenerator(engine: GeneratorEngine, bitBuddySettings: BitBuddySettings = DEFAULT_BITBUDDY_SETTINGS): void {
  hooks.resumeAudio(engine.audioContext);
  if (whenRunning(engine, 'bitbuddy', () => startBitBuddyGenerator(engine, bitBuddySettings))) return;
  const bus = hooks.ensureAudioGraph(engine);
  const audioContext = engine.audioContext;
  if (!audioContext || !bus) return;

  // Stop the Bit Buddy node that plays. Do not stop the POD-33.
  stopBitBuddyGenerator(engine, false);
  if (engine.mxlFeed) { engine.mxlFeed.stop(); engine.mxlFeed = null; }

  engine.sourceType = 'test';
  engine.testType = `bitbuddy_${bitBuddySettings.pattern}`;

  // SpitterSynthesizer makes all of it (source, channel B, the line fault) sample by sample. The Tap runs the same code in
  // Rust.
  const synthesizer = new SpitterSynthesizer({
    pattern: bitBuddySettings.pattern, level: bitBuddySettings.level, tone: bitBuddySettings.tone, cycle: bitBuddySettings.cycle, invert: bitBuddySettings.invert,
    bOff: bitBuddySettings.bOff, muted: bitBuddySettings.ext, fault: bitBuddySettings.fault ?? 'clean', file: spitterFile,
  }, audioContext.sampleRate);
  const processor = audioContext.createScriptProcessor(2048, 0, 2);
  processor.onaudioprocess = (audioEvent) => {
    const leftChannel = audioEvent.outputBuffer.getChannelData(0), rightChannel = audioEvent.outputBuffer.getChannelData(1);
    for (let sampleIndex = 0; sampleIndex < leftChannel.length; sampleIndex++) { const [leftSample, rightSample] = synthesizer.next(); leftChannel[sampleIndex] = leftSample; rightChannel[sampleIndex] = rightSample; }
  };
  const merger = processor;
  const masterGain = audioContext.createGain();
  masterGain.gain.value = 0.5;
  const extras: AudioScheduledSourceNode[] = [];
  const sourceNode: OscillatorNode | AudioBufferSourceNode | null = null;
  merger.connect(masterGain);
  masterGain.connect(bus);

  (engine as any).bitBuddyNode = { source: sourceNode, extras, merger, masterGain, config: bitBuddySettings };
  if (!(engine as any).pod33Node) {
    (engine as any).testOsc = sourceNode;
    (engine as any).testGain = masterGain;
  }

  updateGeneratorEngineStatus(engine);
}

/**
 * Stops the Bit Spitter. The POD-33 continues. With `notify`, the status line changes.
 *
 * Why: the M452S goes off, and each new start (it stops the old nodes first).
 */
export function stopBitBuddyGenerator(engine: GeneratorEngine, notify = true): void {
  delete (engine as any)._pendingGen?.bitbuddy;
  const node = (engine as any).bitBuddyNode;
  if (node) {
    if (node.source) {
      try { node.source.stop(); } catch (_) {}
      try { node.source.disconnect(); } catch (_) {}
    }
    for (const extraNode of node.extras || []) {
      try { extraNode.stop(); } catch (_) {}
    }
    if (node.masterGain) {
      try { node.masterGain.disconnect(); } catch (_) {}
    }
    if (node.merger) {
      try { node.merger.onaudioprocess = null; node.merger.disconnect(); } catch (_) {}
    }
    (engine as any).bitBuddyNode = null;
  }
  if (notify) updateGeneratorEngineStatus(engine);
}
