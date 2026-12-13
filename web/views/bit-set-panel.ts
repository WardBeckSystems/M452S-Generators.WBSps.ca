/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The ABS-1 Audio Bit Spitter and its ABS-2 XTM extras: two modules. The ABS-1's name is its power key.
 *
 * The ABS-1's own controls (abs1v103.asm PROCESS):
 * - AUDIO LEVEL OFF / −20 / −12 / 0 dBFS; SAMPLE RATE 48K / 44.1K / 32K / EXT; TONE 1KHz / 400Hz;
 *   CHB CYCLE / INVERT / OFF; INVALID sets the validity bit.
 * - CYCLE and INVERT clear B OFF; B OFF clears CYCLE and INVERT.
 * - EXT locks to an AES reference (here: the POD-33 when it runs at 48 kHz).
 *
 * The ABS-2 has the XTM extras that the real unit does not have: SOURCE (a ring), LINE FAULT (a ring), CHANNEL STATUS
 * (professional / consumer) and DATA (audio / non-audio).
 *
 * The user can set the controls while the unit is off; they apply when it goes on.
 *
 * Why a separate file: the ABS-1 / ABS-2 face is one job. Used by: views/generators-view.ts, index.ts.
 */

import type { GeneratorRouter } from '../host';
import { setSpitterFile } from '../sources/bitbuddy-generator';
import type { BitBuddyConfig } from '../sources/generator-configs';
import type { ApiTarget } from '../../../src/app/api-hover';
import { quads, spitterMeter, strip, type QuadGroup } from './quads';
import { paintStep, stepHtml, stepScreenClick, type StepOpt } from '../../../src/views/xtm/lib/dot-step';
import { FAULTS, SOURCES } from './spitter-options';

/** The longest file kept (seconds at 48 kHz). Why: a limit on the memory and on the upload to the Tap. */
const MAX_FILE_S = 120;

/** One key of a group: [value, label, title?, screen rows?]. Why: a short name. */
type Opt = StepOpt;
/** A group of keys on the face: its title, its data attribute and its keys. Why: PANEL and EXTRAS. */
interface Group { title: string; attr: string; opts: readonly Opt[] }

/** The ABS-1 front panel, left to right. Why: the groups of the ABS-1 module. */
const PANEL: Group[] = [
  { title: 'LEVEL dBFS', attr: 'bs-lvl', opts: [['0', '0'], ['-12', '-12'], ['-20', '-20'], ['off', 'Off']] },
  { title: 'TONE', attr: 'bs-tone', opts: [['1000', '1 kHz'], ['400', '400 Hz']] },
  { title: 'SAMPLE RATE', attr: 'bs-rate', opts: [['48000', '48 kHz'], ['44100', '44.1 kHz'], ['32000', '32 kHz'], ['ext', 'EXT', 'Lock to an AES reference: the POD-33 running at 48 kHz']] },
  { title: 'CHANNEL B', attr: 'bs-chb', opts: [['cycle', 'Cycle', 'Channel B on / off every half second'], ['invert', 'Ø 180°', 'Channel B out of phase'], ['off', 'Muted', 'Channel B muted']] },
  { title: 'VALIDITY', attr: 'bs-valid', opts: [['valid', 'Valid'], ['invalid', 'Invalid', 'Sets the validity bit on the AES stream']] },
];
/** The XTM extras: not on the real unit. Why: the groups of the ABS-2 module. */
const EXTRAS: Group[] = [
  { title: 'SOURCE', attr: 'abb-pat', opts: [...SOURCES, ['file', 'WAV / MP3…', 'Loop an audio file (click again to load another)', ['WAV/MP3', 'FILE']]] },
  { title: 'LINE FAULT', attr: 'bs-fault', opts: FAULTS },
  { title: 'CHANNEL STATUS', attr: 'abb-pro', opts: [['pro', 'Professional'], ['cons', 'Consumer']] },
  { title: 'DATA', attr: 'abb-data', opts: [['audio', 'Audio'], ['data', 'Non-audio']] },
];

