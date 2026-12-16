/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * POD-33A ASCENDING and POD-33D DESCENDING, the two diagonal generators beside the PHASE meter. Each is half of a
 * Shepard tone: eight voices, one on each channel, an octave apart. In the POD-33A the pitch and the level of each
 * voice go up together; in the POD-33D they go down together. The tone seems to go on for ever.
 *
 * The face: eight bars (the diagonal, as the Tap measures it), SPEED (the seconds for one octave, the orange time
 * knob) and LEVEL (the loudest voice, dBFS; OFF stops the generator, as the red knob of the REF modules).
 *
 * The generators run in the Tap (apps/mxl/src/shepard.rs, flows `wbs-flow-shepard-up` / `-down`), GET and POST
 * /api/shepard.
 *
 * Why: user, 2026-12-16: "the two beside the phase meter can be the place for the diagonal generators … ascending and
 * descending", "each … a part of a shepard tone", "go up and down accordingly".
 * Why a separate file: the two modules have their own state and API. Used by: views/generators-view.ts.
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
interface Spec { active: boolean; running?: boolean; level_db: number; octave_s: number }
/** The reply of /api/shepard. */
interface Status { up: Spec; down: Spec; refused?: string | null }

/** The two generators: [the name in the API, the model, what it does]. */
const BOTH = [['up', 'POD-33A', 'ASCENDING'], ['down', 'POD-33D', 'DESCENDING']] as const;
type Dir = typeof BOTH[number][0];

/** The LEVEL positions in dBFS (null = OFF). */
const LEVELS: (number | null)[] = [null, -40, -30, -24, -20, -18, -12, -6];
/** The SPEED positions: the seconds for one octave, slow to fast. */
const SPEEDS = [60, 30, 20, 10, 5, 3, 2, 1];
/** Gives the position nearest to `v`. Why: another client can set a value between two positions. */
const nearest = (list: (number | null)[], v: number) =>
  list.reduce<number>((b, x, i) => (x !== null && (list[b] === null || Math.abs(x - v) < Math.abs((list[b] as number) - v)) ? i : b), 0);

/** One knob: its legends, the position of a setting, and the change that a position sends. */
const KNOBS: Record<string, { legends: string[]; pos(s: Spec): number; set(i: number): Partial<Spec> }> = {
  speed: { legends: SPEEDS.map(String), pos: (s) => nearest(SPEEDS, s.octave_s), set: (i) => ({ octave_s: SPEEDS[i] }) },
  lvl: {
    legends: LEVELS.map((v) => (v === null ? 'OFF' : String(v))), pos: (s) => (s.active ? nearest(LEVELS, s.level_db) : 0),
    set: (i) => (LEVELS[i] === null ? { active: false } : { active: true, level_db: LEVELS[i] as number }),
  },
};
/** Gives the panel item of a knob. */
const knob = (key: string, label: string, y: number, cap: PanelKnob['cap']): PanelKnob => {
  const { legends } = KNOBS[key];
  return { kind: 'knob', key, label, at: [26.77, y], d: 17, cap, min: 0, max: legends.length - 1, step: 1, ticks: legends.length,
    fmt: (v) => legends[Math.round(v)] ?? '', scale: legends.map((l, i) => [i, l] as [number, string]) };
};
/** The panel below the bars. The width is the REF panel's, so the letters have one size in the rack. */
const PANEL: Panel = {
  w: 53.54, top: 116, bottom: 24,
  items: [
    knob('speed', 'SPEED (seconds for one octave)', 96, 'orange'),
    { kind: 'text', at: [26.77, 76], s: 'SEC / OCTAVE', size: 2.3 },
    knob('lvl', 'LEVEL of the loudest voice (dBFS), OFF stops the tone', 51, 'red'),
    { kind: 'text', at: [26.77, 31], s: 'LEVEL (dBFS)', size: 2.3 },
  ],
};

/** The two modules: their HTML, their knobs and their paint. Why: generators-view.ts puts them in the TONES rack. */
export class ShepardPanel {
  private root: HTMLElement | null = null;
  private state: Status | null = null;
  /** The time of the last change by hand. Why: a poll that left before the change must not turn the knob back. */
  private touched = 0;

  /** Gives the HTML of both modules, as one group: a narrow rack moves both to its next tab, never one. The PHASE module goes before the first one (src/views/data-stream-view.ts). */
  html(): string {
    return BOTH.map(([dir, model, does]) => `
              <section class="wbs-mod rc-shep" data-shep="${dir}"${dir === 'up' ? ' data-rack-group' : ''}>
                <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${model}</span></div><div class="wbs-mod-does">${does}</div>
                <div class="rc-shep-bars" data-shep-flow="wbs-flow-shepard-${dir}" role="img" aria-label="The level of the eight voices, channel 1 to 8">${[0, 1, 2, 3, 4, 5, 6, 7].map((c) => `<i class="bs-meter-ch" data-meter-ch="${c}"></i>`).join('')}</div>
                <div class="wbs-mod-grp ir-panel-grp">${panelHtml({ id: `SHEP-${dir}` }, PANEL, {})}</div>
              </section>`).join('<i class="wbs-spacer" aria-hidden="true"></i>');
  }

