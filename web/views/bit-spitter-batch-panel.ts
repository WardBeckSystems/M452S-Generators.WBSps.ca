/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The M452F BATCH (bit flooding; user, 2026-12-06): the Bit Spitter batch. It spreads odd AES67 flows over the
 * multicast blocks (239.255 / .254 / .253 local, 239.192 / .193 / .195 org, 239.1 / 239.100, 232 SSM (Source-Specific Multicast), 233.252 and
 * 224.3 ad hoc, 234 unicast-prefix, 228 / 230 reserved). The flows have 1 to 16 channels, 44.1 to 96 kHz, and 125 µs to
 * 4 millisecond packets; SAP (Session Announcement Protocol) announces each flow.
 *
 * One module: its name is the latching key (lit = the batch on the wire), then one strip for each flow (name, format),
 * in four blocks in quadrants. A strip glows while its flow transmits. The Tap owns the list (wbs_plugin::batch) and
 * plays it: GET / POST /api/batch.
 *
 * Why a separate file: the BATCH face is one job. Used by: views/generators-view.ts.
 */

import { quads, type QuadGroup } from './quads';
import { escapeMarkup } from '../../../src/core/escape-markup';
import type { ApiTarget } from '../../../src/app/api-hover';
import { shownEvery } from '../../../src/modules/visible-loop';
import { tapBase } from '../../../src/core/tap-base';
import { keyRefused, paintRefused, refusedOf } from '../../../src/views/xtm/lib/refused-key';

/** The Tap's address. Why: the BATCH talks to the Tap. */
const TAP = tapBase();

/** One batch flow, as GET /api/batch gives it. Why: the type of the reply. */
interface BatchFlow { flow_id: string; name: string; channels: number; sample_rate: number; ptime_ms: number; running: boolean; error?: string | null }
/** The reply of GET /api/batch. Why: the type of the reply. */
interface Batch { active: boolean; running: boolean; flows: BatchFlow[] }

/** Gives a flow's format on two lines: `8 ch · 44.1k` above `1.09 ms` (`250 µs` below 1 millisecond). Why: the strip. */
const format = (flow: BatchFlow): [string, string] => {
  const packetTimeMilliseconds = flow.ptime_ms;
  return [`${flow.channels} ch · ${flow.sample_rate / 1000}k`, packetTimeMilliseconds < 1 ? `${Math.round(packetTimeMilliseconds * 1000)} µs` : `${+packetTimeMilliseconds.toFixed(2)} ms`];
};
/** Gives the strip's name: the module says BATCH, the strip says the block. Why: no word twice on the face. */
const short = (name: string): string => name.replace(/^Batch /, '');
/** Gives the quadrant of a flow: 239 local, 239 org, the rest of 239 + SSM / GLOP, the others. Why: the strips in four blocks. */
const quadOf = (flow: BatchFlow): number => {
  const [firstOctet, secondOctet] = short(flow.name).split(/[ .]/).map(Number);
  if (firstOctet === 239 && secondOctet >= 253) return 0;
  if (firstOctet === 239 && secondOctet >= 192 && secondOctet <= 195) return 1;
  if (firstOctet === 239 || firstOctet === 232 || firstOctet === 233) return 2;
  return 3;
};

/** The M452F BATCH module: HTML (HyperText Markup Language), click, poll, paint and API (Application Programming Interface) card. Why: generators-view.ts puts it in the SPITTERS bay. */
export class BitSpitterBatchPanel {
  private boundTo?: HTMLElement;
  private st: Batch = { active: false, running: false, flows: [] };
  /** The flow list that the strips show. */
  private drawn = '';
  /** null = not asked yet, false = the Tap did not answer. */
  private tap: boolean | null = null;
  /** The Tap's `refused` (TEST MODE off) from the last reply: undefined = not read yet. Why: paintRefused clears the key alarm when it is null. */
  private refused: string | null | undefined;
  private stopTimer: () => void = () => {};

  /** Gives the HTML of the BATCH module. Why: generators-view.ts puts it in the bay. */
  html(): string {
    return `
        <section class="wbs-mod rc-batch-mod" aria-label="Bit Spitter batch">
          <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>M452F</span></div><div class="wbs-mod-does">BATCH</div>
          <button type="button" class="wbs-key wbs-key-power" data-batch-power="1" title="The batch: every flow on the network, announced on SAP">BATCH</button>
          <div class="rc-batch-strips"></div>
        </section>`;
  }

