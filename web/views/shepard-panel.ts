/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * POD-33A ASCENDING and POD-33D DESCENDING, the two diagonal generators beside the PHASE meter. Each is half of a
 * Shepard tone: eight voices, one on each channel, an octave apart. In the POD-33A the pitch and the level of each
 * voice go up together; in the POD-33D they go down together. The tone seems to go on for ever.
 *
 * The face: eight bars (the diagonal, as the Tap measures it), SPEED (the seconds for one octave, the orange time
 * knob) and LEVEL (the loudest voice, dBFS; OFF stops the generator, as the red knob of the reference tone modules).
 *
 * The generators run in the Tap (apps/mxl/src/shepard.rs, flows `wbs-flow-shepard-up` / `-down`), GET and POST
 * /api/shepard.
 *
 * Why: user, 2026-12-16: "the two beside the phase meter can be the place for the diagonal generators … ascending and
 * descending", "each … a part of a shepard tone", "go up and down accordingly".
 * Why a separate file: the two modules have their own state and API (Application Programming Interface). Used by: views/generators-view.ts.
 */

import { registerApiHover } from '../../../src/app/api-hover';
import { tapBase } from '../../../src/core/tap-base';
import { panelHtml, type Panel, type PanelKnob } from '../../../src/modules/insert-rack';
import { knobDrag, wheelNotches } from '../../../src/modules/knob-drag';
import { shownEvery, shownFrames } from '../../../src/modules/visible-loop';
import { keyRefused, paintRefused, refusedOf } from '../../../src/views/xtm/lib/refused-key';

/** Makes a meter in a host for a flow, and gives its draw function. Why: the host owns the meters. */
export type BarsFactory = (host: HTMLElement, flowId: string, bars?: boolean) => () => void;

/** The setting of one generator, as the Tap gives it. */
interface ShepardSetting { active: boolean; running?: boolean; level_db: number; octave_s: number }
/** The reply of /api/shepard. */
interface Status { up: ShepardSetting; down: ShepardSetting; refused?: string | null }

/** The two generators: [the name in the API, the model, what it does]. */
const BOTH = [['up', 'POD-33A', 'ASCENDING'], ['down', 'POD-33D', 'DESCENDING']] as const;
type Direction = typeof BOTH[number][0];

/** The LEVEL positions in dBFS (null = OFF). */
const LEVELS: (number | null)[] = [null, -40, -30, -24, -20, -18, -12, -6];
/** The SPEED positions: the seconds for one octave, slow to fast. */
const SPEEDS = [60, 30, 20, 10, 5, 3, 2, 1];
/** Gives the position nearest to `v`. Why: another client can set a value between two positions. */
const nearest = (list: (number | null)[], target: number) =>
  list.reduce<number>((bestIndex, candidate, candidateIndex) => (candidate !== null && (list[bestIndex] === null || Math.abs(candidate - target) < Math.abs((list[bestIndex] as number) - target)) ? candidateIndex : bestIndex), 0);

/** One knob: its legends, the position of a setting, and the change that a position sends. */
const KNOBS: Record<string, { legends: string[]; positionOf(setting: ShepardSetting): number; set(position: number): Partial<ShepardSetting> }> = {
  speed: { legends: SPEEDS.map(String), positionOf: (setting) => nearest(SPEEDS, setting.octave_s), set: (position) => ({ octave_s: SPEEDS[position] }) },
  lvl: {
    legends: LEVELS.map((level) => (level === null ? 'OFF' : String(level))), positionOf: (setting) => (setting.active ? nearest(LEVELS, setting.level_db) : 0),
    set: (position) => (LEVELS[position] === null ? { active: false } : { active: true, level_db: LEVELS[position] as number }),
  },
};
/** Gives the panel item of a knob. */
const knob = (key: string, label: string, verticalPosition: number, cap: PanelKnob['cap']): PanelKnob => {
  const { legends } = KNOBS[key];
  return { kind: 'knob', key, label, at: [26.77, verticalPosition], d: 17, cap, min: 0, max: legends.length - 1, step: 1, ticks: legends.length,
    fmt: (position) => legends[Math.round(position)] ?? '', scale: legends.map((legend, position) => [position, legend] as [number, string]) };
};
/** The panel below the bars. The width is the reference tone panel's, so the letters have one size in the rack. */
const PANEL: Panel = {
  w: 53.54, top: 116, bottom: 24,
  items: [
    knob('speed', 'SPEED (seconds for one octave)', 96, 'orange'),
    { kind: 'text', at: [26.77, 76], s: 'SEC / OCTAVE', size: 2.3 },
    knob('lvl', 'LEVEL of the loudest voice (dBFS), OFF stops the tone', 51, 'red'),
    { kind: 'text', at: [26.77, 31], s: 'LEVEL (dBFS)', size: 2.3 },
  ],
};