  /** Connects the bars, the knobs, the poll and the API card under `root`. Why: the view calls it one time. */
  bind(root: HTMLElement, meters?: BarsFactory): void {
    this.root = root;
    const bay = root.querySelector('.rc-shep');
    if (!bay) return;
    const draws = [...root.querySelectorAll<HTMLElement>('[data-shep-flow]')].map((h) => meters?.(h, h.dataset.shepFlow!, true));
    let stretched = false;
    shownFrames(bay, () => {
      draws.forEach((d) => d?.());
      // The bars fill the width and the height of their hole.
      if (!stretched) root.querySelectorAll('.rc-shep-bars svg').forEach((v) => { v.setAttribute('preserveAspectRatio', 'none'); stretched = true; });
    });
    shownEvery(bay, 2000, () => { void this.poll(); });

    const at = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('.rc-shep .ir-pknob');
    const now = (el: HTMLElement) => +(el.getAttribute('aria-valuenow') ?? 0);
    root.addEventListener('pointerdown', (e) => {
      const el = at(e);
      if (el && e.button <= 0) knobDrag(e, el, { steps: KNOBS[el.dataset.irKey!].legends.length, from: now(el), to: (i) => this.turn(el, i) });
    });
    root.addEventListener('wheel', (e) => {
      const el = at(e);
      if (!el) return;
      e.preventDefault();
      const d = wheelNotches(e);
      if (d) this.turn(el, now(el) + d);
    }, { passive: false });
    root.addEventListener('keydown', (e) => {
      const el = at(e), d = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
      if (!el || !d) return;
      e.preventDefault();
      this.turn(el, now(el) + d);
    });
    registerApiHover((el) => {
      const h = el as HTMLElement, k = KNOBS[h.dataset.irKey ?? ''], dir = h.closest<HTMLElement>('.rc-shep')?.dataset.shep as Dir | undefined;
      if (!k || !dir) return null;
      const i = now(h), [, model, does] = BOTH.find((b) => b[0] === dir)!;
      return { module: `${model} ${does}`, does: 'Half of a Shepard tone: eight voices an octave apart, pitch and level together, without end',
        control: h.getAttribute('aria-label') ?? '', value: k.legends[i], range: k.legends.join(' | '), method: 'POST', path: '/api/shepard',
        body: { dir, ...k.set(i) }, read: `/api/shepard → ${dir}.${h.dataset.irKey === 'speed' ? 'octave_s' : 'level_db, active'}` };
    });
    this.paint();
  }

  /** Reads the state from the Tap. Why: another client can turn the knobs, and TEST MODE can stop the tones. */
  private async poll(): Promise<void> {
    const asked = Date.now();
    const s = await fetch(`${tapBase()}/api/shepard`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null), () => null);
    if (asked < this.touched + 300) return;
    this.state = s;
    this.paint();
  }

  /** Turns a knob to position `i` and sends it. Why: the drag, the wheel and the arrow keys. */
  private turn(el: HTMLElement, i: number): void {
    const dir = el.closest<HTMLElement>('.rc-shep')!.dataset.shep as Dir, k = KNOBS[el.dataset.irKey!], s = this.state?.[dir];
    const v = Math.max(0, Math.min(k.legends.length - 1, Math.round(i)));
    if (!s || v === k.pos(s)) return;
    const patch = k.set(v);
    Object.assign(s, patch);
    this.touched = Date.now();
    this.paint();
    fetch(`${tapBase()}/api/shepard`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir, ...patch }) })
      .then(async (r) => {
        const why = refusedOf(r.status, await r.json().catch(() => null));
        if (why) keyRefused(this.root!, `[data-shep="${dir}"] [data-ir-key="lvl"]`, why);
      }).catch(() => { /* The Tap is off: the next poll shows it. */ });
  }

  /** Paints the knobs. A generator that is off, or with no Tap, is at OFF and its SPEED is dim. */
  private paint(): void {
    for (const [dir] of BOTH) {
      const mod = this.root?.querySelector<HTMLElement>(`[data-shep="${dir}"]`), s = this.state?.[dir];
      if (!mod) continue;
      mod.classList.toggle('playing', !!s?.running || !!s?.active);
      for (const [key, k] of Object.entries(KNOBS)) {
        const el = mod.querySelector<HTMLElement>(`.ir-pknob[data-ir-key="${key}"]`)!, i = s ? k.pos(s) : 0;
        el.querySelectorAll('.ir-rot').forEach((g) => g.setAttribute('transform', `rotate(${(-150 + (300 * i) / (k.legends.length - 1)).toFixed(1)})`));
        el.setAttribute('aria-valuenow', String(i));
        el.setAttribute('aria-valuetext', k.legends[i]);
        el.classList.toggle('rc-pod-dim', key === 'speed' && !s?.active);
      }
    }
    if (this.root) paintRefused(this.root, this.state?.refused ?? null);
  }
}
