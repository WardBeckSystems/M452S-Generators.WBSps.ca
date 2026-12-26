/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * M446 McCURDY OT157, the multi-frequency oscillator, after the user's data sheet (2026-12-20, plan section 10): the
 * tall black module with white silk-screen, at the end of the reference tones rack (TONES).
 *
 *   RANGE           the white-skirted knob at the top: ×10, ×100, ×1K.
 *   FREQUENCY       the dial, 2 … 20 (3, 4, 5, 10, 15 printed between). The frequency is the dial times the range:
 *                   20 hertz … 20 kilohertz. The dial turns smoothly, on a log scale as printed.
 *   OUTPUT LEVEL    a stepped switch: −50, −40, −30, −20, −10, 0, +4, +8, +14, +18 dBu (decibels relative to 0.775 volt), as
 *                   printed (20, 30, 50 on the left, 0 … +18 on the right). 0 dBu is −18 dBFS (decibels relative to
 *                   full scale), the console's line-up: +18 dBu is full scale.
 *   TRIM            a small white knob: ±1 decibel, fine.
 *   ON / OFF        the toggle: the tone plays or stops.
 *   the meter       the small edgewise meter with its white window: the level the oscillator sends, in dBu, measured
 *                   from its own output.
 *   OT157 and the McCurdy "m" badge at the foot (the McCurdy model as homage; the Ward-Beck number in the top).
 *
 * How it works: a sine from the TONES rack's own tone source (../dsp/sine.ts startSineTone), at the frequency and level
 * of the panel, played on this computer's output through its own AudioContext (made by the first ON, the browser's rule
 * for sound). With an Audio Tap, the panel also sets the Tap's own oscillator (POST /api/mxl/ot157, apps/mxl ot157.rs),
 * so the tone is the flow wbs-flow-ot157 for the router and the meters. Without a Tap (or with one that is older or
 * refuses test signals) it plays on this computer only.
 *
 * The panel stays in this browser; ON does not. After a reload the computer's output is silent until the toggle is
 * pushed; a Tap flow that is still on shows as ON, and the toggle stops it.
 *
 * Why a separate file: the face loads only when the reference tones rack is built (import() from generators-view.ts), so it
 * stays out of the launch JavaScript. Used by: generators-view.ts.
 */

import { startSineTone } from '../dsp/sine';
import { shownFrames } from '../../../src/modules/visible-loop';
import { knobDefinitions, pointerKnob, setKnob, bindKnobs, letterBadge, pointAround, knobAngle } from '../../../src/views/xtm/controls/mccurdy-panel-parts';
import { tapBase } from '../../../src/core/tap-base';
import './ot157.css';
import { escapeMarkup } from '../../../src/core/escape-markup';

/** The RANGE positions: the multiplier of the dial and the legend. */
const RANGES: [number, string][] = [[10, '\u00d710'], [100, '\u00d7100'], [1000, '\u00d71K']];
/** The sweep of the RANGE knob, in degrees (its three positions at −45°, 0°, +45°). */
const RANGE_SWEEP = 90;
/** The dial's ends. */
const DIAL_LOWEST = 2, DIAL_HIGHEST = 20;
/** The dial's printed numbers. */
const DIAL_LEGENDS = [2, 3, 4, 5, 10, 15, 20];
/** The OUTPUT LEVEL positions, dBu; and which are printed (as the sheet: 20, 30, 50 and 0, +4, +8, +14, +18). */
const LEVELS = [-50, -40, -30, -20, -10, 0, 4, 8, 14, 18];
const PRINTED_LEVELS = new Set([-50, -30, -20, -10, 0, 4, 8, 14, 18]);
/** The TRIM's range, ± decibels. */
const TRIM_RANGE = 1;
/** dBFS at 0 dBu: the console's line-up. */
const ZERO_DBU_AT_DBFS = -18;
/** The edgewise meter's scale, dBu, bottom to top. */
const METER_LOWEST = -20, METER_HIGHEST = 20;
/** The meter's window: its left, top, width and height in the face's units. */
const WINDOW = { left: 96, top: 318, width: 40, height: 96 };
/** The localStorage key of the panel. */
const KEY = 'xtm.mccurdy.m446';

/** The panel as it is set. `dial` is the dial's place 0 … 1. */
interface Panel { range: number; dial: number; level: number; trim: number }

/** Reads the panel, or 1 kHz at 0 dBu (the dial at 10, ×100). */
const loadPanel = (): Panel => {
  const defaults: Panel = { range: 1, dial: dialTravel(10), level: LEVELS.indexOf(0), trim: 0 };
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return defaults; }
};

