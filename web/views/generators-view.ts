/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The generators' view: it builds every generator module and puts each group in its host tab.
 *
 * - The POD-33 reference tones: four REF modules, to line up to the loudness standards (the REF panel's data is in
 *   pod33-panel.ts). They go to the host's REF TONES tab.
 * - The CBC / Radio-Canada MXL test pattern studio. It goes to the host's MXL tab when the host gives a cbcHost.
 * - The M452S Audio Bit Spitter (bit-set-panel.ts), then the Bit Spitter SET: its 1, 2, 4, 8 and 16-channel flows and
 *   their AES67 transmitters (bit-spitter-set-panel.ts, Tap only), then the BATCH: odd flows across the multicast
 *   blocks (bit-spitter-batch-panel.ts, Tap only).
 * - The arpeggio (arpeggio-panel.ts). It goes to the host's ARPEGGIO tab.
 *
 * The POD-33 and M452S state lives in the Web Router (its CH 3 / CH 4 inputs engage them). Thus these panels read and
 * write it through the router.
 *
 * Why a separate file: this file assembles the panels and owns the POD-33 and CBC behaviour; each other panel is its
 * own file. Used by: index.ts (GeneratorsView), the XTM's src/app.ts.
 */

import type { GeneratorRouter } from '../host';
import { BitSetPanel } from './bit-set-panel';
import { BitSpitterSetPanel } from './bit-spitter-set-panel';
import { BitSpitterBatchPanel } from './bit-spitter-batch-panel';
import { ArpeggioPanel, type MeterRackFactory } from './arpeggio-panel';
import type { Pod33Config } from '../sources/generator-configs';
import { registerApiHover, type ApiTarget } from '../../../src/app/api-hover';
import { shownEvery, shownFrames } from '../../../src/modules/visible-loop';
import { chinClick, chinHtml } from '../../../src/modules/masking-tape';
import { panelHtml, installKnobDefs } from '../../../src/modules/insert-rack';
import { knobDrag, wheelNotches } from '../../../src/modules/knob-drag';
import { ShepardPanel, type BarsFactory } from './shepard-panel';
import { POD_KNOBS, POD_PANEL, podSettings, podTapes, type PodKnob } from './pod33-panel';
import { tapBase } from '../../../src/core/tap-base';

/** The Tap's address. Why: the CBC tools and the POST helper call the Tap. */
const DAEMON = tapBase();

/** The CBC / Radio-Canada MXL test containers, reached through the Tap (/api/cbc/*): [key, label, port]. Why: the service lamps and links. */
const CBC_SERVICES: [string, string, number][] = [
  ['generator', 'Generator', 9600], ['player', 'File Player', 9602], ['webrtc', 'WebRTC', 9601], ['info', 'MXL Info', 9699],
];

/** The reply of GET /api/cbc/status. Why: the type of the reply. */
interface CbcStatus {
  online?: boolean;
  running?: boolean;
  services?: Record<string, { label?: string; port?: number; url?: string; up?: boolean }>;
  patterns?: { video?: string[]; audio?: string[] };
  video_pattern?: string;
  audio_pattern?: string;
  level_db?: number;
  resolution?: string;
  framerate?: string;
  flows?: Record<string, string>;
}

/**
 * The generators' view: the POD-33, the CBC tools, the Bit Spitters and the arpeggio, with their events and paint.
 *
 * Why: the host makes one view and calls `build`.
 */
export class GeneratorsView {
  private unsubscribe?: () => void;
  private bitSet: BitSetPanel;
  /** The host's micro POD-22 bars (the spitters' meters). */
  private meters?: MeterRackFactory;
  private bitSet8 = new BitSpitterSetPanel();
  private batch = new BitSpitterBatchPanel();
  private arp = new ArpeggioPanel();
  /** The two Shepard diagonals beside the PHASE meter. Why: POD-33A and POD-33D are one panel. */
  private shepard = new ShepardPanel();
  private cbc: CbcStatus = {};
  private stopCbc: () => void = () => {};
  private cbcBusy = false;

  /** The home of the CBC panel: the host's MXL tab when given, else this view. */
  private cbcRoot: HTMLElement;
  /** The home of the POD-33: the host's REF TONES tab when given, else this view. */
  private podRoot: HTMLElement;

