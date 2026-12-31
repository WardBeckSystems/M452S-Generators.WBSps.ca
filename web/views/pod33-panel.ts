/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The panel of a POD-33 reference tone module: its knobs, their silk-screened positions, and the layout of the panel.
 *
 * Why a separate file: the reference tone panel's data is one job. generators-view.ts draws it and handles the knobs.
 *
 * Used by: views/generators-view.ts.
 */

import type { Pod33Settings } from '../sources/generator-configs';
import type { StereoIdentity } from '../../../src/core/tone-identity';
import { tapeStore } from '../../../src/modules/masking-tape';
import type { Panel, PanelKnob } from '../../../src/modules/insert-rack';

/* The POD-33's reference tone module as a 400-series panel (user, 2026-12-07: "the frequency should be 2 knobs that select the
   frequency like a selector knob … level should be a stepped potentiometer … beep … and channel … all silk
   screened"; "look at the M464"). The panel has rotary switches with their positions silk-screened round them, as the
   M464's CUT switches. The L ONLY key is on a wire to its lamp, as the M464's IN rows. The settings are positions on
   the knobs; POD_KNOBS changes a position into the reference tone's settings and back. */
/** The settings of one reference tone. Why: a short name for the knob functions. */
export type PodSettings = Pod33Settings;
/** One rotary switch of the reference tone panel: its legends, its place, and the change between a position and the settings. Why: POD_KNOBS. */
export interface PodKnob { key: string; label: string; legends: string[]; at: [number, number]; diameter: number; cap: PanelKnob['cap']; small?: boolean;
  /** The position of a reference tone's settings. */ positionOf: (settings: PodSettings) => number; /** The settings that a position sets. */ set: (position: number, settings: PodSettings) => Partial<PodSettings> }
/** The FREQUENCY positions (hertz). Why: the legends and the settings of FREQUENCY L and R. */
const FREQUENCIES_HERTZ = [100, 400, 1000, 4000, 10000, 20000];
/** Gives a frequency legend ("1k"). Why: short legends round a knob. */
const frequencyLegend = (frequency: number) => (frequency >= 1000 ? `${frequency / 1000}k` : `${frequency}`);
/** The LEVEL positions (dBFS; −100 = OFF). Why: the stepped LEVEL knob. */
const LEVELS = [-100, -40, -24, -20, -18, -14, -12, 0];
/** The CHANNEL positions. Why: the CHANNEL knob. */
const CHANNEL_MODES = ['stereo', 'left', 'right', 'invert'] as const;
/**
 * The `BEEP` positions [beep, pulses per second, identity pattern]: steady, 1 … 4 beeps each second, 1, 2 and 10 PPS
 * (pulses per second), then the two identity patterns of XTM (Ward-Beck XTM console) issue 434: L1 (`ebu_stereo`: the left drops one time) and
 * L1R2 (`glits`: the left one time, the right two times). One of them, never two. Why: the BEEP knob.
 */
