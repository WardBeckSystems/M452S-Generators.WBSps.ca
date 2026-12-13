/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The ABS-16 Audio Bit Spitter SET: the Bit Spitter's own flows of 1, 2, 4, 8 and 16 channels (wbs-flow-bit-spitter-<n>),
 * each with its own AES67 transmitter (groups .11 … .15). One tab for each flow; a tab glows while its flow is on the
 * wire.
 *
 * For each flow:
 * - ACTIVE (the flow plays), TX (its AES67 transmitter), NETWORK GOOD / BAD / UGLY (the network that the packets cross:
 *   lost, late, re-ordered, doubled packets; UGLY adds loss bursts, wrong timestamps and damaged payloads).
 * - Then one module for each AES pair, with its own source, level, tone, channel B and line fault.
 *
 * The Tap plays it (Generators/rust/src/spitter8.rs, SpitterBank). This panel talks to the Tap at
 * /api/bitspitter/<n> and /api/aes67. With the Tap off, it only says so.
 *
 * Why a separate file: the SET face is one job. Used by: views/generators-view.ts, index.ts (SPITTER_SIZES).
 */

import { DEFAULT_SPITTER8_PAIR } from '../sources/spitter8-synth';
import type { Spitter8Pair } from '../sources/spitter8-synth';
import { quads, spitterMeter, strip, type QuadGroup } from './quads';
import { paintStep, stepHtml, stepScreenClick, type StepOpt } from '../../../src/views/xtm/lib/dot-step';
import type { ApiTarget } from '../../../src/app/api-hover';
import { shownEvery } from '../../../src/modules/visible-loop';
import { tapBase } from '../../../src/core/tap-base';
import { keyRefused, paintRefused, refusedOf } from '../../../src/views/xtm/lib/refused-key';

/** The Tap's address. Why: the SET talks to the Tap. */
const TAP = tapBase();
/** The flow sizes of the SET (channels). Why: one tab and one flow for each size, the same as the Tap's SIZES. */
export const SPITTER_SIZES = [1, 2, 4, 8, 16] as const;
/** One flow size. Why: the selected tab. */
type Size = (typeof SPITTER_SIZES)[number];
/** The NETWORK keys: [value, label, title]. Why: the quality of the AES67 transmitter. */
const QUALITIES = [['good', 'Good', 'Every packet on time'], ['bad', 'Bad', 'A busy network: the odd packet lost, late, re-ordered or doubled'],
  ['ugly', 'Ugly', 'A broken network: loss bursts, late and re-ordered packets, doubles, wrong timestamps, damaged payloads']] as const;
/** One NETWORK quality. Why: the transmitter's state. */
type Quality = (typeof QUALITIES)[number][0];

/** Gives the AES pairs of an n-channel flow. Why: the same as the Tap's pairs_for. */
const pairsFor = (n: number): number => Math.max(1, Math.ceil(n / 2));
/** Gives the flow id of the n-channel flow. Why: the meters and the transmitters find the flow by it. */
const flowId = (n: number): string => `wbs-flow-bit-spitter-${n}`;
/** What the panel asks of /api/aes67: the keys that takeTxs reads, of the SET's transmitters only. Why: the whole answer is about 330 kB (XTM#42). */
const TX_PICK = { fields: 'running,quality,multicast_ip,impairments,error', flow: SPITTER_SIZES.map(flowId).join(',') };
/** Gives the name of pair i of an n-channel flow ("AES 3/4"). Why: the module's foot and the API card. */
const pairName = (n: number, i: number): string => (n === 1 ? 'AES 1 A' : `AES ${2 * i + 1}/${2 * i + 2}`);
/** Gives a pair module's model no.: the output that it makes, ABS-12, ABS-34 … (the SET is the ABS-16: it does 16 channels; user 2026-12-06). Why: the module face lettering. */
const pairModel = (n: number, i: number): string => (n === 1 ? 'ABS-1' : `ABS-${2 * i + 1}${2 * i + 2}`);