/** Gives, for each group attribute, the keys that light for the settings `b`. Why: the paint and the API card share it. */
const LIT: Record<string, (v: string, b: BitBuddyConfig) => boolean> = {
  'bs-lvl': (v, b) => (v === 'off' ? b.level === null : +v === b.level),
  'bs-tone': (v, b) => +v === b.tone,
  'bs-rate': (v, b) => (v === 'ext' ? b.ext : !b.ext && +v === b.sampleRate),
  'bs-chb': (v, b) => (v === 'cycle' ? b.cycle : v === 'invert' ? b.invert : b.bOff),
  'bs-valid': (v, b) => (v === 'invalid') === b.invalid,
  'abb-pat': (v, b) => v === b.pattern,
  'bs-fault': (v, b) => v === (b.fault ?? 'clean'),
  'abb-pro': (v, b) => (v === 'pro') === b.proMode,
  'abb-data': (v, b) => v === b.audioData,
};
/** The /api/bitbuddy field that each group sets. Why: the API card's read path. */
const FIELD: Record<string, string> = {
  'bs-lvl': 'level_db', 'bs-tone': 'tone_hz', 'bs-rate': 'sample_rate, ext', 'bs-chb': 'ch_b', 'bs-valid': 'validity',
  'abb-pat': 'pattern', 'bs-fault': 'fault', 'abb-pro': 'pro_mode', 'abb-data': 'audio_data',
};
/** Gives the Tap's /api/bitbuddy body for the settings `b` (as the Web Router's bitBuddyPayload sends it). Why: the API card shows it. */
const payload = (b: BitBuddyConfig, extLocked: boolean) => ({
  active: true, pattern: b.pattern, pro_mode: b.proMode, audio_data: b.audioData === 'audio', sample_rate: b.sampleRate,
  level_db: b.level, tone_hz: b.tone, ext: b.ext, ch_b: b.bOff ? 'off' : b.invert ? (b.cycle ? 'cycle_invert' : 'invert') : b.cycle ? 'cycle' : 'on',
  validity: b.invalid, fault: b.fault ?? 'clean', ext_locked: extLocked,
});

/** Gives the HTML of a group of latching keys (the WBS module contract, XTM docs/MODULE-CONTRACT.md). Why: each group of the faces. */
const groupHtml = (g: Group) => strip(g.title, g.opts
  .map(([v, l, t]) => `<button type="button" class="wbs-sel" data-${g.attr}="${v}" title="${t ?? l}"><span>${l}</span></button>`).join(''));
/** Gives the group with the title `title` of `list`, as a quadrant entry. Why: the quadrants of each module. */
const q = (list: Group[], title: string): QuadGroup => ({ html: groupHtml(list.find((x) => x.title === title)!) });
/** The groups shown as rings: a red screen, BACK and NEXT (dot-step.ts). Why: SOURCE and LINE FAULT have long lists. */
const STEPS = ['abb-pat', 'bs-fault'];
/** Gives a ring group of EXTRAS as a quadrant entry. Why: SOURCE and LINE FAULT. */
const ring = (title: string): QuadGroup => { const g = EXTRAS.find((x) => x.title === title)!; return { html: stepHtml(g.title, g.attr) }; };

/** The ABS-1 and ABS-2 modules: their HTML, clicks, paint and API card. Why: generators-view.ts puts them in the SPITTERS bay. */
export class BitSetPanel {
  private boundTo?: HTMLElement;
  private hasFile = false;
  private loading = '';