/** Gives the dial's place (0 … 1) of a dial number, on the printed log scale. */
function dialTravel(number: number): number { return Math.log(number / DIAL_LOWEST) / Math.log(DIAL_HIGHEST / DIAL_LOWEST); }
/** Gives the dial number at a place. */
const dialNumber = (travel: number): number => DIAL_LOWEST * Math.pow(DIAL_HIGHEST / DIAL_LOWEST, travel);

/** Gives the frequency of the panel, in hertz. */
const frequencyOf = (panel: Panel): number => dialNumber(panel.dial) * RANGES[panel.range]![0];
/** Gives the level the panel sends, dBu. */
const levelOf = (panel: Panel): number => LEVELS[panel.level]! + panel.trim;
/** Gives a frequency as text: 1 kilohertz, 440 hertz. */
const frequencyText = (hertz: number): string => (hertz >= 1000 ? `${(hertz / 1000).toFixed(hertz >= 10000 ? 1 : 2)} kHz` : `${Math.round(hertz)} Hz`);
/** Gives a level as text: +4 dBu. */
const levelText = (dbu: number): string => `${dbu > 0 ? '+' : dbu < 0 ? '\u2212' : ''}${Math.abs(dbu).toFixed(Number.isInteger(dbu) ? 0 : 1)} dBu`;

/** The oscillator's audio: a context, the sine, its gain and the meter's analyser, made at the first ON. */
class Oscillator {
  private context: AudioContext | null = null;
  private sine: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private samples = new Float32Array(1024);
  on = false;

  /** Plays or stops the tone at `panel`. The context is made here, from a click. */
  set(on: boolean, panel: Panel): void {
    this.on = on;
    if (on && !this.context) {
      try { this.context = new AudioContext({ latencyHint: 'interactive' }); } catch { this.on = false; return; }
      this.gain = this.context.createGain();
      this.gain.gain.value = 0;
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 1024;
      this.gain.connect(this.analyser).connect(this.context.destination);
      this.sine = startSineTone(this.context, this.gain, frequencyOf(panel));
    }
    if (on) void this.context?.resume().catch(() => {});
    this.apply(panel);
  }

  /** Sets the frequency and the level from the panel, smoothly (no clicks). */
  apply(panel: Panel): void {
    if (!this.context || !this.sine || !this.gain) return;
    const now = this.context.currentTime;
    this.sine.frequency.setTargetAtTime(frequencyOf(panel), now, 0.01);
    const linear = this.on ? Math.pow(10, (levelOf(panel) + ZERO_DBU_AT_DBFS) / 20) : 0;
    this.gain.gain.setTargetAtTime(linear, now, 0.015);
  }

  /** Gives the level it sends now, dBu, from its output's peak (a sine's peak level), or −Infinity. */
  sentDbu(): number {
    if (!this.analyser || !this.on) return -Infinity;
    this.analyser.getFloatTimeDomainData(this.samples);
    let peak = 0;
    for (const sample of this.samples) { const magnitude = Math.abs(sample); if (magnitude > peak) peak = magnitude; }
    return peak > 1e-6 ? 20 * Math.log10(peak) - ZERO_DBU_AT_DBFS : -Infinity;
  }
}

/** The Tap's route for its oscillator flow. */
const TAP_ROUTE = `${tapBase()}/api/mxl/ot157`;
/** The wait before a change of the panel goes to the Tap, milliseconds: a turned knob sends its last place only. */
const TAP_WAIT_MILLISECONDS = 80;

/** What the panel asks of the Tap's oscillator: the wire names of POST /api/mxl/ot157. */
interface TapRequest { on?: boolean; 'freq': number; 'level_db': number }

/** Sends the panel to the Tap (or with no request reads it). Gives whether the Tap's flow is on; null with no Tap, or a
 * refusal. Why: the face shows where the tone plays. */
const askTap = async (request?: TapRequest): Promise<boolean | null> => {
  try {
    const response = await fetch(TAP_ROUTE, request
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) }
      : undefined);
    if (!response.ok) return null;
    const answer = await response.json() as { on?: unknown };
    return typeof answer.on === 'boolean' ? answer.on : null;
  } catch { return null; }
};

/** White silk-screen text. */
const silk = (left: number, top: number, words: string, size = 9, anchor = 'middle') =>
  `<text x="${left}" y="${top}" text-anchor="${anchor}" font-size="${size}" class="mc-silk">${escapeMarkup(words)}</text>`;
/** A panel screw. */
const screw = (left: number, top: number) => `<g aria-hidden="true"><circle cx="${left}" cy="${top}" r="6" fill="#c9ccd0" stroke="#5c6065"/><path d="M${left - 4} ${top}H${left + 4}" stroke="#4a4d52" stroke-width="1.4"/></g>`;