  /**
   * Makes the view. `cbcHost` null removes the CBC tools; `podHost` and `arpHost` are the host's tabs; `podMeter` draws
   * a REF's meter. Why: the host gives its tabs and meters.
   */
  constructor(private container: HTMLElement, private router: GeneratorRouter, private cbcHost?: HTMLElement | null, meters?: MeterRackFactory, private podHost?: HTMLElement | null, private arpHost?: HTMLElement | null,
    private podMeter?: (host: HTMLElement, n: number) => () => void) {
    this.bitSet = new BitSetPanel(router);
    this.arp.meters = meters;
    this.meters = meters;
    this.cbcRoot = container;
    this.podRoot = container;
    // One API-hover resolver for the view; each panel answers for its own keys.
    registerApiHover((el) => this.apiOf(el));
  }

  /** Gives the Tap API call of a generator control, for the card that a resting pointer opens (XTM src/app/api-hover.ts). Why: each control shows its API. */
  private apiOf(el: Element): ApiTarget | null {
    return this.podApi(el) ?? this.cbcApi(el) ?? this.bitSet.apiOf(el) ?? this.bitSet8.apiOf(el) ?? this.batch.apiOf(el) ?? this.arp.apiOf(el);
  }

  /** Gives the API call of a POD-33 REF key or knob (POST /api/test_tone, as the Web Router's toneBody builds it). Why: the API hover. */
  private podApi(el: Element): ApiTarget | null {
    const h = el as HTMLElement, d = h.dataset;
    if (!this.podRoot.contains(h)) return null;
    const ref = d.irMod?.match(/^POD(\d)$/)?.[1];
    if (ref === undefined) return null;
    const r = this.router, n = +ref, on = this.refOn(n);
    const o: Pod33Config = { ...r.pod33Config, ...(r.pod33Outputs?.[n] ?? {}) };
    const tone = (c: Pod33Config, restart: boolean) => ({ freq: c.freq, freq_r: c.freqR ?? null, level_db: c.levelDb, channel: c.channelMode,
      beep_hz: c.beep ?? 0, beep_left: !!c.beepLeft, pps: c.pps ?? 0, restart });
    const module = `POD-33 Reference Tone · REF ${n + 1}`;
    const does = 'Four reference tones to line up to the loudness standards, each its own generator on the Audio Tap (wbs-flow-ref-tone, -2, -3, -4)';
    const FIELDS: Record<string, string> = { fl: 'freq', fr: 'freq_r', lvl: 'level_db', ch: 'channel', beep: 'beep_hz, pps', lonly: 'beep_left' };
    const key = d.irKey ?? '', k = POD_KNOBS.find((x) => x.key === key);
    let control: string, value: string, range: string, patch: Partial<Pod33Config>;
    if (k) [control, value, range, patch] = [k.label, k.legends[k.pos(o)], `${k.legends.join(' | ')}${key === 'lvl' ? ' (OFF stops this REF, a level plays it)' : ''}`, {}];
    else if (key === 'lonly') [control, value, range, patch] = ['L ONLY', o.beepLeft ? 'left beeps' : 'both', 'true | false', { beepLeft: !o.beepLeft }];
    else return null;
    const body = { ref: n, ...tone({ ...o, ...patch }, true) };
    const read = `/api/test_tone → ${FIELDS[key]}`;
    // A REF that does not play: the page keeps the setting. The body is what POST /api/test_tone sends when it plays (a POST plays it).
    return on ? { module, does, control, value, range, method: 'POST', path: '/api/test_tone', body, read }
      : { module, does, control, value, range, method: 'LOCAL', path: `kept in the page for REF ${n + 1}; REF ${n + 1} on sends it: POST /api/test_tone`, body, read };
  }

