/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The M452S Audio Bit Spitter SET: the Bit Spitter's own flows of 1, 2, 4, 8 and 16 channels (wbs-flow-bit-spitter-<n>),
 * each with its own AES67 transmitter (a standard of the AES (Audio Engineering Society); groups .11 … .15). One tab for
 * each flow; a tab glows while its flow is on the wire.
 *
 * For each flow:
 * - ACTIVE (the flow plays), `TX` (its AES67 transmitter), NETWORK GOOD / BAD / UGLY (the network that the packets cross:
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
import { quads, spitterMeter, type QuadGroup } from './quads';
import { paintStep, stepHtml, stepScreenClick, type StepOption } from '../../../src/views/xtm/lib/dot-step';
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
const pairsFor = (channelCount: number): number => Math.max(1, Math.ceil(channelCount / 2));
/** Gives the flow id of the n-channel flow. Why: the meters and the transmitters find the flow by it. */
const flowId = (channelCount: number): string => `wbs-flow-bit-spitter-${channelCount}`;
/** What the panel asks of /api/aes67: the keys that takeTransmitters reads, of the SET's transmitters only. Why: the whole answer is about 330 kilobytes (XTM (Ward-Beck XTM console) issue 42). */
const TRANSMITTER_PICK = { fields: 'running,quality,multicast_ip,impairments,error', flow: SPITTER_SIZES.map(flowId).join(',') };
/** Gives the name of pair i of an n-channel flow (`AES 3/4`). Why: the module's foot and the API (Application Programming Interface) card. */
const pairName = (channelCount: number, pairIndex: number): string => (channelCount === 1 ? 'AES 1 A' : `AES ${2 * pairIndex + 1}/${2 * pairIndex + 2}`);
/** The model number of the SET and of each of its pair modules (they are copies). Why: the output pair is at the foot (`pairName`). */
const MODEL = 'M452S';

/** The state of one flow, as the Tap gives it. Why: each tab's settings. */
interface Flow { active: boolean; pairs: Spitter8Pair[] }
/** The state of one flow's AES67 transmitter. Why: `TX`, NETWORK and the wire line. */
interface Transmitter { running: boolean; quality: Quality; multicast_ip?: string; impairments?: Record<string, number>; error?: string | null }

/** One key: [value, label, title?, screen rows?]. Why: a short name. */
type KeyOption = StepOption;
/** One group of a pair module: its title, the pair field that it sets, its states, and whether its screen has two rows. Why: PAIR_GROUPS. */
interface PairGroup { title: string; key: keyof Spitter8Pair; opts: readonly KeyOption[]; two?: boolean }

export { SOURCES, FAULTS } from './spitter-options';
import { SOURCES, FAULTS } from './spitter-options';

/** The groups of a pair module. Why: the HTML (HyperText Markup Language), the clicks, the paint and the API card read them. */
const PAIR_GROUPS: PairGroup[] = [
  { title: 'SOURCE', key: 'pattern', two: true, opts: SOURCES },
  { title: 'LEVEL dBFS', key: 'level_db', opts: [['0', '0 dBFS'], ['-12', '-12 dBFS'], ['-20', '-20 dBFS'], ['off', 'Off']] },
  { title: 'TONE', key: 'tone_hz', opts: [['1000', '1 kHz'], ['400', '400 Hz']] },
  { title: 'CHANNEL B', key: 'ch_b', opts: [['same', 'Same as A', '', ['SAME A']], ['cycle', 'Cycle', 'Channel B on / off every half second'], ['invert', 'Ø 180°', 'Channel B out of phase', ['180 DEG']], ['off', 'Muted', 'Channel B muted']] },
  { title: 'LINE FAULT', key: 'fault', two: true, opts: FAULTS },
];
/** Gives the groups for an n-channel flow: a 1-channel flow has no CHANNEL B. Why: the pair modules of each size. */
const pairGroupsFor = (channelCount: number): PairGroup[] => (channelCount === 1 ? PAIR_GROUPS.filter((group) => group.key !== 'ch_b') : PAIR_GROUPS);

/** Gives a key's value as the API needs it (numbers, null for OFF). Why: the POST body. */
const wire = (key: keyof Spitter8Pair, value: string): unknown =>
  key === 'level_db' ? (value === 'off' ? null : +value) : key === 'tone_hz' ? +value : value;
/** Is true when a pair's setting lights this key. Why: the paint and the API card. */
const lit = (key: keyof Spitter8Pair, value: string, pair: Spitter8Pair): boolean =>
  key === 'level_db' ? (value === 'off' ? pair.level_db === null : pair.level_db === +value) : key === 'tone_hz' ? pair.tone_hz === +value : pair[key] === value;

/** Gives a ring key's data attributes: pair `i`, field `key` (the group's data-step "i:key"), to the state `v`. Why: a ring key acts as a normal key. */
const stepAttributes = (step: string, value: string): Record<string, string> => {
  const [pairIndex, key] = step.split(':');
  return { 'bsset-pair': pairIndex!, 'bsset-key': key!, 'bsset-val': value };
};

/** The rings of the SET's own module, by data-step: CHANNELS (the flow that the SET shows) and NETWORK. Why: the clicks and the paint. */
const SET_RINGS: Record<string, readonly KeyOption[]> = {
  'bsset-size': SPITTER_SIZES.map((channelCount) => [String(channelCount), `${channelCount} ch`, `${channelCount} channels: ${flowId(channelCount)}`] as const),
  'bsset-q': QUALITIES,
};

/** The transmitter's impairment counters and their words. Why: the wire line shows what the network did. */
const IMPAIRMENT_LABELS: [string, string][] = [['lost', 'lost'], ['late', 'late'], ['reordered', 'out of order'], ['doubled', 'doubled'], ['bad_timestamp', 'bad stamp'], ['damaged', 'damaged']];

/** The M452S SET and its pair modules: HTML, clicks, polls, paint and API card. Why: generators-view.ts puts them in the SPITTERS bay. */
export class BitSpitterSetPanel {
  private boundTo?: HTMLElement;
  private selectedSize: Size = 8;
  private flows = new Map<number, Flow>(SPITTER_SIZES.map((channelCount) => [channelCount, { active: false, pairs: Array.from({ length: pairsFor(channelCount) }, () => ({ ...DEFAULT_SPITTER8_PAIR })) }]));
  private transmitters = new Map<number, Transmitter>(SPITTER_SIZES.map((channelCount) => [channelCount, { running: false, quality: 'good' }]));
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
          <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${MODEL}</span></div><div class="wbs-mod-does">SET</div>
          <div class="bs-set-meter"></div>
          ${quads([
            [{ html: stepHtml('CHANNELS', 'bsset-size', 'Bit Spitter flows', true) }],
            [{ html: stepHtml('NETWORK', 'bsset-q', 'Flow quality', true) }],
            [{ html: `<div class="wbs-mod-grp" data-title="FLOW"><div class="bs-flow-keys"><button type="button" class="wbs-key" data-bsset-act="active" title="The flow plays">ACTIVE</button>`
              + `<button type="button" class="wbs-key" data-bsset-act="tx" title="Its AES67 transmitter on the network">TX</button></div></div>` }],
            [],
          ])}
        </section>
        <div class="rc-bsset-body wbs-contents"></div>
      </div>`;
  }

  /** Gives the HTML of the selected flow's pair modules (built again when the tab changes). Why: each flow size has its own pairs. */
  private body(): string {
    const channelCount = this.selectedSize, groups = pairGroupsFor(channelCount);
    return Array.from({ length: pairsFor(channelCount) }, (_, pairIndex) => {
      const groupsOf = (key: keyof Spitter8Pair): QuadGroup[] => groups.filter((group) => group.key === key).map((group) => ({
        html: stepHtml(group.title, `${pairIndex}:${group.key}`, `${pairName(channelCount, pairIndex)} ${group.title}`, !group.two),
      }));
      // SOURCE | LINE FAULT above LEVEL + TONE | CHANNEL B (1 channel, no B: LEVEL | TONE).
      const bottom: [QuadGroup[], QuadGroup[]] = channelCount === 1 ? [groupsOf('level_db'), groupsOf('tone_hz')] : [[...groupsOf('level_db'), ...groupsOf('tone_hz')], groupsOf('ch_b')];
      return `
        <section class="wbs-mod" data-bsset-row="${pairIndex}" aria-label="${pairName(channelCount, pairIndex)}">
          <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${MODEL}</span></div><div class="wbs-mod-does">${pairName(channelCount, pairIndex)}</div>
          ${spitterMeter(flowId(channelCount), channelCount === 1 ? [0] : [2 * pairIndex, 2 * pairIndex + 1])}
          ${quads([groupsOf('pattern'), groupsOf('fault'), ...bottom])}
        </section>`;
    }).join('');
  }

  /** Draws the pairs, connects the clicks, and polls the Tap while on screen. Why: `build` of the view. */
  bind(root: HTMLElement): void {
    if (this.boundTo === root) return;
    this.boundTo = root;
    this.render(root);
    root.addEventListener('click', (clickEvent) => {
      if (stepScreenClick(clickEvent, (stepGroup) => SET_RINGS[stepGroup.dataset.step!] ?? PAIR_GROUPS.find((group) => group.key === stepGroup.dataset.step!.split(':')[1])?.opts,
        (stepGroup, value) => (SET_RINGS[stepGroup.dataset.step!] ? { [stepGroup.dataset.step!]: value } : stepAttributes(stepGroup.dataset.step!, value)))) return;
      const button = (clickEvent.target as Element).closest('button');
      if (!button || !button.closest('.rc-bsset-panel')) return;
      const keyData = button.dataset, channelCount = this.selectedSize;
      if (keyData.bssetSize) {
        this.selectedSize = +keyData.bssetSize as Size;
        this.render(root);
        return;
      }
      if (keyData.bssetAct === 'active') return void this.postFlow(channelCount, { active: !this.flows.get(channelCount)!.active }, '[data-bsset-act="active"]');
      if (keyData.bssetAct === 'tx') {
        const on = !this.transmitters.get(channelCount)!.running;
        // A silent flow on the network helps nobody: `TX` also starts the flow.
        if (on && !this.flows.get(channelCount)!.active) void this.postFlow(channelCount, { active: true }, '[data-bsset-act="active"]');
        return void this.postTransmitter({ flow_id: flowId(channelCount), enabled: on }, '[data-bsset-act="tx"]');
      }
      if (keyData.bssetQ) {
        this.transmitters.get(channelCount)!.quality = keyData.bssetQ as Quality;
        this.paint(root);
        return void this.postTransmitter({ flow_id: flowId(channelCount), quality: keyData.bssetQ });
      }
      if (keyData.bssetPair === undefined || !keyData.bssetKey || keyData.bssetVal === undefined) return;
      const key = keyData.bssetKey as keyof Spitter8Pair, pairIndex = +keyData.bssetPair;
      const pairs: (Partial<Record<keyof Spitter8Pair, unknown>> | null)[] = Array.from({ length: pairsFor(channelCount) }, () => null);
      pairs[pairIndex] = { [key]: wire(key, keyData.bssetVal) };
      // Light it now; the Tap's answer corrects it.
      (this.flows.get(channelCount)!.pairs[pairIndex] as any)[key] = wire(key, keyData.bssetVal);
      this.paint(root);
      void this.postFlow(channelCount, { pairs });
    });
    // Stay the same as the Tap (another page can change it) while on screen.
    this.stopTimer();
    this.stopTimer = shownEvery(root, 2000, () => void this.refresh()); // Lazy: only while on screen.
  }

  /** Gives the Tap API call of a SET key, for the card that a resting pointer opens (XTM src/app/api-hover.ts). Why: each control shows its API. */
  apiOf(element: Element): ApiTarget | null {
    const hovered = element as HTMLElement;
    if (hovered.tagName !== 'BUTTON' || !hovered.closest('.rc-bsset-panel')) return null;
    const keyData = hovered.dataset, channelCount = this.selectedSize, flowIdentifier = flowId(channelCount), flow = this.flows.get(channelCount)!, transmitter = this.transmitters.get(channelCount)!;
    const does = `The Bit Spitter's own ${channelCount}-channel flow (${flowIdentifier}) and its AES67 transmitter; the Audio Tap plays it`;
    const module = `${MODEL} Bit Spitter SET · ${channelCount} ch`;
    const transmitterRead = `/api/aes67 → transmitters[flow_id = ${flowIdentifier}]`;
    if (keyData.bssetSize) {
      const size = +keyData.bssetSize;
      return { module, does, control: `${size} ch`, value: `${channelCount} ch shown`, range: SPITTER_SIZES.map((size) => `${size} ch`).join(' | '), method: 'LOCAL',
        path: `the flow this set shows (${flowId(size)}); each is its own /api/bitspitter/${size}`, read: '/api/bitspitters → spitters[].channel_count' };
    }
    if (keyData.bssetAct === 'active') {
      return { module, does, control: 'ACTIVE', value: flow.active ? 'playing' : 'off', range: 'true | false', method: 'POST', path: `/api/bitspitter/${channelCount}`,
        body: { active: !flow.active }, read: `/api/bitspitter/${channelCount} → active` };
    }
    if (keyData.bssetAct === 'tx') {
      return { module, does, control: 'TX', value: transmitter.running ? `on air${transmitter.multicast_ip ? `, ${transmitter.multicast_ip}` : ''}` : 'off', range: 'true | false (TX on also makes the flow active)',
        method: 'POST', path: '/api/aes67', body: { flow_id: flowIdentifier, enabled: !transmitter.running }, read: `${transmitterRead}.running` };
    }
    if (keyData.bssetQ) {
      return { module, does, control: 'NETWORK', value: transmitter.quality, range: QUALITIES.map(([value]) => value).join(' | '), method: 'POST', path: '/api/aes67',
        body: { flow_id: flowIdentifier, quality: keyData.bssetQ }, read: `${transmitterRead}.quality` };
    }
    if (keyData.bssetPair === undefined || !keyData.bssetKey || keyData.bssetVal === undefined) return null;
    const key = keyData.bssetKey as keyof Spitter8Pair, pairIndex = +keyData.bssetPair, pair = flow.pairs[pairIndex];
    const group = PAIR_GROUPS.find((candidate) => candidate.key === key);
    if (!group) return null;
    const pairs: (Record<string, unknown> | null)[] = Array.from({ length: pairsFor(channelCount) }, () => null);
    pairs[pairIndex] = { [key]: wire(key, keyData.bssetVal) };
    return { module: `${MODEL} Bit Spitter · ${pairName(channelCount, pairIndex)}`, does, control: group.title,
      value: (pair && group.opts.find(([value]) => lit(key, value, pair))?.[1]) ?? '—', range: group.opts.map(([, label]) => label).join(' | '),
      method: 'POST', path: `/api/bitspitter/${channelCount}`, body: { pairs }, read: `/api/bitspitter/${channelCount} → pairs[${pairIndex}].${key}` };
  }

  /** Draws the pair modules and the SET meter of the selected flow, then paints. Why: a new tab. */
  private render(root: HTMLElement): void {
    const body = root.querySelector('.rc-bsset-panel .rc-bsset-body');
    if (body) body.innerHTML = this.body();
    // The SET module meters the whole flow: one bar for each channel.
    const meter = root.querySelector('.rc-bsset-panel .bs-set-meter');
    if (meter) meter.innerHTML = spitterMeter(flowId(this.selectedSize), Array.from({ length: this.selectedSize }, (_, channelIndex) => channelIndex));
    this.paint(root);
  }

  /**
   * Calls the Tap (GET, or POST with `body`) and gives the JSON (JavaScript Object Notation), or null. It records whether the Tap answers.
   *
   * - `key`: the selector of the key that sent the POST. A 409 refusal (TEST MODE off) puts the yellow dot alarm on it.
   *
   * Why: all Tap calls.
   */
  private async call(path: string, body?: unknown, key?: string): Promise<any> {
    try {
      const response = await fetch(TAP + path, body === undefined ? { cache: 'no-store' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (response.ok) { this.tap = true; return await response.json(); }
      if (response.status === 404) this.tap = false;
      if (response.status === 409 && key) {
        this.tap = true;
        const why = refusedOf(409, await response.json().catch(() => null));
        if (why) keyRefused(this.boundTo?.querySelector('.rc-bsset-panel'), key, why);
      }
    } catch {
      this.tap = false;
    }
    return null;
  }

  /** Keeps a flow's state from a Tap reply. Why: the poll and each POST. */
  private takeFlow(reply: any): void {
    if (reply && typeof reply.channel_count === 'number' && Array.isArray(reply.pairs)) this.flows.set(reply.channel_count, { active: !!reply.active, pairs: reply.pairs });
  }

  /** Keeps the SET transmitters' state from a /api/aes67 reply. Why: the poll and each POST. */
  private takeTransmitters(reply: any): void {
    for (const transmitterReply of Array.isArray(reply?.transmitters) ? reply.transmitters : []) {
      const size = SPITTER_SIZES.find((size) => flowId(size) === transmitterReply.flow_id);
      if (size) this.transmitters.set(size, { running: !!transmitterReply.running, quality: transmitterReply.quality ?? 'good', multicast_ip: transmitterReply.multicast_ip, impairments: transmitterReply.impairments, error: transmitterReply.error });
    }
  }

  /** Reads all flows and transmitters, then paints. Why: the poll. */
  private async refresh(): Promise<void> {
    const [all, transmitterReply] = await Promise.all([this.call('/api/bitspitters'), this.call(`/api/aes67?fields=${TRANSMITTER_PICK.fields}&flow=${TRANSMITTER_PICK.flow}`)]);
    const list: any[] = Array.isArray(all?.spitters) ? all.spitters : [];
    for (const spitter of list) this.takeFlow(spitter);
    if (all) this.refused = list.find((spitter) => spitter && 'refused' in spitter)?.refused ?? null;
    this.takeTransmitters(transmitterReply);
    if (this.boundTo) this.paint(this.boundTo);
  }

  /** Sends a change of flow n and keeps the reply (`key`: the selector of the key that sent it). Why: ACTIVE and each pair key. */
  private async postFlow(channelCount: number, body: unknown, key?: string): Promise<void> {
    this.takeFlow(await this.call(`/api/bitspitter/${channelCount}`, body, key));
    if (this.boundTo) this.paint(this.boundTo);
  }

  /** Sends a change of a transmitter and keeps the reply (`key`: the selector of the key that sent it). Why: `TX` and NETWORK. */
  private async postTransmitter(body: unknown, key?: string): Promise<void> {
    this.takeTransmitters(await this.call('/api/aes67', { ...(body as object), ...TRANSMITTER_PICK }, key));
    if (this.boundTo) this.paint(this.boundTo);
  }

  /** Lights the tabs, keys, rings, rows and lamps from the state. Why: each reply and click. */
  paint(root: HTMLElement): void {
    const panel = root.querySelector('.rc-bsset-panel');
    if (!panel) return;
    const channelCount = this.selectedSize, flow = this.flows.get(channelCount)!, transmitter = this.transmitters.get(channelCount)!, up = this.tap === true;
    // Each ring: the screen shows the state; BACK and NEXT point round the ring. The flow's are green while it is on the wire.
    panel.querySelectorAll<HTMLElement>('.dm-step[data-step]').forEach((stepGroup) => {
      const own = SET_RINGS[stepGroup.dataset.step!];
      if (own) {
        const ring = stepGroup.dataset.step!;
        paintStep(stepGroup, own, ring === 'bsset-q' ? transmitter.quality : String(channelCount), (value) => ({ [ring]: value }), up && flow.active && transmitter.running);
        return;
      }
      const [pairIndex, key] = stepGroup.dataset.step!.split(':') as [string, keyof Spitter8Pair];
      const group = PAIR_GROUPS.find((candidate) => candidate.key === key), pair = flow.pairs[+pairIndex];
      if (group && pair) paintStep(stepGroup, group.opts, group.opts.find(([value]) => lit(key, value, pair))?.[0] ?? '', (value) => stepAttributes(stepGroup.dataset.step!, value));
    });
    panel.querySelectorAll('[data-bsset-row]').forEach((row) => row.classList.toggle('playing', up && flow.active));
    const paintButton = (action: string, on: boolean, yes: string, no: string) => {
      const button = panel.querySelector<HTMLButtonElement>(`[data-bsset-act="${action}"]`);
      if (!button) return;
      button.classList.toggle('active', up && on);
      button.disabled = this.tap === false;
      button.title = up && on ? yes : no;
    };
    paintButton('active', flow.active, 'ACTIVE', 'ACTIVATE');
    paintButton('tx', transmitter.running, 'ON AIR', 'TRANSMIT');
    // TEST MODE (Tap #10): the refused keys keep their yellow alarm until the Tap refuses nothing.
    paintRefused(panel, this.refused);
    // On the wire: where it goes and what the network did to it (only what happened).
    const wireLine = panel.querySelector('#bssetWire');
    if (wireLine) {
      const hits = IMPAIRMENT_LABELS.map(([counter, label]) => [transmitter.impairments?.[counter] ?? 0, label] as const).filter(([count]) => count > 0).map(([count, label]) => `${count} ${label}`);
      wireLine.textContent = up && transmitter.running ? [transmitter.multicast_ip, ...hits].filter(Boolean).join(' · ') : '';
    }
    const statusLine = panel.querySelector('#bssetStatus');
    if (statusLine) {
      statusLine.textContent = this.tap === false ? 'needs the TAP' : transmitter.error ?? '';
      statusLine.classList.toggle('warn', this.tap === false || !!transmitter.error);
    }
  }
}
