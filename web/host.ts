/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * What the generators need from the app that hosts them.
 *
 * Why a separate file: nothing in this repository imports the host. The XTM's (Ward-Beck XTM console) audio engine and Web Router fit these shapes
 * by structure. The host gives its audio-graph and autoplay helpers one time, with configureGenerators().
 *
 * Used by: index.ts (re-exports), the sources (the hooks), the views (GeneratorRouter).
 */
import type { Pod33Settings, BitBuddySettings } from './sources/generator-configs';

/** The fields of the audio engine that the browser generators read and write. Why: the generators drive the host's engine. */
export interface GeneratorEngine {
  audioContext: AudioContext | null;
  sourceType: string;
  testType: string;
  testOsc: OscillatorNode | AudioBufferSourceNode | null;
  testGain: GainNode | null;
  toneCalibrationDecibels: number;
  sweepTimer: any;
  onStatusChange: ((status: any) => void) | null;
  /** A live MXL (Media eXchange Layer) flow feed. A generator replaces it (they cannot mix). */
  mxlFeed?: { stop(): void } | null;
  setupAudioGraph(sourceNode: any, isDirectNode?: boolean): void;
  stopCurrentSource(): void;
}

/** The router state that the generators' views change (in the XTM, the Web Router owns it). Why: the POD-33 and M452S state lives in the router. */
export interface GeneratorRouter {
  pod33Configuration: Pod33Settings;
  /** The four rear AES (Audio Engineering Society) outputs, each with its own frequency / level / channel (optional for older hosts). */
  pod33Outputs?: Pick<Pod33Settings, 'freq' | 'freqR' | 'levelDb' | 'channelMode' | 'beep' | 'beepLeft' | 'pps' | 'identity'>[];
  /** The output that plays. */
  pod33Out?: number;
  setPod33Output?(outputIndex: number, patch: Partial<Pick<Pod33Settings, 'freq' | 'freqR' | 'levelDb' | 'channelMode' | 'beep' | 'beepLeft' | 'pps' | 'identity'>>): void;
  /** Plays output `outputIndex`: the POD-33 sends it, and the POD-33 runs (optional for older hosts). */
  playPod33Output?(outputIndex: number): void;
  pod33Engaged: boolean;
  /** Each reference tone on or off by itself (optional for older hosts: then one reference tone plays at a time). */
  pod33On?: boolean[];
  setPod33Reference?(referenceIndex: number, on: boolean): void;
  bitBuddyConfiguration: BitBuddySettings;
  bitBuddyEngaged: boolean;
  readonly externalReferenceLocked: boolean;
  onChange(listener: (router: any) => void): () => void;
  setPod33(on: boolean): void;
  setPod33Configuration(patch: Partial<Pod33Settings>): void;
  setBitBuddy(on: boolean): void;
  setBitBuddyConfiguration(patch: Partial<BitBuddySettings>): void;
  /** Loads the Bit Spitter's looped file (decoded PCM (pulse-code modulation)) into the host's players. */
  setBitBuddyFile?(name: string, leftSamples: Float32Array, rightSamples: Float32Array, rate: number): Promise<boolean>;
}

/** The host's helpers. Why: the generators need the host's summing bus and its autoplay rule. */
export interface GeneratorHooks {
  /** Builds (one time) and gives the host's summing bus that the generators feed. */
  ensureAudioGraph(engine: GeneratorEngine): GainNode | null;
  /** Resumes a suspended AudioContext, within the browser's autoplay rules. */
  resumeAudio(audioContext: AudioContext | null | undefined): void;
}

/** The hooks in use: no bus until the host configures them. Why: the generators call the host through them. */
export const hooks: GeneratorHooks = {
  ensureAudioGraph: () => null,
  resumeAudio: (audioContext) => { if (audioContext && audioContext.state === 'suspended') audioContext.resume().catch(() => {}); },
};

/** Sets the host's hooks. The host calls it one time, before a generator starts. Why: the generators do not import the host. */
export function configureGenerators(hookPatch: Partial<GeneratorHooks>): void {
  Object.assign(hooks, hookPatch);
}