/** The state of one flow, as the Tap gives it. Why: each tab's settings. */
interface Flow { active: boolean; pairs: Spitter8Pair[] }
/** The state of one flow's AES67 transmitter. Why: TX, NETWORK and the wire line. */
interface Tx { running: boolean; quality: Quality; multicast_ip?: string; impairments?: Record<string, number>; error?: string | null }

/** One key: [value, label, title?, screen rows?]. Why: a short name. */
type Opt = StepOpt;
/** One group of a pair module: its title, the pair field that it sets, its keys, and whether it is a ring. Why: COLS. */
interface Col { title: string; key: keyof Spitter8Pair; opts: readonly Opt[]; step?: boolean }

export { SOURCES, FAULTS } from './spitter-options';
import { SOURCES, FAULTS } from './spitter-options';

/** The groups of a pair module. Why: the HTML, the clicks, the paint and the API card read them. */
const COLS: Col[] = [
  { title: 'SOURCE', key: 'pattern', step: true, opts: SOURCES },
  { title: 'LEVEL dBFS', key: 'level_db', opts: [['0', '0'], ['-12', '-12'], ['-20', '-20'], ['off', 'Off']] },
  { title: 'TONE', key: 'tone_hz', opts: [['1000', '1 kHz'], ['400', '400 Hz']] },
  { title: 'CHANNEL B', key: 'ch_b', opts: [['same', 'Same as A'], ['cycle', 'Cycle', 'Channel B on / off every half second'], ['invert', 'Ø 180°', 'Channel B out of phase'], ['off', 'Muted', 'Channel B muted']] },
  { title: 'LINE FAULT', key: 'fault', step: true, opts: FAULTS },
];
/** Gives the groups for an n-channel flow: a 1-channel flow has no CHANNEL B. Why: the pair modules of each size. */
const colsFor = (n: number): Col[] => (n === 1 ? COLS.filter((c) => c.key !== 'ch_b') : COLS);

/** Gives a key's value as the API needs it (numbers, null for OFF). Why: the POST body. */
const wire = (key: keyof Spitter8Pair, v: string): unknown =>
  key === 'level_db' ? (v === 'off' ? null : +v) : key === 'tone_hz' ? +v : v;
/** Is true when a pair's setting lights this key. Why: the paint and the API card. */
const lit = (key: keyof Spitter8Pair, v: string, p: Spitter8Pair): boolean =>
  key === 'level_db' ? (v === 'off' ? p.level_db === null : p.level_db === +v) : key === 'tone_hz' ? p.tone_hz === +v : p[key] === v;

/** Gives a ring key's data attributes: pair `i`, field `key` (the group's data-step "i:key"), to the state `v`. Why: a ring key acts as a normal key. */
const stepAttrs = (step: string, v: string): Record<string, string> => {
  const [i, key] = step.split(':');
  return { 'bsset-pair': i!, 'bsset-key': key!, 'bsset-val': v };
};

/** The transmitter's impairment counters and their words. Why: the wire line shows what the network did. */
const IMPAIR_LABELS: [string, string][] = [['lost', 'lost'], ['late', 'late'], ['reordered', 'out of order'], ['doubled', 'doubled'], ['bad_timestamp', 'bad stamp'], ['damaged', 'damaged']];

/** The ABS-16 SET and its pair modules: HTML, clicks, polls, paint and API card. Why: generators-view.ts puts them in the SPITTERS bay. */
export class BitSpitterSetPanel {
  private boundTo?: HTMLElement;
  private sel: Size = 8;
  private flows = new Map<number, Flow>(SPITTER_SIZES.map((n) => [n, { active: false, pairs: Array.from({ length: pairsFor(n) }, () => ({ ...DEFAULT_SPITTER8_PAIR })) }]));
  private txs = new Map<number, Tx>(SPITTER_SIZES.map((n) => [n, { running: false, quality: 'good' }]));
  /** null = not asked yet, false = the TAP did not answer. */
  private tap: boolean | null = null;
  /** The Tap's `refused` (TEST MODE off) from the last poll: undefined = not read yet. Why: paintRefused clears the key alarms when it is null. */
  private refused: string | null | undefined;
  private stopTimer: () => void = () => {};