  /** Connects the BATCH key and polls the Tap while on screen. Why: `build` of the view. */
  bind(root: HTMLElement): void {
    if (this.boundTo === root) return;
    this.boundTo = root;
    root.addEventListener('click', (clickEvent) => {
      const button = (clickEvent.target as Element).closest('button');
      if (!button?.dataset.batchPower || !button.closest('.rc-batch-mod')) return;
      const on = !(this.st.active && this.st.running);
      this.st.active = on; // Light it now; the Tap's answer corrects it.
      this.paint(root);
      void this.call({ active: on });
    });
    this.stopTimer();
    this.stopTimer = shownEvery(root, 2000, () => void this.call()); // Lazy: only while on screen.
  }

  /** Gives the Tap API call of the BATCH key, for the card that a resting pointer opens (XTM (Ward-Beck XTM console) src/app/api-hover.ts). Why: each control shows its API. */
  apiOf(element: Element): ApiTarget | null {
    const hovered = element as HTMLElement;
    if (!hovered.dataset.batchPower || !hovered.closest('.rc-batch-mod')) return null;
    const on = this.st.active && this.st.running, live = this.st.flows.filter((flow) => flow.running).length;
    return { module: 'M452F Bit Flooding BATCH', does: 'Odd AES67 flows across the multicast blocks, 1 to 16 channels, 44.1 to 96 kHz, each announced on SAP',
      control: 'BATCH', value: on ? `on, ${live} of ${this.st.flows.length} flows on the wire` : 'off', range: 'active: true | false · quality: good | bad | ugly (all flows)',
      method: 'POST', path: '/api/batch', body: { active: !on }, read: '/api/batch → active, running, flows[].running' };
  }

  /** Reads (or, with `body`, changes) the batch, keeps the reply, and paints. Why: the poll and the key. */
  private async call(body?: unknown): Promise<void> {
    try {
      const response = await fetch(`${TAP}/api/batch`, body === undefined ? { cache: 'no-store' }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (response.ok) {
        const reply = await response.json();
        if (Array.isArray(reply?.flows)) this.st = { active: !!reply.active, running: !!reply.running, flows: reply.flows };
        this.refused = reply?.refused ?? null;
        this.tap = true;
      } else if (response.status === 409) {
        // TEST MODE off (Tap #10): the Tap did not start the batch. The BATCH key shows the yellow dot alarm.
        const why = refusedOf(409, await response.json().catch(() => null));
        this.st.active = false;
        this.tap = true;
        if (why) keyRefused(this.boundTo?.querySelector('.rc-batch-mod'), '[data-batch-power]', why);
      } else if (response.status === 404) this.tap = false;
    } catch {
      this.tap = false;
    }
    if (this.boundTo) this.paint(this.boundTo);
  }

  /** Draws the strips (when the list changes) and lights the key and the strips. Why: each reply. */
  paint(root: HTMLElement): void {
    const module = root.querySelector('.rc-batch-mod');
    if (!module) return;
    const up = this.tap === true, flows = this.st.flows;
    const key = flows.map((flow) => flow.flow_id).join('|');
    const box = module.querySelector('.rc-batch-strips');
    if (box && key !== this.drawn) {
      this.drawn = key;
      // The flows of a quadrant are lines of ONE scribble strip (two pitches each: the block, then its format).
      const lines: string[][] = [[], [], [], []];
      for (const flow of flows) {
        lines[quadOf(flow)].push(`<div class="wbs-line rc-batch-strip" data-batch-flow="${escapeMarkup(flow.flow_id)}"><b>${escapeMarkup(short(flow.name))}</b>${format(flow).map((line) => `<span>${escapeMarkup(line)}</span>`).join('')}</div>`);
      }
      const quarters = lines.map((quarterLines): QuadGroup[] => (quarterLines.length ? [{ html: `<div class="wbs-mod-grp"><div class="wbs-lines" style="--wbs-span:2">${quarterLines.join('')}</div></div>` }] : [])) as [QuadGroup[], QuadGroup[], QuadGroup[], QuadGroup[]];
      box.innerHTML = flows.length ? quads(quarters) : '';
    }
    const powerKey = module.querySelector<HTMLButtonElement>('[data-batch-power]');
    if (powerKey) {
      powerKey.classList.toggle('active', up && this.st.active && this.st.running);
      powerKey.disabled = this.tap === false;
      powerKey.title = this.tap === false ? 'Needs the TAP' : 'The batch: every flow on the network, announced on SAP';
    }
    paintRefused(module, this.refused);
    // If it glows it goes: a strip glows while its flow is on the wire.
    module.querySelectorAll<HTMLElement>('[data-batch-flow]').forEach((strip) => {
      const flow = flows.find((candidate) => candidate.flow_id === strip.dataset.batchFlow);
      strip.classList.toggle('live', up && !!flow?.running && !flow?.error);
      strip.classList.toggle('warn', up && !!flow?.error);
      strip.title = flow?.error ?? '';
    });
  }
}