const BEEPS: [number, number, StereoIdentity][] = [[0, 0, 'none'], [1, 0, 'none'], [2, 0, 'none'], [3, 0, 'none'], [4, 0, 'none'], [0, 1, 'none'], [0, 2, 'none'], [0, 10, 'none'], [0, 0, 'ebu_stereo'], [0, 0, 'glits']];
/** The BEEP position of a setting: a pattern first (the Tap plays it and nothing else), then the pulses, then the beeps. */
const beepPosition = (settings: Pod33Settings): number => {
  const identity = settings.identity ?? 'none';
  const [beep, pulses] = identity !== 'none' ? [0, 0] : [settings.pps ? 0 : settings.beep ?? 0, settings.pps ?? 0];
  return Math.max(0, BEEPS.findIndex((position) => position[0] === beep && position[1] === pulses && position[2] === identity));
};
/** The reference tone panel's knobs. Why: the panel, the paint, the turn and the API (Application Programming Interface) card read them. */
export const POD_KNOBS: PodKnob[] = [
  { key: 'fl', label: 'FREQUENCY L', legends: ['OFF', ...FREQUENCIES_HERTZ.map(frequencyLegend)], at: [14, 118], diameter: 11, cap: 'black',
    positionOf: (settings) => (settings.freq ? FREQUENCIES_HERTZ.indexOf(settings.freq) + 1 : 0), set: (position, settings) => ({ freq: position ? FREQUENCIES_HERTZ[position - 1] : 0, freqR: position && settings.freqR ? settings.freqR : null }) },
  { key: 'fr', label: 'FREQUENCY R', legends: ['L', ...FREQUENCIES_HERTZ.map(frequencyLegend)], at: [39.54, 118], diameter: 11, cap: 'black',
    positionOf: (settings) => (settings.freqR && settings.freqR !== settings.freq ? FREQUENCIES_HERTZ.indexOf(settings.freqR) + 1 : 0), set: (position, settings) => ({ freqR: position && FREQUENCIES_HERTZ[position - 1] !== settings.freq ? FREQUENCIES_HERTZ[position - 1] : null }) },
  // LEVEL is the reference tone's on / off (user, 2026-12-08: "the red knob should be the on off switch"): OFF stops it, a level plays it.
  { key: 'lvl', label: 'LEVEL (dBFS)', legends: LEVELS.map((level) => (level <= -100 ? 'OFF' : `${level}`)), at: [26.77, 158], diameter: 13, cap: 'red',
    positionOf: (settings) => Math.max(0, LEVELS.indexOf(settings.levelDb)), set: (position) => ({ levelDb: LEVELS[position] }) },
  { key: 'ch', label: 'CHANNEL', legends: ['ST', 'L', 'R', 'Ø'], at: [14, 64], diameter: 11, cap: 'black',
    positionOf: (settings) => Math.max(0, CHANNEL_MODES.indexOf(settings.channelMode as typeof CHANNEL_MODES[number])), set: (position) => ({ channelMode: CHANNEL_MODES[position] }) },
  { key: 'beep', label: 'BEEP', legends: ['OFF', '1', '2', '3', '4', '1P', '2P', '10P', 'L1', 'L1R2'], at: [39.54, 64], diameter: 11, cap: 'black', small: true,
    positionOf: beepPosition, set: (position) => ({ beep: BEEPS[position][0], pps: BEEPS[position][1], identity: BEEPS[position][2] }) },
];
/** Gives the panel item of a reference tone knob. Why: panelHtml draws PanelKnob items. */
const knobOf = (podKnob: PodKnob): PanelKnob => ({
  kind: 'knob', key: podKnob.key, label: podKnob.label, at: podKnob.at, diameter: podKnob.diameter, cap: podKnob.cap, small: podKnob.small, minimum: 0, maximum: podKnob.legends.length - 1, step: 1,
  ticks: podKnob.legends.length, fmt: (position) => podKnob.legends[Math.round(position)] ?? '', scale: podKnob.legends.map((legend, position) => [position, legend] as [number, string]),
});
/** The height of the L ONLY row on the panel (millimetres). Why: the key, its wire, its lamp and its name are on one row. */
const LEFT_ONLY_ROW = 43;
/** The reference tone panel's layout (the M464's style). Why: panelHtml draws it in each reference tone module. */
export const POD_PANEL: Panel = {
  width: 53.54, top: 178, bottom: 34,
  items: [
    // The meter on top (the module's), then LEVEL, FREQUENCY, CHANNEL / BEEP, L ONLY (user, 2026-12-08).
    ...POD_KNOBS.map(knobOf),
    { kind: 'text', at: [26.77, 144.4], text: 'LEVEL (dBFS)', size: 2.3 },
    { kind: 'text', at: [26.77, 132], text: 'FREQUENCY Hz', size: 2.3 },
    { kind: 'text', at: [14, 106.6], text: 'L', size: 2.3 },
    { kind: 'text', at: [39.54, 106.6], text: 'R', size: 2.3 },
    // A small scope between FREQUENCY and CHANNEL / BEEP: the reference tone's own signal (user, 2026-12-08).
    { kind: 'html', key: 'scope', at: [26.77, 90.5], width: 47 },
    { kind: 'text', at: [14, 78], text: 'CHANNEL', size: 2.3 },
    { kind: 'text', at: [39.54, 78], text: 'BEEP', size: 2.3 },
    // L ONLY below BEEP (user, 2026-12-08: "this button should be below the beep button"), its lamp and name on its left.
    { kind: 'wire', from: [27, LEFT_ONLY_ROW], to: [39.54, LEFT_ONLY_ROW] },
    { kind: 'push', key: 'lonly', label: 'BEEP L ONLY', at: [39.54, LEFT_ONLY_ROW], diameter: 8.4, colour: 'black' },
    { kind: 'text', at: [14, LEFT_ONLY_ROW], text: 'L ONLY', size: 2.3 },
    { kind: 'led', label: 'BEEP L ONLY', at: [27, LEFT_ONLY_ROW], colour: 'red', when: ['lonly'] },
  ],
};
/** The masking tapes on the reference tone meters (`REF 1` … 4 until the user writes on them). Why: the user can name each reference tone. */
export const podTapes = tapeStore('xtm.pod33');
/** Gives a reference tone's panel settings: the knobs' positions and the L ONLY key. Why: panelHtml draws the panel at these settings. */
export const podSettings = (settings: PodSettings): Record<string, number | boolean> =>
  Object.fromEntries([...POD_KNOBS.map((podKnob) => [podKnob.key, podKnob.positionOf(settings)]), ['lonly', !!settings.beepLeft]]);