  /** Gives the HTML of the SET module and an empty body for the pair modules. Why: generators-view.ts puts it in the bay. */
  html(): string {
    return `
      <div class="rc-bsset-panel wbs-contents">
        <!-- Only modules: the SET's control module (flow size, ACTIVE, TX, network), then one module for each AES pair. -->
        <section class="wbs-mod">
          <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>ABS-16</span></div><div class="wbs-mod-does">SET</div>
          <div class="bs-set-meter"></div>
          ${quads([
            [{ html: strip('CHANNELS', SPITTER_SIZES.map((n) =>
              `<button type="button" role="tab" class="wbs-sel" data-bsset-size="${n}" title="${n} channels: ${flowId(n)}"><span>${n} ch</span></button>`).join(''), 'Bit Spitter flows', 'tablist') }],
            [{ html: strip('NETWORK', QUALITIES.map(([v, l, t]) =>
              `<button type="button" class="wbs-sel" data-bsset-q="${v}" title="${t}"><span>${l}</span></button>`).join(''), 'Flow quality') }],
            [{ html: strip('FLOW', `<button type="button" class="wbs-sel" data-bsset-act="active" title="The flow plays"><span>Active</span></button>`
              + `<button type="button" class="wbs-sel" data-bsset-act="tx" title="Its AES67 transmitter on the network"><span>TX</span></button>`) }],
            [],
          ])}
        </section>
        <div class="rc-bsset-body wbs-contents"></div>
      </div>`;
  }

  /** Gives the HTML of the selected flow's pair modules (built again when the tab changes). Why: each flow size has its own pairs. */
  private body(): string {
    const n = this.sel, cols = colsFor(n);
    return Array.from({ length: pairsFor(n) }, (_, i) => {
      const g = (key: keyof Spitter8Pair): QuadGroup[] => cols.filter((c) => c.key === key).map((c) => ({
        html: c.step ? stepHtml(c.title, `${i}:${c.key}`, `${pairName(n, i)} ${c.title}`) : strip(c.title, c.opts
          .map(([v, l, t]) => `<button type="button" class="wbs-sel" data-bsset-pair="${i}" data-bsset-key="${c.key}" data-bsset-val="${v}" title="${t ?? l}"><span>${l}</span></button>`).join(''), `${pairName(n, i)} ${c.title}`),
      }));
      // SOURCE | LINE FAULT above LEVEL + TONE | CHANNEL B (1 channel, no B: LEVEL | TONE).
      const bottom: [QuadGroup[], QuadGroup[]] = n === 1 ? [g('level_db'), g('tone_hz')] : [[...g('level_db'), ...g('tone_hz')], g('ch_b')];
      return `
        <section class="wbs-mod" data-bsset-row="${i}" aria-label="${pairName(n, i)}">
          <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${pairModel(n, i)}</span></div><div class="wbs-mod-does">${pairName(n, i)}</div>
          ${spitterMeter(flowId(n), n === 1 ? [0] : [2 * i, 2 * i + 1])}
          ${quads([g('pattern'), g('fault'), ...bottom])}
        </section>`;
    }).join('');
  }