/** The two modules: their HTML (HyperText Markup Language), their knobs and their paint. Why: generators-view.ts puts them in the TONES rack. */
export class ShepardPanel {
  private root: HTMLElement | null = null;
  private state: Status | null = null;
  /** The time of the last change by hand. Why: a poll that left before the change must not turn the knob back. */
  private touched = 0;

  /** Gives the HTML of both modules, as one group: a narrow rack moves both to its next tab, never one. The PHASE module goes before the first one (src/views/data-stream-view.ts). */
  html(): string {
    return BOTH.map(([direction, model, does]) => `
              <section class="wbs-mod rc-shep" data-shep="${direction}"${direction === 'up' ? ' data-rack-group' : ''}>
                <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${model}</span></div><div class="wbs-mod-does">${does}</div>
                <div class="rc-shep-bars" data-shep-flow="wbs-flow-shepard-${direction}" role="img" aria-label="The level of the eight voices, channel 1 to 8">${[0, 1, 2, 3, 4, 5, 6, 7].map((channelIndex) => `<i class="bs-meter-ch" data-meter-ch="${channelIndex}"></i>`).join('')}</div>
                <div class="wbs-mod-grp ir-panel-grp">${panelHtml({ id: `SHEP-${direction}` }, PANEL, {})}</div>
              </section>`).join('<i class="wbs-spacer" aria-hidden="true"></i>');
  }