/** Gives the SVG (Scalable Vector Graphics) of the OT157's face. */
function faceSvg(): string {
  const rangeLegends = RANGES.map(([, legend], rangeIndex) => {
    const [left, top] = pointAround(80, 74, 34, knobAngle(rangeIndex / (RANGES.length - 1), RANGE_SWEEP));
    return silk(left, top + 3, legend, 9);
  }).join('');
  const dialLegends = DIAL_LEGENDS.map((number) => {
    const [left, top] = pointAround(80, 150, 34, knobAngle(dialTravel(number)));
    return silk(left, top + 3.5, String(number), 9);
  }).join('');
  const levelLegends = LEVELS.map((level, levelIndex) => {
    if (!PRINTED_LEVELS.has(level)) return '';
    const [left, top] = pointAround(80, 252, 34, knobAngle(levelIndex / (LEVELS.length - 1)));
    return silk(left, top + 3.5, level > 0 ? `+${level}` : String(Math.abs(level)), 8.5);
  }).join('');
  const meterMarks = [-20, -10, 0, 10, 20].map((dbu) => {
    const top = meterTop(dbu);
    return `<path d="M${WINDOW.left + 2} ${top}H${WINDOW.left + 11}" stroke="#222" stroke-width="1"/><text x="${WINDOW.left + 14}" y="${top + 2.6}" font-size="7" class="mc-meter-text">${dbu > 0 ? `+${dbu}` : dbu}</text>`;
  }).join('');
  return `<svg class="mc-ot-face" viewBox="0 0 160 520" preserveAspectRatio="xMidYMid meet" role="group" aria-label="McCurdy OT157 front">
    ${knobDefinitions('mc446')}
    <defs><linearGradient id="mc446-glass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#d9dcd6"/><stop offset="0.5" stop-color="#fbfbf7"/><stop offset="1" stop-color="#cfd2cc"/></linearGradient></defs>
    ${screw(80, 12)}
    ${rangeLegends}
    ${pointerKnob('mc446', 'range', 'RANGE', 80, 74, 20, 'white')}
    ${dialLegends}
    ${pointerKnob('mc446', 'frequency', 'FREQUENCY', 80, 150, 21, 'black')}
    ${silk(80, 198, 'FREQUENCY', 10)}
    <path d="M14 205H146" stroke="#f2f2ee" stroke-width="1.6"/>
    ${levelLegends}
    ${pointerKnob('mc446', 'level', 'OUTPUT LEVEL', 80, 252, 21, 'white')}
    ${silk(80, 300, 'OUTPUT  LEVEL', 10)}
    ${pointerKnob('mc446', 'trim', 'TRIM', 46, 334, 12, 'white')}
    ${silk(46, 360, 'TRIM', 9)}
    <g class="mc-ot-toggle" data-mc-toggle role="switch" tabindex="0" aria-label="ON / OFF" aria-checked="false" style="cursor:pointer">
      <rect x="22" y="364" width="48" height="58" fill="transparent"/>
      ${silk(46, 376, 'ON', 8)}
      <circle cx="46" cy="393" r="8" fill="#b9bcc0" stroke="#55585c"/>
      <circle cx="46" cy="393" r="4.4" fill="#2a2b2e"/>
      <path class="mc-ot-bat" d="M46 393L46 381" stroke="#e6e7ea" stroke-width="3.4" stroke-linecap="round"/>
      ${silk(46, 418, 'OFF', 8)}
    </g>
    <rect x="${WINDOW.left - 3}" y="${WINDOW.top - 3}" width="${WINDOW.width + 6}" height="${WINDOW.height + 6}" rx="3" fill="#2a2a2c" stroke="#6b6b6e"/>
    <rect x="${WINDOW.left}" y="${WINDOW.top}" width="${WINDOW.width}" height="${WINDOW.height}" rx="2" fill="url(#mc446-glass)"/>
    ${meterMarks}
    <path class="mc-ot-needle" data-mc-needle d="M${WINDOW.left + 1} 0H${WINDOW.left + WINDOW.width - 1}" stroke="#111" stroke-width="2.2" transform="translate(0 ${meterTop(METER_LOWEST)})"/>
    ${silk(52, 472, 'OT157', 11)}
    ${letterBadge(110, 468, 36, '#ffffff', '#111111')}
    ${screw(80, 506)}
  </svg>`;
}

/** Gives the height in the window of a level, dBu. */
function meterTop(dbu: number): number {
  const travel = (Math.max(METER_LOWEST, Math.min(METER_HIGHEST, dbu)) - METER_LOWEST) / (METER_HIGHEST - METER_LOWEST);
  return Math.round((WINDOW.top + WINDOW.height - 6 - travel * (WINDOW.height - 12)) * 10) / 10;
}