  /** Decodes a WAV / MP3 at 48 kHz (the decoder resamples), keeps it and plays it. Why: the ABS-2 SOURCE file. */
  private async loadFile(f: File, root: HTMLElement): Promise<void> {
    this.loading = `loading ${f.name}…`;
    this.paint(root);
    try {
      const buf = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await f.arrayBuffer());
      const n = Math.min(buf.length, MAX_FILE_S * 48000);
      const l = buf.getChannelData(0).slice(0, n);
      const r = (buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0)).slice(0, n);
      setSpitterFile({ l, r, rate: 48000 });
      this.hasFile = true;
      const name = f.name + (buf.length > n ? ` (first ${MAX_FILE_S} s)` : '');
      this.loading = this.router.setBitBuddyFile
        ? ((await this.router.setBitBuddyFile(name, l, r, 48000)) ? '' : 'the TAP did not take the file: playing it in the browser only')
        : (this.router.setBitBuddyConfig({ pattern: 'file', fileName: name }), '');
    } catch {
      this.loading = `${f.name}: not an audio file this browser can decode`;
    }
    this.paint(root);
  }

  /** Makes the panel on the router. Why: the router owns the ABS-1 state. */
  constructor(private router: GeneratorRouter) {}

  /** Gives the HTML of the ABS-1 and ABS-2 modules and the file input. Why: generators-view.ts puts it in the bay. */
  html(): string {
    return `
      <div class="rc-bs-panel wbs-contents">
        <!-- Only modules: the ABS-1 (its name is the power key), then the ABS-2: the XTM extras that the real unit does not have (the fault generator). -->
        <section class="wbs-mod">
          <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>ABS-1</span></div><div class="wbs-mod-does">BIT SPITTER</div>
          ${spitterMeter('wbs-flow-bit-spitter', [0, 1])}
          <button type="button" id="btnToggleBitSpitter" class="wbs-key wbs-key-power" title="Bit Spitter on / off">ABS-1</button>
          ${quads([[q(PANEL, 'LEVEL dBFS')], [q(PANEL, 'SAMPLE RATE')], [q(PANEL, 'TONE'), q(PANEL, 'VALIDITY')], [q(PANEL, 'CHANNEL B')]])}
        </section>
        <section class="wbs-mod" title="XTM extras: not on the real unit">
          <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>ABS-2</span></div><div class="wbs-mod-does">XTM EXTRAS</div>
          ${quads([[ring('SOURCE')], [ring('LINE FAULT')], [q(EXTRAS, 'CHANNEL STATUS')], [q(EXTRAS, 'DATA')]])}
        </section>
        <input type="file" id="bsFile" accept="audio/*,.wav,.mp3" hidden>
      </div>`;
  }

  /** Connects the clicks and the file input under `root` (one time for each root). Why: `build` of the view. */
  bind(root: HTMLElement): void {
    if (this.boundTo === root) return;
    this.boundTo = root;
    const input = root.querySelector<HTMLInputElement>('#bsFile');
    input?.addEventListener('change', () => {
      const f = input.files?.[0];
      input.value = '';
      if (f) void this.loadFile(f, root);
    });
    root.addEventListener('click', (e) => {
      if ((e.target as Element).closest('.rc-bs-panel')
        && stepScreenClick(e, (grp) => EXTRAS.find((x) => x.attr === grp.dataset.step)?.opts, (grp, v) => ({ [grp.dataset.step!]: v }))) return;
      const t = (e.target as Element).closest('button');
      if (!t || !t.closest('.rc-bs-panel')) return;
      // The file source: pick a file when none is loaded, or to change it.
      if (t.dataset.abbPat === 'file' && (!this.hasFile || this.router.bitBuddyConfig.pattern === 'file')) return input?.click();
      this.press(t);
      this.paint(root);
    });
  }

  /** Applies a key: the power, or a change of the settings. Why: each click. */
  private press(t: HTMLElement): void {
    const c = this.change(t);
    if (!c) return;
    if ('power' in c) return this.router.setBitBuddy(c.power);
    this.router.setBitBuddyConfig(c.patch);
  }

  /** Gives what a key does: the power key switches the unit; each other key changes the settings. Why: the click and the API card. */
  private change(t: HTMLElement): { power: boolean } | { patch: Partial<BitBuddyConfig> } | null {
    const r = this.router, b = r.bitBuddyConfig, d = t.dataset;
    const patch = (p: Partial<BitBuddyConfig>) => ({ patch: p });
    if (t.id === 'btnToggleBitSpitter') return { power: !r.bitBuddyEngaged };
    if (d.bsLvl !== undefined) return patch({ level: d.bsLvl === 'off' ? null : (+d.bsLvl as 0 | -12 | -20) });
    if (d.bsTone !== undefined) return patch({ tone: +d.bsTone as 1000 | 400 });
    if (d.bsRate !== undefined) {
      return patch(d.bsRate === 'ext' ? { ext: true } : { ext: false, sampleRate: +d.bsRate as 48000 | 44100 | 32000 });
    }
    if (d.bsChb === 'cycle') return patch({ cycle: !b.cycle, bOff: false });
    if (d.bsChb === 'invert') return patch({ invert: !b.invert, bOff: false });
    if (d.bsChb === 'off') return patch(b.bOff ? { bOff: false } : { bOff: true, cycle: false, invert: false });
    if (d.bsValid !== undefined) return patch({ invalid: d.bsValid === 'invalid' });
    if (d.abbPat !== undefined) return patch({ pattern: d.abbPat as any });
    if (d.bsFault !== undefined) return patch({ fault: d.bsFault as any });
    if (d.abbPro !== undefined) return patch({ proMode: d.abbPro === 'pro' });
    if (d.abbData !== undefined) return patch({ audioData: d.abbData as any });
    return null;
  }

  /** Gives the Tap API call of an ABS-1 / ABS-2 key, for the card that a resting pointer opens (XTM src/app/api-hover.ts). Why: each control shows its API. */
  apiOf(el: Element): ApiTarget | null {
    const h = el as HTMLElement;
    if (h.tagName !== 'BUTTON' || !h.closest('.rc-bs-panel')) return null;
    const r = this.router, b = r.bitBuddyConfig, on = r.bitBuddyEngaged;
    const extras = !!h.closest('section[title]');
    const module = extras ? 'ABS-2 Bit Spitter · XTM extras (the fault generator)' : 'ABS-1 Audio Bit Spitter';
    const does = 'An AES3 test signal: tone, noise and test patterns with line faults; the Audio Tap plays it on wbs-flow-bit-spitter (MXL67-4)';
    if (h.id === 'btnToggleBitSpitter') {
      return { module, does, control: 'ABS-1 (power)', value: on ? 'on' : 'off', range: 'on | off', method: 'POST', path: '/api/bitbuddy',
        body: on ? { active: false } : payload(b, r.extRefLocked), read: '/api/bitbuddy → active' };
    }
    const attr = Object.keys(LIT).find((a) => h.hasAttribute(`data-${a}`));
    const g = attr ? [...PANEL, ...EXTRAS].find((x) => x.attr === attr) : undefined;
    if (!attr || !g) return null;
    const value = g.opts.filter(([v]) => LIT[attr](v, b)).map(([, l]) => l).join(' + ') || '—';
    const range = g.opts.map(([, l]) => l).join(' | ');
    const read = `/api/bitbuddy → config.${FIELD[attr].split(',')[0]}`;
    // The file source with no file (or with the file that plays) asks for a file: the page decodes it, the Tap loops it.
    if (attr === 'abb-pat' && h.dataset.abbPat === 'file' && (!this.hasFile || b.pattern === 'file')) {
      return { module, does, control: g.title, value: b.fileName ?? value, range: 'a WAV or MP3, decoded here, sent as 16-bit stereo PCM', method: 'POST', path: '/api/bitbuddy/file',
        body: { name: '<file name>', rate: 48000, pcm_b64: '<16-bit stereo PCM, base64>' }, read };
    }
    const c = this.change(h);
    if (!c || !('patch' in c)) return null;
    const body = { ...payload({ ...b, ...c.patch }, r.extRefLocked), restart: true };
    // Off: the page keeps it. The body is what POST /api/bitbuddy sends when ABS-1 goes on (a POST switches it on).
    if (!on) {
      return { module, does, control: g.title, value, range, method: 'LOCAL',
        path: 'kept in the page while ABS-1 is off; ABS-1 on sends it: POST /api/bitbuddy', body, read };
    }
    return { module, does, control: g.title, value, range, method: 'POST', path: '/api/bitbuddy', body, read };
  }

  /** Lights the keys, the rings and the power key from the router's settings. Why: each router change and click. */
  paint(root: HTMLElement): void {
    const r = this.router, b = r.bitBuddyConfig, on = r.bitBuddyEngaged;
    const mark = (attr: string, lit: (v: string) => boolean) =>
      root.querySelectorAll(`.rc-bs-panel [data-${attr}]`).forEach((el) => el.classList.toggle('active', lit(el.getAttribute(`data-${attr}`)!)));
    Object.entries(LIT).forEach(([attr, lit]) => mark(attr, (v) => lit(v, b)));

    // The rings: the screen shows the state; BACK and NEXT point to each side of it.
    const cur: Record<string, string> = { 'abb-pat': b.pattern, 'bs-fault': b.fault ?? 'clean' };
    root.querySelectorAll<HTMLElement>('.rc-bs-panel .dm-step[data-step]').forEach((grp) => {
      const a = grp.dataset.step!, g = EXTRAS.find((x) => x.attr === a);
      if (g && STEPS.includes(a)) paintStep(grp, g.opts, cur[a]!, (v) => ({ [a]: v }));
    });
    const pwr = root.querySelector('#btnToggleBitSpitter');
    if (pwr) pwr.classList.toggle('active', on);
    // One line: what is on the AES output (or why nothing is).
    const st = root.querySelector('#bsStatus');
    if (st) {
      const extLock = b.ext && r.extRefLocked;
      const chB = b.bOff ? 'B off' : [b.invert && 'B Ø 180°', b.cycle && 'B cycling'].filter(Boolean).join(', ') || 'A + B';
      const lvl = b.level === null ? 'OFF' : `${b.level} dBFS`;
      const names: Record<string, string> = { sweep: 'sweep 20 Hz–20 kHz', sweepdown: 'sweep 20 kHz–20 Hz', sweeplin: 'linear sweep 20 Hz–20 kHz', pink: 'pink noise', white: 'white noise', brown: 'brown noise', walk1s: 'walking 1s', prbs: 'PRBS-15', minmax: 'min/max' };
      const sig = b.pattern === 'tone' ? `${b.tone === 1000 ? '1 kHz' : '400 Hz'} @ ${lvl}`
        : b.pattern === 'file' ? `${b.fileName ?? 'file'} @ ${lvl}`
        : ['sweep', 'sweepdown', 'sweeplin', 'pink', 'white', 'brown'].includes(b.pattern) ? `${names[b.pattern]} @ ${lvl}` : names[b.pattern] ?? b.pattern;
      const fault = b.fault && b.fault !== 'clean' ? ` · line: ${b.fault}` : '';
      st.textContent = this.loading ? this.loading : !on ? ''
        : b.ext && !extLock ? 'EXT: no AES reference, output muted. Start the POD-33 at 48 kHz to lock.'
        : `AES OUT ${b.ext ? 48 : b.sampleRate / 1000} kHz${extLock ? ' (locked to POD-33)' : ''} · ${sig} · ${chB}${b.invalid ? ' · V = 1' : ''}${fault}`;
      st.classList.toggle('warn', on && b.ext && !extLock);
    }
  }
}