  /** Gives the API call of a CBC / Radio-Canada MXL test tool control (/api/cbc/*). Why: the API hover. */
  private cbcApi(el: Element): ApiTarget | null {
    const h = el as HTMLElement;
    const ours = h.id === 'btnCbcPipeline' || h.hasAttribute('data-cbc-svc') || h.hasAttribute('data-cbc-lvl') || h.id === 'rcCbcVideoSelect' || h.id === 'rcCbcAudioSelect';
    if (!ours || !this.cbcRoot.contains(h)) return null;
    const st = this.cbc;
    const module = 'CBC / Radio-Canada MXL Test Tools';
    const does = 'The CBC test generator, file player, WebRTC and MXL Info containers, reached through the Audio Tap';
    if (h.id === 'btnCbcPipeline') {
      return { module, does, control: 'PIPELINE', value: st.running ? 'running' : st.online ? 'stopped' : 'generator not reachable', range: 'start | stop',
        method: 'POST', path: `/api/cbc/pipeline/${st.running ? 'stop' : 'start'}`, body: {}, read: '/api/cbc/status → running' };
    }
    if (h.dataset.cbcLvl !== undefined) {
      return { module, does, control: 'AUDIO LEVEL', value: typeof st.level_db === 'number' ? `${st.level_db} dBFS` : '—', range: 'dBFS',
        method: 'POST', path: '/api/cbc/audio_level', body: { level_db: parseFloat(h.dataset.cbcLvl) }, read: '/api/cbc/status → level_db' };
    }
    if (h.tagName === 'SELECT') {
      const target = h.id === 'rcCbcVideoSelect' ? 'video' : 'audio';
      return { module, does, control: `${target.toUpperCase()} PATTERN`, value: (target === 'video' ? st.video_pattern : st.audio_pattern) ?? '—',
        range: st.patterns?.[target]?.join(' | '), method: 'POST', path: '/api/cbc/pattern',
        body: { target, pattern: (h as HTMLSelectElement).value || '<name from status.patterns>' }, read: `/api/cbc/status → ${target}_pattern` };
    }
    const k = h.dataset.cbcSvc!, svc = st.services?.[k];
    return { module, does, control: svc?.label ?? k, value: svc?.up ? 'up' : 'down', range: 'up | down (click opens it)', method: 'GET', path: '/api/cbc/status',
      read: `/api/cbc/status → services.${k}.up` };
  }

  /**
   * Draws the meter of each spitter ([data-bs-flow] on top of its module): bars from the host, drawn each frame while
   * the tab shows. A module drawn again (the SET's flow size) gets new bars.
   *
   * Why: "each spitter needs a meter" (user, 2026-12-03).
   */
  private spitterMeters(): void {
    const make = this.meters;
    const root = this.container;
    if (!make) { root.querySelectorAll('.bs-meter').forEach((m) => m.remove()); return; }
    const draws = new Map<HTMLElement, () => void>();
    // Find the meter hosts again only when the modules are drawn again (a mutation), not at each frame.
    let stale = true;
    const stretched = new WeakSet<HTMLElement>();
    new MutationObserver(() => { stale = true; }).observe(root, { childList: true, subtree: true });
    // Lazy: a frame loop only while the spitters are on screen.
    shownFrames(root, () => {
      if (stale) {
        stale = false;
        for (const h of draws.keys()) if (!h.isConnected) draws.delete(h);
        root.querySelectorAll<HTMLElement>('[data-bs-flow]').forEach((h) => {
          if (draws.has(h)) return;
          draws.set(h, make(h, h.dataset.bsFlow!));
        });
      }
      draws.forEach((d, h) => {
        d();
        // The bars fill their slots (the POD-22 draws them at its own aspect): one time, at the first draw.
        if (stretched.has(h)) return;
        // Pairs with their scale (the 5.1 strip's look) keep their aspect: the numbers are not stretched.
        if (h.classList.contains('p22m-wide')) { stretched.add(h); return; }
        h.querySelectorAll('svg:not([preserveAspectRatio])').forEach((v) => { v.setAttribute('preserveAspectRatio', 'none'); stretched.add(h); });
      });
    });
  }

