/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * What the generators need from the app that hosts them.
 *
 * Why a separate file: nothing in this repo imports the host. The XTM's audio engine and Web Router fit these shapes
 * by structure. The host gives its audio-graph and autoplay helpers one time, with configureGenerators().
 *
 * Used by: index.ts (re-exports), the sources (the hooks), the views (GeneratorRouter).
 */
import type { Pod33Config, BitBuddyConfig } from './sources/generator-configs';

/** The fields of the audio engine that the browser generators read and write. Why: the generators drive the host's engine. */
export interface GeneratorEngine {
  ctx: AudioContext | null;
  sourceType: string;
  testType: string;
  testOsc: OscillatorNode | AudioBufferSourceNode | null;
  testGain: GainNode | null;
  toneCalDb: number;
  sweepTimer: any;
  onStatusChange: ((status: any) => void) | null;
  /** A live MXL flow feed. A generator replaces it (they cannot mix). */
  mxlFeed?: { stop(): void } | null;
  setupAudioGraph(sourceObj: any, isDirectNode?: boolean): void;
  stopCurrentSource(): void;
}

/** The router state that the generators' views change (in the XTM, the Web Router owns it). Why: the POD-33 and M452S state lives in the router. */
export interface GeneratorRouter {
  pod33Config: Pod33Config;
  /** The four rear AES outputs, each with its own frequency / level / channel (optional for older hosts). */
  pod33Outputs?: Pick<Pod33Config, 'freq' | 'freqR' | 'levelDb' | 'channelMode' | 'beep' | 'beepLeft' | 'pps'>[];
  /** The output that plays. */
  pod33Out?: number;
  setPod33Output?(n: number, patch: Partial<Pick<Pod33Config, 'freq' | 'freqR' | 'levelDb' | 'channelMode' | 'beep' | 'beepLeft' | 'pps'>>): void;
  /** Plays output n: the POD-33 sends it, and the POD-33 runs (optional for older hosts). */
  playPod33Output?(n: number): void;
  pod33Engaged: boolean;
  /** Each REF on or off by itself (optional for older hosts: then one REF plays at a time). */
  pod33On?: boolean[];
  setPod33Ref?(n: number, on: boolean): void;
  bitBuddyConfig: BitBuddyConfig;
  bitBuddyEngaged: boolean;
  readonly extRefLocked: boolean;
  onChange(cb: (router: any) => void): () => void;
  setPod33(on: boolean): void;
  setPod33Config(patch: Partial<Pod33Config>): void;
  setBitBuddy(on: boolean): void;
  setBitBuddyConfig(patch: Partial<BitBuddyConfig>): void;
  /** Loads the Bit Spitter's looped file (decoded PCM) into the host's players. */
  setBitBuddyFile?(name: string, l: Float32Array, r: Float32Array, rate: number): Promise<boolean>;
}

/** The host's helpers. Why: the generators need the host's summing bus and its autoplay rule. */
export interface GeneratorHooks {
  /** Builds (one time) and gives the host's summing bus that the generators feed. */
  ensureAudioGraph(engine: GeneratorEngine): GainNode | null;
  /** Resumes a suspended AudioContext, within the browser's autoplay rules. */
  resumeAudio(ctx: AudioContext | null | undefined): void;
}

/** The hooks in use: no bus until the host configures them. Why: the generators call the host through them. */
export const hooks: GeneratorHooks = {
  ensureAudioGraph: () => null,
  resumeAudio: (ctx) => { if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); },
};

/** Sets the host's hooks. The host calls it one time, before a generator starts. Why: the generators do not import the host. */
export function configureGenerators(h: Partial<GeneratorHooks>): void {
  Object.assign(hooks, h);
}