  /** Draws the pairs, connects the clicks, and polls the Tap while on screen. Why: `build` of the view. */
  bind(root: HTMLElement): void {
    if (this.boundTo === root) return;
    this.boundTo = root;
    this.render(root);
    root.addEventListener('click', (e) => {
      if (stepScreenClick(e, (grp) => COLS.find((c) => c.key === grp.dataset.step!.split(':')[1])?.opts, (grp, v) => stepAttrs(grp.dataset.step!, v))) return;
      const t = (e.target as Element).closest('button');
      if (!t || !t.closest('.rc-bsset-panel')) return;
      const d = t.dataset, n = this.sel;
      if (d.bssetSize) {
        this.sel = +d.bssetSize as Size;
        this.render(root);
        return;
      }
      if (d.bssetAct === 'active') return void this.postFlow(n, { active: !this.flows.get(n)!.active }, '[data-bsset-act="active"]');
      if (d.bssetAct === 'tx') {
        const on = !this.txs.get(n)!.running;
        // A silent flow on the network helps nobody: TX also starts the flow.
        if (on && !this.flows.get(n)!.active) void this.postFlow(n, { active: true }, '[data-bsset-act="active"]');
        return void this.postTx({ flow_id: flowId(n), enabled: on }, '[data-bsset-act="tx"]');
      }
      if (d.bssetQ) {
        this.txs.get(n)!.quality = d.bssetQ as Quality;
        this.paint(root);
        return void this.postTx({ flow_id: flowId(n), quality: d.bssetQ });
      }
      if (d.bssetPair === undefined || !d.bssetKey || d.bssetVal === undefined) return;
      const key = d.bssetKey as keyof Spitter8Pair, i = +d.bssetPair;
      const pairs: (Partial<Record<keyof Spitter8Pair, unknown>> | null)[] = Array.from({ length: pairsFor(n) }, () => null);
      pairs[i] = { [key]: wire(key, d.bssetVal) };
      // Light it now; the Tap's answer corrects it.
      (this.flows.get(n)!.pairs[i] as any)[key] = wire(key, d.bssetVal);
      this.paint(root);
      void this.postFlow(n, { pairs });
    });
    // Stay the same as the Tap (another page can change it) while on screen.
    this.stopTimer();
    this.stopTimer = shownEvery(root, 2000, () => void this.refresh()); // Lazy: only while on screen.
  }

  /** Gives the Tap API call of a SET key, for the card that a resting pointer opens (XTM src/app/api-hover.ts). Why: each control shows its API. */
  apiOf(el: Element): ApiTarget | null {
    const h = el as HTMLElement;
    if (h.tagName !== 'BUTTON' || !h.closest('.rc-bsset-panel')) return null;
    const d = h.dataset, n = this.sel, id = flowId(n), f = this.flows.get(n)!, tx = this.txs.get(n)!;
    const does = `The Bit Spitter's own ${n}-channel flow (${id}) and its AES67 transmitter; the Audio Tap plays it`;
    const module = `ABS-16 Bit Spitter SET · ${n} ch`;
    const txRead = `/api/aes67 → transmitters[flow_id = ${id}]`;
    if (d.bssetSize) {
      const k = +d.bssetSize;
      return { module, does, control: `${k} ch`, value: `${n} ch shown`, range: SPITTER_SIZES.map((x) => `${x} ch`).join(' | '), method: 'LOCAL',
        path: `the flow this set shows (${flowId(k)}); each is its own /api/bitspitter/${k}`, read: '/api/bitspitters → spitters[].channel_count' };
    }
    if (d.bssetAct === 'active') {
      return { module, does, control: 'ACTIVE', value: f.active ? 'playing' : 'off', range: 'true | false', method: 'POST', path: `/api/bitspitter/${n}`,
        body: { active: !f.active }, read: `/api/bitspitter/${n} → active` };
    }
    if (d.bssetAct === 'tx') {
      return { module, does, control: 'TX', value: tx.running ? `on air${tx.multicast_ip ? `, ${tx.multicast_ip}` : ''}` : 'off', range: 'true | false (TX on also makes the flow active)',
        method: 'POST', path: '/api/aes67', body: { flow_id: id, enabled: !tx.running }, read: `${txRead}.running` };
    }
    if (d.bssetQ) {
      return { module, does, control: 'NETWORK', value: tx.quality, range: QUALITIES.map(([v]) => v).join(' | '), method: 'POST', path: '/api/aes67',
        body: { flow_id: id, quality: d.bssetQ }, read: `${txRead}.quality` };
    }
    if (d.bssetPair === undefined || !d.bssetKey || d.bssetVal === undefined) return null;
    const key = d.bssetKey as keyof Spitter8Pair, i = +d.bssetPair, p = f.pairs[i];
    const col = COLS.find((c) => c.key === key);
    if (!col) return null;
    const pairs: (Record<string, unknown> | null)[] = Array.from({ length: pairsFor(n) }, () => null);
    pairs[i] = { [key]: wire(key, d.bssetVal) };
    return { module: `${pairModel(n, i)} Bit Spitter · ${pairName(n, i)}`, does, control: col.title,
      value: (p && col.opts.find(([v]) => lit(key, v, p))?.[1]) ?? '—', range: col.opts.map(([, l]) => l).join(' | '),
      method: 'POST', path: `/api/bitspitter/${n}`, body: { pairs }, read: `/api/bitspitter/${n} → pairs[${i}].${key}` };
  }