/** Puts the M446 at the end of the reference tones bay and starts it. Why: generators-view.ts calls it once, after its build. */
export function mountOt157(bay: HTMLElement): void {
  bay.insertAdjacentHTML('beforeend', `<section class="wbs-mod mc-ot157" data-mc-model="M446" aria-label="M446 McCURDY OT157 multi-frequency oscillator" title="M446 McCURDY OT157: RANGE × FREQUENCY = 20 Hz … 20 kHz; OUTPUT LEVEL −50 … +18 dBu (0 dBu = −18 dBFS), TRIM ±1 dB; ON / OFF plays it on this computer, and in the Tap flow wbs-flow-ot157">
    <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span data-homage="OT157">M446</span></div>
    <div class="mc-ot-well">${faceSvg()}</div>
    <div class="wbs-mod-does">OSCILLATOR</div>
  </section>`);
  const section = bay.lastElementChild as HTMLElement;
  const panel = loadPanel();
  const oscillator = new Oscillator();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(panel)); } catch { /* a private window */ } };
  // Whether the Tap's oscillator flow is on (false with no Tap).
  let inTap = false;
  let waiting = 0;
  const request = (on?: boolean): TapRequest => ({ on, 'freq': frequencyOf(panel), 'level_db': levelOf(panel) + ZERO_DBU_AT_DBFS });
  const paint = () => {
    setKnob(section, 'range', panel.range / (RANGES.length - 1), RANGES[panel.range]![1], RANGE_SWEEP);
    setKnob(section, 'frequency', panel.dial, `${dialNumber(panel.dial).toFixed(2)} (${frequencyText(frequencyOf(panel))})`);
    setKnob(section, 'level', panel.level / (LEVELS.length - 1), levelText(LEVELS[panel.level]!));
    setKnob(section, 'trim', (panel.trim + TRIM_RANGE) / (2 * TRIM_RANGE), `${panel.trim >= 0 ? '+' : '\u2212'}${Math.abs(panel.trim).toFixed(2)} dB`);
    const toggle = section.querySelector('[data-mc-toggle]');
    toggle?.setAttribute('aria-checked', String(oscillator.on));
    toggle?.querySelector('.mc-ot-bat')?.setAttribute('d', oscillator.on ? 'M46 393L46 381' : 'M46 393L46 405');
    section.title = `M446 McCURDY OT157: ${frequencyText(frequencyOf(panel))} at ${levelText(levelOf(panel))} (${(levelOf(panel) + ZERO_DBU_AT_DBFS).toFixed(1)} dBFS), ${oscillator.on ? `ON${inTap ? ', in the Tap flow wbs-flow-ot157' : ', on this computer only'}` : 'OFF'}`;
  };
  const changed = () => {
    save();
    oscillator.apply(panel);
    paint();
    window.clearTimeout(waiting);
    if (oscillator.on) waiting = window.setTimeout(() => void askTap(request()), TAP_WAIT_MILLISECONDS);
  };
  bindKnobs(section, (key) => {
    if (key === 'range') return { steps: RANGES.length, now: () => panel.range, turn: (position) => { panel.range = Math.round(position); changed(); } };
    if (key === 'level') return { steps: LEVELS.length, now: () => panel.level, turn: (position) => { panel.level = Math.round(position); changed(); } };
    if (key === 'frequency') return { now: () => panel.dial, turn: (travel) => { panel.dial = Math.max(0, Math.min(1, travel)); changed(); } };
    if (key === 'trim') return { now: () => (panel.trim + TRIM_RANGE) / (2 * TRIM_RANGE), turn: (travel) => { panel.trim = Math.round((travel * 2 - 1) * TRIM_RANGE * 20) / 20; changed(); } };
    return undefined;
  });
  const toggle = () => {
    oscillator.set(!oscillator.on, panel);
    inTap = false;
    paint();
    window.clearTimeout(waiting);
    void askTap(request(oscillator.on)).then((on) => { inTap = on === true; paint(); });
  };
  section.addEventListener('click', (clickEvent) => { if ((clickEvent.target as Element).closest('[data-mc-toggle]')) toggle(); });
  section.addEventListener('keydown', (keyEvent) => {
    if ((keyEvent.key === 'Enter' || keyEvent.key === ' ') && (keyEvent.target as Element).closest('[data-mc-toggle]')) { keyEvent.preventDefault(); toggle(); }
  });
  paint();
  void askTap().then((on) => { if (on) { oscillator.on = true; inTap = true; paint(); } });
  // The edgewise meter: the needle follows the level sent, with a little ballistics, only while the rack shows.
  const needle = section.querySelector<SVGPathElement>('[data-mc-needle]');
  let shown = METER_LOWEST - 2;
  shownFrames(section, () => {
    const sent = oscillator.sentDbu();
    const target = Number.isFinite(sent) ? sent : METER_LOWEST - 2;
    shown += (target - shown) * 0.25;
    const transform = `translate(0 ${meterTop(shown)})`;
    if (needle && needle.getAttribute('transform') !== transform) needle.setAttribute('transform', transform);
  });
}