  /** Draws all modules, moves each group to its host tab, and connects the events, meters and polls. Why: the host calls it one time. */
  build(): void {
    installKnobDefs(); // The knobs' gradients, one time in the document.
    this.container.innerHTML = this.renderHtml();
    const cbcPanel = this.container.querySelector('.rc-cbc-studio-panel');
    // cbcHost null: the host has no CBC test tools (removed, not polled).
    if (this.cbcHost === null) cbcPanel?.remove();
    else if (this.cbcHost && cbcPanel) {
      this.cbcHost.replaceChildren(cbcPanel);
      this.cbcRoot = this.cbcHost;
    }
    // The POD-33 in its own tab (REF TONES), in the same rack style.
    const podPanel = this.container.querySelector('.rc-pod33-panel');
    if (this.podHost && podPanel) {
      this.podHost.replaceChildren(podPanel); // The bay is the whole tab.
      this.podRoot = this.podHost;
    }
    // A stereo VU on each reference tone, from the host (the router's meter for that tone).
    const vus = [...(this.podRoot.querySelectorAll<HTMLElement>('[data-pod-vu]'))];
    if (this.podMeter && vus.length) {
      const draws = vus.map((h) => {
        const n = +h.dataset.podVu!, draw = this.podMeter!(h, n);
        // REF n on masking tape on the black of its meter (a click writes on it).
        return () => {
          draw();
          const m = h.querySelector('.wr-sq-meter');
          if (m && !m.querySelector('[data-chin]')) m.insertAdjacentHTML('beforeend', chinHtml(podTapes, `ref${n}`, `REF ${n + 1}`, 'wr-sq-tag'));
        };
      });
      if (!this.podRoot.dataset.chins) {
        this.podRoot.dataset.chins = '1';
        this.podRoot.addEventListener('click', (e) => { chinClick(e, podTapes); }, true);
      }
      const scopes = [...this.podRoot.querySelectorAll<HTMLCanvasElement>('[data-pod-scope]')];
      shownFrames(this.podRoot, () => { draws.forEach((d) => d()); scopes.forEach((c) => this.drawScope(c)); }); // Lazy: only while the POD-33 is on screen.
    } else vus.forEach((h) => h.remove());
    // The arpeggio in its own tab, in the same rack style.
    const arpPanel = this.container.querySelector('.rc-arp-panel');
    let arpRoot: HTMLElement = this.container;
    if (this.arpHost && arpPanel) {
      this.arpHost.replaceChildren(arpPanel); // The bay is the whole tab.
      arpRoot = this.arpHost;
    }
    this.shepard.bind(this.podRoot, this.meters as BarsFactory | undefined);
    this.attachEvents();
    this.bitSet.bind(this.container);
    this.bitSet8.bind(this.container);
    this.batch.bind(this.container);
    this.spitterMeters();
    this.arp.bind(arpRoot);
    if (this.cbcHost !== null) this.startCbcPolling();
    this.unsubscribe?.();
    this.unsubscribe = this.router.onChange(() => this.refresh());
    this.refresh();
  }

  /** Gives the HTML of all panels. Why: `build` draws it, then moves each group to its tab. */
  private renderHtml(): string {
    const r = this.router;
    return `
      <div class="routing-console-rack">
        <div class="routing-aux-panels">
        <!-- POD-33 REFERENCE TONE GENERATOR -->
        <div class="rc-pod33-panel wbs-bay" aria-label="POD-33 reference tones">
          <!-- Only modules (the global WBS module kit): four REF modules, each its meter on top (REF n on masking tape
               on the meter's black), then LEVEL (its on / off), FREQUENCY, CHANNEL / BEEP, L ONLY (user, 2026-12-08) -->
          ${[0, 1, 2, 3].map((n) => `
              <section class="wbs-mod rc-pod-out" data-pod-row="${n}">
                <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>POD-33</span></div><div class="wbs-mod-does">REFERENCE TONE</div>
                <div class="wbs-mod-meter rc-pod-vu" data-pod-vu="${n}"></div>
                <div class="wbs-mod-grp ir-panel-grp">${panelHtml({ id: `POD${n}` }, POD_PANEL, podSettings({ ...r.pod33Config, ...(r.pod33Outputs?.[n] ?? {}) }), { scope: `<canvas class="rc-pod-scope" data-pod-scope="${n}" aria-label="REF ${n + 1} scope"></canvas>` })}</div>
              </section>`).join('<i class="wbs-spacer" aria-hidden="true"></i>')}<i class="wbs-spacer" aria-hidden="true"></i>${this.shepard.html()}
        </div>
        </div>

        <!-- CBC / RADIO-CANADA MXL TEST GENERATOR & PATTERN STUDIO -->
        <div class="rc-cbc-studio-panel">
          <div class="rc-cbc-header">
            <div class="rc-cbc-title">
              <a href="${DAEMON}/CBC" target="_blank" rel="noopener" title="Every CBC / Radio-Canada test tool on one page (patterns, level, flows, Generator, WebRTC, File Player, MXL Info): the TAP's /CBC, driven by /api/cbc"><strong>CBC / RADIO-CANADA MXL TEST TOOLS ↗</strong></a>
            </div>
            <div class="rc-cbc-svcs" id="rcCbcSvcs">
              ${CBC_SERVICES.map(([k, label, port]) => `<a class="rc-cbc-svc" data-cbc-svc="${k}" href="http://localhost:${port}" target="_blank" rel="noopener" title="${label} (:${port})"><span class="rc-led-dot"></span>${label}</a>`).join('')}
              <button type="button" class="rc-power-btn" id="btnCbcPipeline" title="Start / stop the CBC test generator pipeline">○ START</button>
            </div>
          </div>

        </div>
        <div class="wbs-bay rc-spitters-bay">${this.bitSet.html()}<i class="wbs-spacer" aria-hidden="true"></i>${this.bitSet8.html()}<i class="wbs-spacer" aria-hidden="true"></i>${this.batch.html()}</div>
${this.arp.html()}
        </div>
      </div>
    `;
  }

