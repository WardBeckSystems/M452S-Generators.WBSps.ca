/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The generators' view: it builds every generator module and puts each group in its host tab.
 *
 * - The POD-33 reference tones: four reference tone modules, to line up to the loudness standards (the reference tone
 *   panel's data is in pod33-panel.ts). They go to the host's `REF TONES` tab.
 * - The CBC (Canadian Broadcasting Corporation) / Radio-Canada MXL (Media eXchange Layer) test pattern studio. It goes to the host's MXL tab when the host gives a cbcHost.
 * - The M452S Audio Bit Spitter (bit-set-panel.ts), then the Bit Spitter SET: its 1, 2, 4, 8 and 16-channel flows and
 *   their AES67 transmitters (bit-spitter-set-panel.ts, Tap only), then the BATCH: odd flows across the multicast
 *   blocks (bit-spitter-batch-panel.ts, Tap only).
 * - The arpeggio (arpeggio-panel.ts). It goes to the host's ARPEGGIO tab.
 *
 * The POD-33 and M452S state lives in the Web Router (its `CH 3` / `CH 4` inputs engage them). Thus these panels read and
 * write it through the router.
 *
 * Why a separate file: this file assembles the panels and owns the POD-33 and CBC behaviour; each other panel is its
 * own file. Used by: index.ts (GeneratorsView), the XTM's (Ward-Beck XTM console) src/app.ts.
 */

import type { GeneratorRouter } from '../host';
import { BitSetPanel } from './bit-set-panel';
import { BitSpitterSetPanel } from './bit-spitter-set-panel';
import { BitSpitterBatchPanel } from './bit-spitter-batch-panel';
import { ArpeggioPanel, type MeterRackFactory } from './arpeggio-panel';
import type { Pod33Settings } from '../sources/generator-configs';
import { registerApiHover, type ApiTarget } from '../../../src/app/api-hover';
import { shownEvery, shownFrames } from '../../../src/modules/visible-loop';
import { chinClick, chinHtml } from '../../../src/modules/masking-tape';
import { panelHtml, installKnobDefs } from '../../../src/modules/insert-rack';
import { knobDrag, wheelNotches } from '../../../src/modules/knob-drag';
import { ShepardPanel, type BarsFactory } from './shepard-panel';
import { POD_KNOBS, POD_PANEL, podSettings, podTapes, type PodKnob } from './pod33-panel';
import { tapBase } from '../../../src/core/tap-base';
import { escapeMarkup } from '../../../src/core/escape-markup';
import { identityGate } from '../../../src/core/tone-identity';

/** The Tap's address. Why: the CBC tools and the POST helper call the Tap. */
const DAEMON = tapBase();

/** The CBC / Radio-Canada MXL test containers, reached through the Tap (/api/cbc/*): [key, label, port]. Why: the service lamps and links. */
const CBC_SERVICES: [string, string, number][] = [
  ['generator', 'Generator', 9600], ['player', 'File Player', 9602], ['webrtc', 'WebRTC', 9601], ['info', 'MXL Info', 9699],
];

/** The reply of GET /api/cbc/status. Why: the type of the reply. */
interface CbcReply {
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
  private arpeggio = new ArpeggioPanel();
  /** The two Shepard diagonals after the POD-33 tones. Why: POD-33A and POD-33D are one panel. */
  private shepard = new ShepardPanel();
  private cbc: CbcReply = {};
  private stopCbc: () => void = () => {};
  private cbcBusy = false;

  /** The home of the CBC panel: the host's MXL tab when given, else this view. */
  private cbcRoot: HTMLElement;
  /** The home of the POD-33: the host's `REF TONES` tab when given, else this view. */
  private podRoot: HTMLElement;

  /**
   * Makes the view. `cbcHost` null removes the CBC tools; `podHost` and `arpeggioHost` are the host's tabs; `podMeter` draws
   * a reference tone's meter. Why: the host gives its tabs and meters.
   */
  constructor(private container: HTMLElement, private router: GeneratorRouter, private cbcHost?: HTMLElement | null, meters?: MeterRackFactory, private podHost?: HTMLElement | null, private arpeggioHost?: HTMLElement | null,
    private podMeter?: (host: HTMLElement, referenceIndex: number) => () => void) {
    this.bitSet = new BitSetPanel(router);
    this.arpeggio.meters = meters;
    this.meters = meters;
    this.cbcRoot = container;
    this.podRoot = container;
    // One API-hover resolver for the view; each panel answers for its own keys.
    registerApiHover((element) => this.apiOf(element));
  }

  /** Gives the Tap API (Application Programming Interface) call of a generator control, for the card that a resting pointer opens (XTM src/app/api-hover.ts). Why: each control shows its API. */
  private apiOf(element: Element): ApiTarget | null {
    return this.podApi(element) ?? this.cbcApi(element) ?? this.bitSet.apiOf(element) ?? this.bitSet8.apiOf(element) ?? this.batch.apiOf(element) ?? this.arpeggio.apiOf(element);
  }

  /** Gives the API call of a POD-33 reference tone key or knob (POST /api/test_tone, as the Web Router's toneBody builds it). Why: the API hover. */
  private podApi(element: Element): ApiTarget | null {
    const hovered = element as HTMLElement, keyData = hovered.dataset;
    if (!this.podRoot.contains(hovered)) return null;
    const referenceText = keyData.irMod?.match(/^POD(\d)$/)?.[1];
    if (referenceText === undefined) return null;
    const router = this.router, referenceIndex = +referenceText, on = this.isReferenceOn(referenceIndex);
    const settings: Pod33Settings = { ...router.pod33Configuration, ...(router.pod33Outputs?.[referenceIndex] ?? {}) };
    const tone = (settings: Pod33Settings, restart: boolean) => ({ freq: settings.freq, freq_r: settings.freqR ?? null, level_db: settings.levelDb, channel: settings.channelMode,
      beep_hz: settings.beep ?? 0, beep_left: !!settings.beepLeft, pps: settings.pps ?? 0, identity: settings.identity ?? 'none', restart });
    const module = `POD-33 Reference Tone · REF ${referenceIndex + 1}`;
    const does = 'Four reference tones to line up to the loudness standards, each its own generator on the Audio Tap (wbs-flow-ref-tone, -2, -3, -4)';
    const FIELDS: Record<string, string> = { fl: 'freq', fr: 'freq_r', lvl: 'level_db', ch: 'channel', beep: 'beep_hz, pps, identity', lonly: 'beep_left' };
    const key = keyData.irKey ?? '', knob = POD_KNOBS.find((candidate) => candidate.key === key);
    let control: string, value: string, range: string, patch: Partial<Pod33Settings>;
    if (knob) [control, value, range, patch] = [knob.label, knob.legends[knob.positionOf(settings)], `${knob.legends.join(' | ')}${key === 'lvl' ? ' (OFF stops this REF, a level plays it)' : ''}`, {}];
    else if (key === 'lonly') [control, value, range, patch] = ['L ONLY', settings.beepLeft ? 'left beeps' : 'both', 'true | false', { beepLeft: !settings.beepLeft }];
    else return null;
    const body = { ref: referenceIndex, ...tone({ ...settings, ...patch }, true) };
    const read = `/api/test_tone → ${FIELDS[key]}`;
    // A reference tone that does not play: the page keeps the setting. The body is what POST /api/test_tone sends when it plays (a POST plays it).
    return on ? { module, does, control, value, range, method: 'POST', path: '/api/test_tone', body, read }
      : { module, does, control, value, range, method: 'LOCAL', path: `kept in the page for REF ${referenceIndex + 1}; REF ${referenceIndex + 1} on sends it: POST /api/test_tone`, body, read };
  }

  /** Gives the API call of a CBC / Radio-Canada MXL test tool control (/api/cbc/*). Why: the API hover. */
  private cbcApi(element: Element): ApiTarget | null {
    const hovered = element as HTMLElement;
    const ours = hovered.id === 'btnCbcPipeline' || hovered.hasAttribute('data-cbc-svc') || hovered.hasAttribute('data-cbc-lvl') || hovered.id === 'rcCbcVideoSelect' || hovered.id === 'rcCbcAudioSelect';
    if (!ours || !this.cbcRoot.contains(hovered)) return null;
    const status = this.cbc;
    const module = 'CBC / Radio-Canada MXL Test Tools';
    const does = 'The CBC test generator, file player, WebRTC and MXL Info containers, reached through the Audio Tap';
    if (hovered.id === 'btnCbcPipeline') {
      return { module, does, control: 'PIPELINE', value: status.running ? 'running' : status.online ? 'stopped' : 'generator not reachable', range: 'start | stop',
        method: 'POST', path: `/api/cbc/pipeline/${status.running ? 'stop' : 'start'}`, body: {}, read: '/api/cbc/status → running' };
    }
    if (hovered.dataset.cbcLvl !== undefined) {
      return { module, does, control: 'AUDIO LEVEL', value: typeof status.level_db === 'number' ? `${status.level_db} dBFS` : '—', range: 'dBFS',
        method: 'POST', path: '/api/cbc/audio_level', body: { level_db: parseFloat(hovered.dataset.cbcLvl) }, read: '/api/cbc/status → level_db' };
    }
    if (hovered.tagName === 'SELECT') {
      const target = hovered.id === 'rcCbcVideoSelect' ? 'video' : 'audio';
      return { module, does, control: `${target.toUpperCase()} PATTERN`, value: (target === 'video' ? status.video_pattern : status.audio_pattern) ?? '—',
        range: status.patterns?.[target]?.join(' | '), method: 'POST', path: '/api/cbc/pattern',
        body: { target, pattern: (hovered as HTMLSelectElement).value || '<name from status.patterns>' }, read: `/api/cbc/status → ${target}_pattern` };
    }
    const serviceKey = hovered.dataset.cbcSvc!, service = status.services?.[serviceKey];
    return { module, does, control: service?.label ?? serviceKey, value: service?.up ? 'up' : 'down', range: 'up | down (click opens it)', method: 'GET', path: '/api/cbc/status',
      read: `/api/cbc/status → services.${serviceKey}.up` };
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
    if (!make) { root.querySelectorAll('.bs-meter').forEach((meter) => meter.remove()); return; }
    const draws = new Map<HTMLElement, () => void>();
    // Find the meter hosts again only when the modules are drawn again (a mutation), not at each frame.
    let stale = true;
    const stretched = new WeakSet<HTMLElement>();
    new MutationObserver(() => { stale = true; }).observe(root, { childList: true, subtree: true });
    // Lazy: a frame loop only while the spitters are on screen.
    shownFrames(root, () => {
      if (stale) {
        stale = false;
        for (const meterHost of draws.keys()) if (!meterHost.isConnected) draws.delete(meterHost);
        root.querySelectorAll<HTMLElement>('[data-bs-flow]').forEach((meterHost) => {
          if (draws.has(meterHost)) return;
          draws.set(meterHost, make(meterHost, meterHost.dataset.bsFlow!));
        });
      }
      draws.forEach((draw, meterHost) => {
        draw();
        // The bars fill their slots (the POD-22 draws them at its own aspect): one time, at the first draw.
        if (stretched.has(meterHost)) return;
        // Pairs with their scale (the 5.1 strip's look) keep their aspect: the numbers are not stretched.
        if (meterHost.classList.contains('p22m-wide')) { stretched.add(meterHost); return; }
        meterHost.querySelectorAll('svg:not([preserveAspectRatio])').forEach((svgElement) => { svgElement.setAttribute('preserveAspectRatio', 'none'); stretched.add(meterHost); });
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
    // The POD-33 in its own tab (`REF TONES`), in the same rack style.
    const podPanel = this.container.querySelector('.rc-pod33-panel');
    if (this.podHost && podPanel) {
      this.podHost.replaceChildren(podPanel); // The bay is the whole tab.
      this.podRoot = this.podHost;
    }
    // The M446 McCURDY OT157 oscillator at the end of the reference tones bay: its face is loaded now, apart (ot157-panel.ts).
    if (podPanel) void import('./ot157-panel').then((ot157) => ot157.mountOt157(podPanel as HTMLElement));
    // A stereo VU (Volume Unit) meter on each reference tone, from the host (the router's meter for that tone).
    const meterSlots = [...(this.podRoot.querySelectorAll<HTMLElement>('[data-pod-vu]'))];
    if (this.podMeter && meterSlots.length) {
      const draws = meterSlots.map((meterHost) => {
        const referenceIndex = +meterHost.dataset.podVu!, draw = this.podMeter!(meterHost, referenceIndex);
        // `REF n` on masking tape on the black of its meter (a click writes on it).
        return () => {
          draw();
          const meter = meterHost.querySelector('.wr-sq-meter');
          if (meter && !meter.querySelector('[data-chin]')) meter.insertAdjacentHTML('beforeend', chinHtml(podTapes, `ref${referenceIndex}`, `REF ${referenceIndex + 1}`, 'wr-sq-tag'));
        };
      });
      if (!this.podRoot.dataset.chins) {
        this.podRoot.dataset.chins = '1';
        this.podRoot.addEventListener('click', (clickEvent) => { chinClick(clickEvent, podTapes); }, true);
      }
      const scopes = [...this.podRoot.querySelectorAll<HTMLCanvasElement>('[data-pod-scope]')];
      shownFrames(this.podRoot, () => { draws.forEach((draw) => draw()); scopes.forEach((canvas) => this.drawScope(canvas)); }); // Lazy: only while the POD-33 is on screen.
    } else meterSlots.forEach((meterHost) => meterHost.remove());
    // The arpeggio in its own tab, in the same rack style.
    const arpeggioPanel = this.container.querySelector('.rc-arp-panel');
    let arpeggioRoot: HTMLElement = this.container;
    if (this.arpeggioHost && arpeggioPanel) {
      this.arpeggioHost.replaceChildren(arpeggioPanel); // The bay is the whole tab.
      arpeggioRoot = this.arpeggioHost;
    }
    this.shepard.bind(this.podRoot, this.meters as BarsFactory | undefined);
    this.attachEvents();
    this.bitSet.bind(this.container);
    this.bitSet8.bind(this.container);
    this.batch.bind(this.container);
    this.spitterMeters();
    this.arpeggio.bind(arpeggioRoot);
    if (this.cbcHost !== null) this.startCbcPolling();
    this.unsubscribe?.();
    this.unsubscribe = this.router.onChange(() => this.refresh());
    this.refresh();
  }

  /** Gives the HTML (HyperText Markup Language) of all panels. Why: `build` draws it, then moves each group to its tab. */
  private renderHtml(): string {
    const router = this.router;
    return `
      <div class="routing-console-rack">
        <div class="routing-aux-panels">
        <!-- POD-33 REFERENCE TONE GENERATOR -->
        <div class="rc-pod33-panel wbs-bay" aria-label="POD-33 reference tones">
          <!-- Only modules (the global WBS module kit): four REF modules, each its meter on top (REF n on masking tape
               on the meter's black), then LEVEL (its on / off), FREQUENCY, CHANNEL / BEEP, L ONLY (user, 2026-12-08) -->
          ${[0, 1, 2, 3].map((referenceIndex) => `
              <section class="wbs-mod rc-pod-out" data-pod-row="${referenceIndex}">
                <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>POD-33</span></div><div class="wbs-mod-does">REFERENCE TONE</div>
                <div class="wbs-mod-meter rc-pod-vu" data-pod-vu="${referenceIndex}"></div>
                <div class="wbs-mod-grp ir-panel-grp">${panelHtml({ id: `POD${referenceIndex}` }, POD_PANEL, podSettings({ ...router.pod33Configuration, ...(router.pod33Outputs?.[referenceIndex] ?? {}) }), { scope: `<canvas class="rc-pod-scope" data-pod-scope="${referenceIndex}" aria-label="REF ${referenceIndex + 1} scope"></canvas>` })}</div>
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
              ${CBC_SERVICES.map(([serviceKey, label, port]) => `<a class="rc-cbc-svc" data-cbc-svc="${serviceKey}" href="http://localhost:${port}" target="_blank" rel="noopener" title="${label} (:${port})"><span class="rc-led-dot"></span>${label}</a>`).join('')}
              <button type="button" class="rc-power-btn" id="btnCbcPipeline" title="Start / stop the CBC test generator pipeline">○ START</button>
            </div>
          </div>

        </div>
        <div class="wbs-bay rc-spitters-bay">${this.bitSet.html()}<i class="wbs-spacer" aria-hidden="true"></i>${this.bitSet8.html()}<i class="wbs-spacer" aria-hidden="true"></i>${this.batch.html()}</div>
${this.arpeggio.html()}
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

  /** Connects the clicks of the POD-33 and the CBC tools, the reference tone knobs and the CBC pattern lists. Why: `build`. */
  private attachEvents(): void {
    const router = this.router;
    const roots = [...new Set([this.container, this.cbcRoot, this.podRoot])];

    const onClick = (root: HTMLElement) => (clickEvent: Event) => {
      const button = (clickEvent.target as HTMLElement).closest('button');
      if (!button || !root.contains(button)) return;
      const keyData = button.dataset;
      if (button.id === 'btnTogglePod33') return router.setPod33(!router.pod33Engaged);
      if (button.id === 'btnCbcPipeline') return this.toggleCbcPipeline();
      if (keyData.podRef !== undefined) return router.setPod33Configuration({ refClock: keyData.podRef as any });
      const out = keyData.podOut !== undefined ? +keyData.podOut : keyData.irMod?.startsWith('POD') ? +keyData.irMod.slice(3) : router.pod33Out ?? 0;
      const setOutput = (patch: any) => (router.setPod33Output ? router.setPod33Output(out, patch) : router.setPod33Configuration(patch));
      if (keyData.irKey === 'lonly' && keyData.irMod?.startsWith('POD')) return setOutput({ beepLeft: !(router.pod33Outputs?.[out] as any)?.beepLeft });
      if (keyData.cbcLvl !== undefined) {
        const level = parseFloat(keyData.cbcLvl);
        this.cbcRoot.querySelectorAll('[data-cbc-lvl]').forEach((levelKey) => levelKey.classList.toggle('active', levelKey === button));
        this.post('/api/cbc/audio_level', { level_db: level });
      }
    };
    roots.forEach((root) => root.addEventListener('click', onClick(root)));
    this.attachKnobs(this.podRoot);

    const onPattern = (target: 'video' | 'audio') => (changeEvent: Event) =>
      this.post('/api/cbc/pattern', { target, pattern: (changeEvent.target as HTMLSelectElement).value });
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
      const response = await fetch(`${DAEMON}/api/cbc/status`, { cache: 'no-store' });
      this.cbc = response.ok ? await response.json() : {};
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
    const root = this.cbcRoot, status = this.cbc;
    const daemon = status.online !== undefined;
    CBC_SERVICES.forEach(([serviceKey, label, port]) => {
      const link = root.querySelector<HTMLAnchorElement>(`[data-cbc-svc="${serviceKey}"]`);
      if (!link) return;
      const service = status.services?.[serviceKey];
      const up = service ? !!service.up : serviceKey === 'generator' && !!status.online;
      link.classList.toggle('up', up);
      link.querySelector('.rc-led-dot')?.classList.toggle('lit-green', up);
      if (service?.url) link.href = service.url;
      link.title = `${service?.label ?? label} (:${service?.port ?? port}) — ${!daemon ? 'daemon offline' : up ? 'up' : 'down'}`;
    });
    const pipelineKey = root.querySelector<HTMLButtonElement>('#btnCbcPipeline');
    if (pipelineKey) {
      pipelineKey.disabled = !status.online || this.cbcBusy;
      pipelineKey.classList.toggle('active', !!status.running);
      pipelineKey.textContent = this.cbcBusy ? '… WAIT' : status.running ? '● RUNNING' : '○ START';
      pipelineKey.title = !daemon ? 'Daemon offline (localhost:8467)' : !status.online ? 'Generator container (:9600) not reachable'
        : status.running ? 'Stop the CBC test generator pipeline' : 'Start the CBC test generator pipeline';
    }
    const fill = (id: string, list: string[] | undefined, current: string | undefined) => {
      const select = root.querySelector<HTMLSelectElement>(`#${id}`);
      if (!select || !list?.length || document.activeElement === select) return;
      const key = list.join('|');
      if (select.dataset.key !== key) {
        select.innerHTML = list.map((pattern) => `<option value="${escapeMarkup(pattern)}">${escapeMarkup(pattern)}</option>`).join('');
        select.dataset.key = key;
      }
      if (current && list.includes(current)) select.value = current;
    };
    fill('rcCbcVideoSelect', status.patterns?.video, status.video_pattern);
    fill('rcCbcAudioSelect', status.patterns?.audio, status.audio_pattern);
    const flows = status.flows ?? {};
    const short = (flowIdentifier?: string) => (flowIdentifier ? flowIdentifier.slice(0, 8) + '…' : '');
    const videoFlow = root.querySelector('#rcCbcVideoFlow');
    if (videoFlow) {
      videoFlow.textContent = flows.video ? `${short(flows.video)} · ${status.resolution ?? ''} @ ${status.framerate ?? ''}` : '';
      (videoFlow as HTMLElement).title = flows.video ?? '';
    }
    const audioFlow = root.querySelector('#rcCbcAudioFlow');
    if (audioFlow) {
      const ids = ['audio1', 'audio2'].filter((flowKey) => flows[flowKey]);
      audioFlow.textContent = ids.map((flowKey) => short(flows[flowKey])).join(' · ');
      (audioFlow as HTMLElement).title = ids.map((flowKey) => `${flowKey}: ${flows[flowKey]}`).join('\n');
    }
    if (typeof status.level_db === 'number') {
      root.querySelectorAll('[data-cbc-lvl]').forEach((levelKey) =>
        levelKey.classList.toggle('active', Math.abs(+levelKey.getAttribute('data-cbc-lvl')! - status.level_db!) < 0.05));
    }
  }

  /** The size of each scope, as its ResizeObserver last gave it (a clientWidth read at each frame forced a layout at
   *  each frame: XTM#70, a trace 2026-12-11). */
  private scopeSize = new WeakMap<HTMLCanvasElement, [number, number]>();
  /** The ResizeObserver of the scopes. Why: it keeps `scopeSize` without a layout read at each frame. */
  private scopeResizeObserver = new ResizeObserver((entries) => entries.forEach((entry) => this.scopeSize.set(entry.target as HTMLCanvasElement, [entry.contentRect.width, entry.contentRect.height])));
  /**
   * Draws a reference tone's scope (user, 2026-12-08: "a small oscilloscope animated to represent the signal … this can
   * be a real scope"): the waveform that the Tap makes from the reference tone's settings, L and R, triggered on L. It
   * shows the frequencies, the level (full screen = −12 dBFS; louder clips at the edge), CHANNEL (L / R only, Ø = R
   * inverted) and the BEEP / PPS (pulses per second) gaps on the clock.
   *
   * Why: the user can see what each reference tone sends.
   */
  private drawScope(canvas: HTMLCanvasElement): void {
    const referenceIndex = +canvas.dataset.podScope!, router = this.router, settings = { ...router.pod33Configuration, ...(router.pod33Outputs?.[referenceIndex] ?? {}) };
    const size = this.scopeSize.get(canvas);
    if (!size) { this.scopeSize.set(canvas, [0, 0]); this.scopeResizeObserver.observe(canvas); return; }
    const pixelRatio = window.devicePixelRatio || 1, width = Math.round(size[0] * pixelRatio), height = Math.round(size[1] * pixelRatio);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const context = canvas.getContext('2d')!;
    context.clearRect(0, 0, width, height);
    context.strokeStyle = 'rgba(80, 220, 140, 0.16)'; context.lineWidth = 1;
    for (let line = 1; line < 8; line++) { const horizontalPosition = Math.round((width * line) / 8) + 0.5; context.beginPath(); context.moveTo(horizontalPosition, 0); context.lineTo(horizontalPosition, height); context.stroke(); }
    for (let line = 1; line < 4; line++) { const verticalPosition = Math.round((height * line) / 4) + 0.5; context.beginPath(); context.moveTo(0, verticalPosition); context.lineTo(width, verticalPosition); context.stroke(); }
    const on = this.isReferenceOn(referenceIndex) && !!settings.freq && settings.levelDb > -100;
    const now = Date.now() / 1000;
    const gap = settings.pps ? (now * settings.pps) % 1 >= Math.max(0.1, 0.01 * settings.pps) : !!settings.beep && (now * settings.beep) % 1 >= 0.5;
    const amplitude = on ? Math.min(1, 10 ** ((settings.levelDb + 12) / 20)) : 0;
    const leftFrequency = settings.freq || 1000, rightFrequency = settings.freqR || leftFrequency, channelMode = settings.channelMode;
    // under an identity pattern the gaps are the pattern's alone (XTM issue 434)
    const [leftGap, rightGap] = settings.identity && settings.identity !== 'none' ? identityGate(settings.identity, now).map((plays) => !plays) : [gap, gap && !settings.beepLeft];
    const leftAmplitude = channelMode === 'right' || leftGap ? 0 : amplitude, rightAmplitude = channelMode === 'left' || rightGap ? 0 : amplitude * (channelMode === 'invert' ? -1 : 1);
    const span = 3 / Math.min(leftFrequency, rightFrequency); // Three cycles of the lower tone across the screen.
    const trace = (traceAmplitude: number, frequency: number, colour: string, verticalOffset: number) => {
      context.strokeStyle = colour; context.lineWidth = 1.4 * pixelRatio; context.shadowColor = colour; context.shadowBlur = 4 * pixelRatio; context.beginPath();
      const pointCount = Math.max(120, width);
      for (let point = 0; point <= pointCount; point++) {
        const time = (point / pointCount) * span, verticalPosition = height / 2 + verticalOffset - traceAmplitude * Math.sin(2 * Math.PI * frequency * time) * (height / 2 - 2 * pixelRatio);
        if (point) context.lineTo((point / pointCount) * width, verticalPosition); else context.moveTo(0, verticalPosition);
      }
      context.stroke(); context.shadowBlur = 0;
    };
    trace(rightAmplitude, rightFrequency, '#ffb347', 0);
    trace(leftAmplitude, leftFrequency, '#5dff9b', 0);
  }

  /** Is true when `REF n` plays. Why: the glow, the scope and the LEVEL knob's on / off. */
  private isReferenceOn(referenceIndex: number): boolean {
    const router = this.router;
    // Each reference tone is its own generator (user, 2026-12-09: "none of these should work in partnership with one another").
    if (router.pod33On) return !!router.pod33On[referenceIndex];
    return !!router.pod33Engaged && (router.pod33Out ?? 0) === referenceIndex;
  }

  /**
   * Turns `REF n` on or off from its LEVEL knob (user, 2026-12-03: "`REF 1` turns on 2 3 4"; 2026-12-08: the red knob is
   * the on / off). It plays that output, and only its module glows. Again while it plays: the POD-33 stops.
   *
   * Why: each reference tone starts and stops by itself.
   */
  private toggleReference(referenceIndex: number): void {
    const router = this.router;
    if (router.setPod33Reference) return router.setPod33Reference(referenceIndex, !this.isReferenceOn(referenceIndex));
    if (this.isReferenceOn(referenceIndex)) return router.setPod33(false);
    if (router.playPod33Output) return router.playPod33Output(referenceIndex);
    router.setPod33(true); // An older host without play for each output: the POD-33 as one unit.
  }

  /** Paints a knob at position i: its pointer turned (300° of travel, as panelHtml draws it), its reading in the tooltip. Why: each turn and refresh. */
  private paintKnob(knobElement: HTMLElement, knob: PodKnob, position: number): void {
    const angle = -150 + (300 * position) / (knob.legends.length - 1);
    knobElement.querySelectorAll('.ir-rot').forEach((rotor) => rotor.setAttribute('transform', `rotate(${angle.toFixed(1)})`));
    knobElement.setAttribute('aria-valuenow', String(position));
    knobElement.setAttribute('aria-valuetext', knob.legends[position]);
    knobElement.title = `${knob.label} ${knob.legends[position]}`;
  }

  /** Turns a reference tone knob to position i (clamped) and sets its reference tone's settings from the position. Why: the drag, the wheel and the keys. */
  private turnPod(knobElement: HTMLElement, position: number): void {
    const router = this.router, referenceIndex = +knobElement.dataset.irMod!.slice(3), knob = POD_KNOBS.find((candidate) => candidate.key === knobElement.dataset.irKey);
    if (!knob) return;
    const settings: Pod33Settings = { ...router.pod33Configuration, ...(router.pod33Outputs?.[referenceIndex] ?? {}) };
    const clampedPosition = Math.max(0, Math.min(knob.legends.length - 1, Math.round(position)));
    if (clampedPosition === knob.positionOf(settings)) return;
    const patch = knob.set(clampedPosition, settings);
    if (router.setPod33Output) router.setPod33Output(referenceIndex, patch); else router.setPod33Configuration(patch);
    this.paintKnob(knobElement, knob, clampedPosition);
    // LEVEL is the on / off: OFF stops this reference tone, a level plays it.
    if (knob.key === 'lvl') {
      if (!clampedPosition && this.isReferenceOn(referenceIndex)) { if (router.setPod33Reference) router.setPod33Reference(referenceIndex, false); else router.setPod33(false); }
      else if (clampedPosition && !this.isReferenceOn(referenceIndex)) this.toggleReference(referenceIndex);
    }
  }

  /** Connects the reference tone knobs by the drag law (src/modules/knob-drag.ts): a drag up / down moves one position for each 24 pixels; the wheel or the arrow keys move one position. Why: the knobs work by mouse, finger and keyboard. */
  private attachKnobs(root: HTMLElement): void {
    const knobAt = (domEvent: Event) => {
      const knobElement = (domEvent.target as HTMLElement).closest<HTMLElement>('.ir-pknob[data-ir-mod^="POD"]');
      return knobElement && root.contains(knobElement) ? knobElement : null;
    };
    const now = (knobElement: HTMLElement) => +(knobElement.getAttribute('aria-valuenow') ?? 0);
    root.addEventListener('pointerdown', (pointerEvent) => {
      const knobElement = knobAt(pointerEvent), knob = knobElement && POD_KNOBS.find((candidate) => candidate.key === knobElement.dataset.irKey);
      if (!knobElement || !knob || pointerEvent.button > 0) return;
      knobDrag(pointerEvent, knobElement, { steps: knob.legends.length, from: now(knobElement), to: (position) => this.turnPod(knobElement, position) });
    });
    root.addEventListener('wheel', (wheelEvent) => {
      const knobElement = knobAt(wheelEvent);
      if (!knobElement) return;
      wheelEvent.preventDefault();
      const notches = wheelNotches(wheelEvent);
      if (notches) this.turnPod(knobElement, now(knobElement) + notches);
    }, { passive: false });
    root.addEventListener('keydown', (keyEvent) => {
      const knobElement = knobAt(keyEvent), step = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 } as Record<string, number>)[keyEvent.key];
      if (!knobElement || !step) return;
      keyEvent.preventDefault();
      this.turnPod(knobElement, now(knobElement) + step);
    });
  }

  /** Paints the router's state on the POD-33 modules, then each panel. Why: each router change. */
  private refresh(): void {
    const root = this.podRoot;
    const router = this.router;
    const pod33Settings = router.pod33Configuration;

    const pod = root.querySelector('#btnTogglePod33');
    if (pod) {
      pod.classList.toggle('active', router.pod33Engaged);
      pod.textContent = router.pod33Engaged ? '● POD-33 ACTIVE' : '○ ACTIVATE POD-33';
    }
    const mark = (attribute: string, match: (value: string) => boolean) =>
      root.querySelectorAll(`[${attribute}]`).forEach((key) => key.classList.toggle('active', match(key.getAttribute(attribute)!)));
    mark('data-pod-ref', (value) => value === pod33Settings.refClock);
    // Each reference tone's knobs and L ONLY key from its own settings.
    root.querySelectorAll<HTMLElement>('[data-pod-row]').forEach((row) => {
      const referenceIndex = +row.dataset.podRow!;
      const settings: Pod33Settings = { ...pod33Settings, ...(router.pod33Outputs?.[referenceIndex] ?? {}) };
      row.classList.toggle('playing', this.isReferenceOn(referenceIndex));
      POD_KNOBS.forEach((knob) => {
        const knobElement = row.querySelector<HTMLElement>(`.ir-pknob[data-ir-key="${knob.key}"]`);
        if (knobElement) this.paintKnob(knobElement, knob, knob.positionOf(settings));
      });
      row.querySelector('[data-ir-key="lonly"].ir-push')?.classList.toggle('active', !!settings.beepLeft);
      // L ONLY does nothing under an identity pattern: its key goes dim there (XTM issue 434)
      row.querySelector<HTMLElement>('[data-ir-key="lonly"].ir-push')?.style.setProperty('opacity', settings.identity && settings.identity !== 'none' ? '0.35' : '');
      row.querySelector('.ir-led')?.classList.toggle('lit', !!settings.beepLeft);
      // A reference tone with LEVEL off: the rest of its panel is dim. The LEVEL knob turns it on again.
      row.querySelectorAll('.ir-p:not([data-ir-key="lvl"])').forEach((part) => part.classList.toggle('rc-pod-dim', settings.levelDb <= -100));
    });
    root.querySelectorAll('[data-pod-ref] .rc-led-dot').forEach((dot) =>
      dot.classList.toggle('lit-green', dot.parentElement?.getAttribute('data-pod-ref') === pod33Settings.refClock));
    this.bitSet.paint(this.container);
    this.bitSet8.paint(this.container);
    this.batch.paint(this.container);
    this.arpeggio.paint();
  }
}
