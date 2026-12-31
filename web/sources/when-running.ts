/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The wait for a running AudioContext before a generator starts.
 *
 * Why a separate file: each generator (test, POD-33, Bit Spitter) uses the same wait. Used by:
 * sources/test-generator.ts, sources/pod33-generator.ts, sources/bitbuddy-generator.ts.
 */
import type { GeneratorEngine } from '../host';

/**
 * Keeps a start for later when the AudioContext is not running. Gives true when it kept the start.
 *
 * Why: a generator can be asked for before the first click. Then the context is still suspended, and an oscillator
 * on it makes the browser warn ("AudioContext was not allowed to start"). The start runs when the context runs; the
 * last request for each `key` wins.
 */
export function whenRunning(engine: GeneratorEngine, key: string, start: () => void): boolean {
  const audioContext = engine.audioContext;
  if (!audioContext || audioContext.state === 'running') return false;
  const pending = ((engine as any)._pendingGen ??= {}) as Record<string, () => void>;
  const first = !Object.keys(pending).length;
  pending[key] = start;
  if (first) {
    const go = () => {
      if (audioContext.state !== 'running') return;
      audioContext.removeEventListener('statechange', go);
      const todo = Object.values(pending);
      for (const pendingKey of Object.keys(pending)) delete pending[pendingKey];
      for (const pendingStart of todo) pendingStart();
    };
    audioContext.addEventListener('statechange', go);
  }
  return true;
}

