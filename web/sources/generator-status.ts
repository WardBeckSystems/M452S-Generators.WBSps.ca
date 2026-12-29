/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The status line of the browser generators: what the POD-33 and the M452S Bit Spitter play now.
 *
 * Why a separate file: both generators (pod33-generator.ts, bitbuddy-generator.ts) call it after each start and stop.
 *
 * Used by: pod33-generator.ts, bitbuddy-generator.ts.
 */

import type { GeneratorEngine } from '../host';
import { DEFAULT_POD33_SETTINGS, DEFAULT_BITBUDDY_SETTINGS } from './generator-configs';

/**
 * Tells the engine's status listener what plays now: the POD-33, the Bit Spitter, or both.
 *
 * Why: the host shows one status line for the browser generators.
 */
export function updateGeneratorEngineStatus(engine: GeneratorEngine): void {
  const hasPod33 = !!(engine as any).pod33Node;
  const hasBitBuddy = !!(engine as any).bitBuddyNode;

  if (hasPod33 && hasBitBuddy) {
    engine.sourceType = 'test';
    engine.onStatusChange?.({
      type: 'test',
      label: `POD-33 Tone & M452S Bit Spitter (Dual Concurrent Flows Active)`
    });
  } else if (hasPod33) {
    engine.sourceType = 'test';
    const pod33Settings = (engine as any).pod33Node?.config || DEFAULT_POD33_SETTINGS;
    engine.onStatusChange?.({
      type: 'test',
      label: `POD-33 Tone (${pod33Settings.freq}Hz @ ${pod33Settings.levelDb}dBFS ${pod33Settings.channelMode.toUpperCase()})`
    });
  } else if (hasBitBuddy) {
    engine.sourceType = 'test';
    const bitBuddySettings = (engine as any).bitBuddyNode?.config || DEFAULT_BITBUDDY_SETTINGS;
    engine.onStatusChange?.({
      type: 'test',
      label: `M452S Bit Spitter (${bitBuddySettings.pattern.toUpperCase()} · ${bitBuddySettings.proMode ? 'PRO' : 'CONS'})`
    });
  }
}