  /** Draws the pair modules and the SET meter of the selected flow, then paints. Why: a new tab. */
  private render(root: HTMLElement): void {
    const b = root.querySelector('.rc-bsset-panel .rc-bsset-body');
    if (b) b.innerHTML = this.body();
    // The SET module meters the whole flow: one bar for each channel.
    const m = root.querySelector('.rc-bsset-panel .bs-set-meter');
    if (m) m.innerHTML = spitterMeter(flowId(this.sel), Array.from({ length: this.sel }, (_, c) => c));
    this.paint(root);
  }

  /**
   * Calls the Tap (GET, or POST with `body`) and gives the JSON, or null. It records whether the Tap answers.
   *
   * - `key`: the selector of the key that sent the POST. A 409 refusal (TEST MODE off) puts the yellow dot alarm on it.
   *
   * Why: all Tap calls.
   */
  private async call(path: string, body?: unknown, key?: string): Promise<any> {
    try {
      const res = await fetch(TAP + path, body === undefined ? { cache: 'no-store' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.ok) { this.tap = true; return await res.json(); }
      if (res.status === 404) this.tap = false;
      if (res.status === 409 && key) {
        this.tap = true;
        const why = refusedOf(409, await res.json().catch(() => null));
        if (why) keyRefused(this.boundTo?.querySelector('.rc-bsset-panel'), key, why);
      }
    } catch {
      this.tap = false;
    }
    return null;
  }

  /** Keeps a flow's state from a Tap reply. Why: the poll and each POST. */
  private takeFlow(s: any): void {
    if (s && typeof s.channel_count === 'number' && Array.isArray(s.pairs)) this.flows.set(s.channel_count, { active: !!s.active, pairs: s.pairs });
  }

  /** Keeps the SET transmitters' state from a /api/aes67 reply. Why: the poll and each POST. */
  private takeTxs(d: any): void {
    for (const t of Array.isArray(d?.transmitters) ? d.transmitters : []) {
      const n = SPITTER_SIZES.find((k) => flowId(k) === t.flow_id);
      if (n) this.txs.set(n, { running: !!t.running, quality: t.quality ?? 'good', multicast_ip: t.multicast_ip, impairments: t.impairments, error: t.error });
    }
  }

  /** Reads all flows and transmitters, then paints. Why: the poll. */
  private async refresh(): Promise<void> {
    const [all, tx] = await Promise.all([this.call('/api/bitspitters'), this.call(`/api/aes67?fields=${TX_PICK.fields}&flow=${TX_PICK.flow}`)]);
    const list: any[] = Array.isArray(all?.spitters) ? all.spitters : [];
    for (const s of list) this.takeFlow(s);
    if (all) this.refused = list.find((s) => s && 'refused' in s)?.refused ?? null;
    this.takeTxs(tx);
    if (this.boundTo) this.paint(this.boundTo);
  }

  /** Sends a change of flow n and keeps the reply (`key`: the selector of the key that sent it). Why: ACTIVE and each pair key. */
  private async postFlow(n: number, body: unknown, key?: string): Promise<void> {
    this.takeFlow(await this.call(`/api/bitspitter/${n}`, body, key));
    if (this.boundTo) this.paint(this.boundTo);
  }

  /** Sends a change of a transmitter and keeps the reply (`key`: the selector of the key that sent it). Why: TX and NETWORK. */
  private async postTx(body: unknown, key?: string): Promise<void> {
    this.takeTxs(await this.call('/api/aes67', { ...(body as object), ...TX_PICK }, key));
    if (this.boundTo) this.paint(this.boundTo);
  }

  /** Lights the tabs, keys, rings, rows and lamps from the state. Why: each reply and click. */
  paint(root: HTMLElement): void {
    const panel = root.querySelector('.rc-bsset-panel');
    if (!panel) return;
    const n = this.sel, f = this.flows.get(n)!, tx = this.txs.get(n)!, up = this.tap === true;
    // The tabs: selected, and with a glow while that flow is on the wire.
    panel.querySelectorAll<HTMLElement>('[data-bsset-size]').forEach((b) => {
      const k = +b.dataset.bssetSize!;
      b.classList.toggle('active', k === n);
      b.classList.toggle('live', up && !!this.flows.get(k)?.active && !!this.txs.get(k)?.running);
    });
    panel.querySelectorAll<HTMLElement>('[data-bsset-pair]').forEach((b) => {
      const p = f.pairs[+b.dataset.bssetPair!];
      b.classList.toggle('active', !!p && lit(b.dataset.bssetKey as keyof Spitter8Pair, b.dataset.bssetVal!, p));
    });
    // SOURCE and LINE FAULT: the screen shows the state; BACK and NEXT point round the ring.
    panel.querySelectorAll<HTMLElement>('.dm-step[data-step]').forEach((grp) => {
      const [i, key] = grp.dataset.step!.split(':') as [string, keyof Spitter8Pair];
      const col = COLS.find((c) => c.key === key), p = f.pairs[+i];
      if (col && p) paintStep(grp, col.opts, String(p[key] ?? ''), (v) => stepAttrs(grp.dataset.step!, v));
    });
    panel.querySelectorAll('[data-bsset-row]').forEach((row) => row.classList.toggle('playing', up && f.active));
    panel.querySelectorAll<HTMLElement>('[data-bsset-q]').forEach((b) => b.classList.toggle('active', b.dataset.bssetQ === tx.quality));
    const btn = (act: string, on: boolean, yes: string, no: string) => {
      const b = panel.querySelector<HTMLButtonElement>(`[data-bsset-act="${act}"]`);
      if (!b) return;
      b.classList.toggle('active', up && on);
      b.disabled = this.tap === false;
      b.title = up && on ? yes : no;
    };
    btn('active', f.active, 'ACTIVE', 'ACTIVATE');
    btn('tx', tx.running, 'ON AIR', 'TRANSMIT');
    // TEST MODE (Tap #10): the refused keys keep their yellow alarm until the Tap refuses nothing.
    paintRefused(panel, this.refused);
    // On the wire: where it goes and what the network did to it (only what happened).
    const w = panel.querySelector('#bssetWire');
    if (w) {
      const hits = IMPAIR_LABELS.map(([k, l]) => [tx.impairments?.[k] ?? 0, l] as const).filter(([v]) => v > 0).map(([v, l]) => `${v} ${l}`);
      w.textContent = up && tx.running ? [tx.multicast_ip, ...hits].filter(Boolean).join(' · ') : '';
    }
    const st = panel.querySelector('#bssetStatus');
    if (st) {
      st.textContent = this.tap === false ? 'needs the TAP' : tx.error ?? '';
      st.classList.toggle('warn', this.tap === false || !!tx.error);
    }
  }
}