  /** Connects the bars, the knobs, the poll and the API card under `root`. Why: the view calls it one time. */
  bind(root: HTMLElement, meters?: BarsFactory): void {
    this.root = root;
    const bay = root.querySelector('.rc-shep');
    if (!bay) return;
    const draws = [...root.querySelectorAll<HTMLElement>('[data-shep-flow]')].map((host) => meters?.(host, host.dataset.shepFlow!, true));
    let stretched = false;
    shownFrames(bay, () => {
      draws.forEach((draw) => draw?.());
      // The bars fill the width and the height of their hole.
      if (!stretched) root.querySelectorAll('.rc-shep-bars svg').forEach((svgElement) => { svgElement.setAttribute('preserveAspectRatio', 'none'); stretched = true; });
    });
    shownEvery(bay, 2000, () => { void this.poll(); });

    const at = (domEvent: Event) => (domEvent.target as HTMLElement).closest<HTMLElement>('.rc-shep .ir-pknob');
    const now = (knobElement: HTMLElement) => +(knobElement.getAttribute('aria-valuenow') ?? 0);
    root.addEventListener('pointerdown', (pointerEvent) => {
      const knobElement = at(pointerEvent);
      if (knobElement && pointerEvent.button <= 0) knobDrag(pointerEvent, knobElement, { steps: KNOBS[knobElement.dataset.irKey!].legends.length, from: now(knobElement), to: (position) => this.turn(knobElement, position) });
    });
    root.addEventListener('wheel', (wheelEvent) => {
      const knobElement = at(wheelEvent);
      if (!knobElement) return;
      wheelEvent.preventDefault();
      const notches = wheelNotches(wheelEvent);
      if (notches) this.turn(knobElement, now(knobElement) + notches);
    }, { passive: false });
    root.addEventListener('keydown', (keyEvent) => {
      const knobElement = at(keyEvent), step = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 } as Record<string, number>)[keyEvent.key];
      if (!knobElement || !step) return;
      keyEvent.preventDefault();
      this.turn(knobElement, now(knobElement) + step);
    });
    registerApiHover((hovered) => {
      const knobElement = hovered as HTMLElement, knob = KNOBS[knobElement.dataset.irKey ?? ''], direction = knobElement.closest<HTMLElement>('.rc-shep')?.dataset.shep as Direction | undefined;
      if (!knob || !direction) return null;
      const position = now(knobElement), [, model, does] = BOTH.find((entry) => entry[0] === direction)!;
      return { module: `${model} ${does}`, does: 'Half of a Shepard tone: eight voices an octave apart, pitch and level together, without end',
        control: knobElement.getAttribute('aria-label') ?? '', value: knob.legends[position], range: knob.legends.join(' | '), method: 'POST', path: '/api/shepard',
        body: { dir: direction, ...knob.set(position) }, read: `/api/shepard → ${direction}.${knobElement.dataset.irKey === 'speed' ? 'octave_s' : 'level_db, active'}` };
    });
    this.paint();
  }

  /** Reads the state from the Tap. Why: another client can turn the knobs, and TEST MODE can stop the tones. */
  private async poll(): Promise<void> {
    const asked = Date.now();
    const reply = await fetch(`${tapBase()}/api/shepard`, { cache: 'no-store' }).then((response) => (response.ok ? response.json() : null), () => null);
    if (asked < this.touched + 300) return;
    this.state = reply;
    this.paint();
  }

  /** Turns a knob to position `i` and sends it. Why: the drag, the wheel and the arrow keys. */
  private turn(knobElement: HTMLElement, position: number): void {
    const direction = knobElement.closest<HTMLElement>('.rc-shep')!.dataset.shep as Direction, knob = KNOBS[knobElement.dataset.irKey!], setting = this.state?.[direction];
    const clampedPosition = Math.max(0, Math.min(knob.legends.length - 1, Math.round(position)));
    if (!setting || clampedPosition === knob.positionOf(setting)) return;
    const patch = knob.set(clampedPosition);
    Object.assign(setting, patch);
    this.touched = Date.now();
    this.paint();
    fetch(`${tapBase()}/api/shepard`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir: direction, ...patch }) })
      .then(async (response) => {
        const why = refusedOf(response.status, await response.json().catch(() => null));
        if (why) keyRefused(this.root!, `[data-shep="${direction}"] [data-ir-key="lvl"]`, why);
      }).catch(() => { /* The Tap is off: the next poll shows it. */ });
  }

  /** Paints the knobs. A generator that is off, or with no Tap, is at OFF and its SPEED is dim. */
  private paint(): void {
    for (const [direction] of BOTH) {
      const module = this.root?.querySelector<HTMLElement>(`[data-shep="${direction}"]`), setting = this.state?.[direction];
      if (!module) continue;
      module.classList.toggle('playing', !!setting?.running || !!setting?.active);
      for (const [key, knob] of Object.entries(KNOBS)) {
        const knobElement = module.querySelector<HTMLElement>(`.ir-pknob[data-ir-key="${key}"]`)!, position = setting ? knob.positionOf(setting) : 0;
        knobElement.querySelectorAll('.ir-rot').forEach((rotor) => rotor.setAttribute('transform', `rotate(${(-150 + (300 * position) / (knob.legends.length - 1)).toFixed(1)})`));
        knobElement.setAttribute('aria-valuenow', String(position));
        knobElement.setAttribute('aria-valuetext', knob.legends[position]);
        knobElement.classList.toggle('rc-pod-dim', key === 'speed' && !setting?.active);
      }
    }
    if (this.root) paintRefused(this.root, this.state?.refused ?? null);
  }
}