  /** Sends a POST to the Tap and ignores the reply. Why: the CBC level and pattern controls. */
  private post(path: string, body: unknown): void {
    fetch(`${DAEMON}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => {});
  }

  /** Connects the clicks of the POD-33 and the CBC tools, the REF knobs and the CBC pattern lists. Why: `build`. */
  private attachEvents(): void {
    const r = this.router;
    const roots = [...new Set([this.container, this.cbcRoot, this.podRoot])];

    const onClick = (root: HTMLElement) => (e: Event) => {
      const t = (e.target as HTMLElement).closest('button');
      if (!t || !root.contains(t)) return;
      const d = t.dataset;
      if (t.id === 'btnTogglePod33') return r.setPod33(!r.pod33Engaged);
      if (t.id === 'btnCbcPipeline') return this.toggleCbcPipeline();
      if (d.podRef !== undefined) return r.setPod33Config({ refClock: d.podRef as any });
      const out = d.podOut !== undefined ? +d.podOut : d.irMod?.startsWith('POD') ? +d.irMod.slice(3) : r.pod33Out ?? 0;
      const setOut = (patch: any) => (r.setPod33Output ? r.setPod33Output(out, patch) : r.setPod33Config(patch));
      if (d.irKey === 'lonly' && d.irMod?.startsWith('POD')) return setOut({ beepLeft: !(r.pod33Outputs?.[out] as any)?.beepLeft });
      if (d.cbcLvl !== undefined) {
        const lvl = parseFloat(d.cbcLvl);
        this.cbcRoot.querySelectorAll('[data-cbc-lvl]').forEach((b) => b.classList.toggle('active', b === t));
        this.post('/api/cbc/audio_level', { level_db: lvl });
      }
    };
    roots.forEach((root) => root.addEventListener('click', onClick(root)));
    this.attachKnobs(this.podRoot);

    const onPattern = (target: 'video' | 'audio') => (e: Event) =>
      this.post('/api/cbc/pattern', { target, pattern: (e.target as HTMLSelectElement).value });
    this.cbcRoot.querySelector('#rcCbcVideoSelect')?.addEventListener('change', onPattern('video'));
    this.cbcRoot.querySelector('#rcCbcAudioSelect')?.addEventListener('change', onPattern('audio'));
  }

  /* ---------------- The CBC / Radio-Canada MXL test generators ---------------- */

  /** Polls /api/cbc/status each 2.5 s while the CBC panel is on screen. Why: "lazy off screen". */
  private startCbcPolling(): void {
    this.stopCbc();
    this.stopCbc = shownEvery(this.cbcRoot, 2500, () => this.pollCbc()); // Lazy: only while on screen.
  }

  /** Reads the CBC status and paints it. Why: the poll and the end of a pipeline change. */
  private async pollCbc(): Promise<void> {
    try {
      const res = await fetch(`${DAEMON}/api/cbc/status`, { cache: 'no-store' });
      this.cbc = res.ok ? await res.json() : {};
    } catch {
      this.cbc = {}; // The Tap does not run.
    }
    this.paintCbc();
  }

  /** Starts or stops the CBC generator pipeline. Why: the PIPELINE key. */
  private async toggleCbcPipeline(): Promise<void> {
    if (this.cbcBusy) return;
    this.cbcBusy = true;
    this.paintCbc();
    try {
      await fetch(`${DAEMON}/api/cbc/pipeline/${this.cbc.running ? 'stop' : 'start'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
    } catch { /* The Tap is off: the paint shows it. */ }
    this.cbcBusy = false;
    await this.pollCbc();
  }

  /** Paints the CBC lamps, the PIPELINE key, the pattern lists, the flows and the level keys. Why: each status. */
  private paintCbc(): void {
    const root = this.cbcRoot, st = this.cbc;
    const daemon = st.online !== undefined;
    CBC_SERVICES.forEach(([k, label, port]) => {
      const a = root.querySelector<HTMLAnchorElement>(`[data-cbc-svc="${k}"]`);
      if (!a) return;
      const svc = st.services?.[k];
      const up = svc ? !!svc.up : k === 'generator' && !!st.online;
      a.classList.toggle('up', up);
      a.querySelector('.rc-led-dot')?.classList.toggle('lit-green', up);
      if (svc?.url) a.href = svc.url;
      a.title = `${svc?.label ?? label} (:${svc?.port ?? port}) — ${!daemon ? 'daemon offline' : up ? 'up' : 'down'}`;
    });
    const btn = root.querySelector<HTMLButtonElement>('#btnCbcPipeline');
    if (btn) {
      btn.disabled = !st.online || this.cbcBusy;
      btn.classList.toggle('active', !!st.running);
      btn.textContent = this.cbcBusy ? '… WAIT' : st.running ? '● RUNNING' : '○ START';
      btn.title = !daemon ? 'Daemon offline (localhost:8467)' : !st.online ? 'Generator container (:9600) not reachable'
        : st.running ? 'Stop the CBC test generator pipeline' : 'Start the CBC test generator pipeline';
    }
    const fill = (id: string, list: string[] | undefined, cur: string | undefined) => {
      const sel = root.querySelector<HTMLSelectElement>(`#${id}`);
      if (!sel || !list?.length || document.activeElement === sel) return;
      const key = list.join('|');
      if (sel.dataset.key !== key) {
        sel.innerHTML = list.map((p) => `<option value="${p.replace(/"/g, '&quot;')}">${p}</option>`).join('');
        sel.dataset.key = key;
      }
      if (cur && list.includes(cur)) sel.value = cur;
    };
    fill('rcCbcVideoSelect', st.patterns?.video, st.video_pattern);
    fill('rcCbcAudioSelect', st.patterns?.audio, st.audio_pattern);
    const flows = st.flows ?? {};
    const short = (u?: string) => (u ? u.slice(0, 8) + '…' : '');
    const vid = root.querySelector('#rcCbcVideoFlow');
    if (vid) {
      vid.textContent = flows.video ? `${short(flows.video)} · ${st.resolution ?? ''} @ ${st.framerate ?? ''}` : '';
      (vid as HTMLElement).title = flows.video ?? '';
    }
    const aud = root.querySelector('#rcCbcAudioFlow');
    if (aud) {
      const ids = ['audio1', 'audio2'].filter((k) => flows[k]);
      aud.textContent = ids.map((k) => short(flows[k])).join(' · ');
      (aud as HTMLElement).title = ids.map((k) => `${k}: ${flows[k]}`).join('\n');
    }
    if (typeof st.level_db === 'number') {
      root.querySelectorAll('[data-cbc-lvl]').forEach((b) =>
        b.classList.toggle('active', Math.abs(+b.getAttribute('data-cbc-lvl')! - st.level_db!) < 0.05));
    }
  }

  /** The size of each scope, as its ResizeObserver last gave it (a clientWidth read at each frame forced a layout at
   *  each frame: XTM#70, a trace 2026-12-11). */
  private scopeSize = new WeakMap<HTMLCanvasElement, [number, number]>();
  /** The ResizeObserver of the scopes. Why: it keeps `scopeSize` without a layout read at each frame. */
  private scopeRo = new ResizeObserver((es) => es.forEach((e) => this.scopeSize.set(e.target as HTMLCanvasElement, [e.contentRect.width, e.contentRect.height])));
  /**
   * Draws a REF's scope (user, 2026-12-08: "a small oscilloscope animated to represent the signal … this can be a real
   * scope"): the waveform that the Tap makes from the REF's settings, L and R, triggered on L. It shows the frequencies,
   * the level (full screen = −12 dBFS; louder clips at the edge), CHANNEL (L / R only, Ø = R inverted) and the BEEP /
   * PPS gaps on the clock.
   *
   * Why: the user can see what each REF sends.
   */
  private drawScope(c: HTMLCanvasElement): void {
    const n = +c.dataset.podScope!, r = this.router, o = { ...r.pod33Config, ...(r.pod33Outputs?.[n] ?? {}) };
    const size = this.scopeSize.get(c);
    if (!size) { this.scopeSize.set(c, [0, 0]); this.scopeRo.observe(c); return; }
    const dpr = window.devicePixelRatio || 1, w = Math.round(size[0] * dpr), h = Math.round(size[1] * dpr);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(80, 220, 140, 0.16)'; g.lineWidth = 1;
    for (let i = 1; i < 8; i++) { const x = Math.round((w * i) / 8) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let i = 1; i < 4; i++) { const y = Math.round((h * i) / 4) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    const on = this.refOn(n) && !!o.freq && o.levelDb > -100;
    const now = Date.now() / 1000;
    const gap = o.pps ? (now * o.pps) % 1 >= Math.max(0.1, 0.01 * o.pps) : !!o.beep && (now * o.beep) % 1 >= 0.5;
    const a = on ? Math.min(1, 10 ** ((o.levelDb + 12) / 20)) : 0;
    const fL = o.freq || 1000, fR = o.freqR || fL, m = o.channelMode;
    const aL = m === 'right' || gap ? 0 : a, aR = m === 'left' || (gap && !o.beepLeft) ? 0 : a * (m === 'invert' ? -1 : 1);
    const span = 3 / Math.min(fL, fR); // Three cycles of the lower tone across the screen.
    const trace = (amp: number, f: number, col: string, dy: number) => {
      g.strokeStyle = col; g.lineWidth = 1.4 * dpr; g.shadowColor = col; g.shadowBlur = 4 * dpr; g.beginPath();
      const pts = Math.max(120, w);
      for (let i = 0; i <= pts; i++) {
        const t = (i / pts) * span, y = h / 2 + dy - amp * Math.sin(2 * Math.PI * f * t) * (h / 2 - 2 * dpr);
        if (i) g.lineTo((i / pts) * w, y); else g.moveTo(0, y);
      }
      g.stroke(); g.shadowBlur = 0;
    };
    trace(aR, fR, '#ffb347', 0);
    trace(aL, fL, '#5dff9b', 0);
  }

  /** Is true when REF n plays. Why: the glow, the scope and the LEVEL knob's on / off. */
  private refOn(n: number): boolean {
    const r = this.router;
    // Each REF is its own generator (user, 2026-12-09: "none of these should work in partnership with one another").
    if (r.pod33On) return !!r.pod33On[n];
    return !!r.pod33Engaged && (r.pod33Out ?? 0) === n;
  }

  /**
   * Turns REF n on or off from its LEVEL knob (user, 2026-12-03: "REF 1 turns on 2 3 4"; 2026-12-08: the red knob is
   * the on / off). It plays that output, and only its module glows. Again while it plays: the POD-33 stops.
   *
   * Why: each REF starts and stops by itself.
   */
  private toggleRef(n: number): void {
    const r = this.router;
    if (r.setPod33Ref) return r.setPod33Ref(n, !this.refOn(n));
    if (this.refOn(n)) return r.setPod33(false);
    if (r.playPod33Output) return r.playPod33Output(n);
    r.setPod33(true); // An older host without play for each output: the POD-33 as one unit.
  }

  /** Paints a knob at position i: its pointer turned (300° of travel, as panelHtml draws it), its reading in the tooltip. Why: each turn and refresh. */
  private paintKnob(el: HTMLElement, k: PodKnob, i: number): void {
    const a = -150 + (300 * i) / (k.legends.length - 1);
    el.querySelectorAll('.ir-rot').forEach((g) => g.setAttribute('transform', `rotate(${a.toFixed(1)})`));
    el.setAttribute('aria-valuenow', String(i));
    el.setAttribute('aria-valuetext', k.legends[i]);
    el.title = `${k.label} ${k.legends[i]}`;
  }

  /** Turns a REF knob to position i (clamped) and sets its REF's config from the position. Why: the drag, the wheel and the keys. */
  private turnPod(el: HTMLElement, i: number): void {
    const r = this.router, n = +el.dataset.irMod!.slice(3), k = POD_KNOBS.find((x) => x.key === el.dataset.irKey);
    if (!k) return;
    const o: Pod33Config = { ...r.pod33Config, ...(r.pod33Outputs?.[n] ?? {}) };
    const v = Math.max(0, Math.min(k.legends.length - 1, Math.round(i)));
    if (v === k.pos(o)) return;
    const patch = k.set(v, o);
    if (r.setPod33Output) r.setPod33Output(n, patch); else r.setPod33Config(patch);
    this.paintKnob(el, k, v);
    // LEVEL is the on / off: OFF stops this REF, a level plays it.
    if (k.key === 'lvl') {
      if (!v && this.refOn(n)) { if (r.setPod33Ref) r.setPod33Ref(n, false); else r.setPod33(false); }
      else if (v && !this.refOn(n)) this.toggleRef(n);
    }
  }

  /** Connects the REF knobs by the drag law (src/modules/knob-drag.ts): a drag up / down moves one position for each 24 px; the wheel or the arrow keys move one position. Why: the knobs work by mouse, finger and keyboard. */
  private attachKnobs(root: HTMLElement): void {
    const knobAt = (e: Event) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('.ir-pknob[data-ir-mod^="POD"]');
      return el && root.contains(el) ? el : null;
    };
    const now = (el: HTMLElement) => +(el.getAttribute('aria-valuenow') ?? 0);
    root.addEventListener('pointerdown', (e) => {
      const el = knobAt(e), k = el && POD_KNOBS.find((x) => x.key === el.dataset.irKey);
      if (!el || !k || e.button > 0) return;
      knobDrag(e, el, { steps: k.legends.length, from: now(el), to: (i) => this.turnPod(el, i) });
    });
    root.addEventListener('wheel', (e) => {
      const el = knobAt(e);
      if (!el) return;
      e.preventDefault();
      const d = wheelNotches(e);
      if (d) this.turnPod(el, now(el) + d);
    }, { passive: false });
    root.addEventListener('keydown', (e) => {
      const el = knobAt(e), d = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
      if (!el || !d) return;
      e.preventDefault();
      this.turnPod(el, now(el) + d);
    });
  }

  /** Paints the router's state on the POD-33 modules, then each panel. Why: each router change. */
  private refresh(): void {
    const root = this.podRoot;
    const r = this.router;
    const pc = r.pod33Config;

    const pod = root.querySelector('#btnTogglePod33');
    if (pod) {
      pod.classList.toggle('active', r.pod33Engaged);
      pod.textContent = r.pod33Engaged ? '● POD-33 ACTIVE' : '○ ACTIVATE POD-33';
    }
    const mark = (attr: string, match: (v: string) => boolean) =>
      root.querySelectorAll(`[${attr}]`).forEach((b) => b.classList.toggle('active', match(b.getAttribute(attr)!)));
    mark('data-pod-ref', (v) => v === pc.refClock);
    // Each REF's knobs and L ONLY key from its own settings.
    root.querySelectorAll<HTMLElement>('[data-pod-row]').forEach((row) => {
      const n = +row.dataset.podRow!;
      const o: Pod33Config = { ...pc, ...(r.pod33Outputs?.[n] ?? {}) };
      row.classList.toggle('playing', this.refOn(n));
      POD_KNOBS.forEach((k) => {
        const el = row.querySelector<HTMLElement>(`.ir-pknob[data-ir-key="${k.key}"]`);
        if (el) this.paintKnob(el, k, k.pos(o));
      });
      row.querySelector('[data-ir-key="lonly"].ir-push')?.classList.toggle('active', !!o.beepLeft);
      row.querySelector('.ir-led')?.classList.toggle('lit', !!o.beepLeft);
      // A REF with LEVEL off: the rest of its panel is dim. The LEVEL knob turns it on again.
      row.querySelectorAll('.ir-p:not([data-ir-key="lvl"])').forEach((p) => p.classList.toggle('rc-pod-dim', o.levelDb <= -100));
    });
    root.querySelectorAll('[data-pod-ref] .rc-led-dot').forEach((dot) =>
      dot.classList.toggle('lit-green', dot.parentElement?.getAttribute('data-pod-ref') === pc.refClock));
    this.bitSet.paint(this.container);
    this.bitSet8.paint(this.container);
    this.batch.paint(this.container);
    this.arp.paint();
  }
}
