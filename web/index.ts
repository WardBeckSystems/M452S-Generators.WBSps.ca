/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * Ward-Beck Generators, the browser side: the POD-33, the ABB-1 / M452S Bit Spitter, the test tones and the generator
 * views (`REF TONES`, `SPITTERS`, `ARPEGGIO`).
 *
 * Why: the user asked for every test-signal generator in one place, for the XTM (Ward-Beck XTM console) and the Tap. This file is the entry:
 * the XTM imports only from here.
 *
 * Used by: the XTM's src/app.ts (GeneratorsView) and src/audio/audio-engine.ts (testGen, pod33Gen, configureGenerators).
 */
export { configureGenerators, hooks } from './host';
export type { GeneratorEngine, GeneratorRouter, GeneratorHooks } from './host';
export * as testGen from './sources/test-generator';
export * as pod33Gen from './sources/pod33-generator';
export type { Pod33Settings, BitBuddySettings } from './sources/pod33-generator';
export { DEFAULT_POD33_SETTINGS, DEFAULT_BITBUDDY_SETTINGS } from './sources/pod33-generator';
export { GeneratorsView } from './views/generators-view';
export { BitSetPanel } from './views/bit-set-panel';
export { BitSpitterSetPanel, SPITTER_SIZES } from './views/bit-spitter-set-panel';
