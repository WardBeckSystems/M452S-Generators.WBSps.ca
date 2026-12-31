/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The M452S BIT SPITTER (the ABS-1 Audio Bit Spitter) and its XTM (Ward-Beck XTM console) `EXTRAS`: two modules, one model number. The BIT
 * SPITTER's name is its power key.
 *
 * The ABS-1's own controls (abs1v103.asm PROCESS):
 * - AUDIO LEVEL OFF / −20 / −12 / 0 dBFS; SAMPLE RATE 48K / 44.1K / 32K / `EXT`; TONE 1 kHz / 400 hertz;
 *   CHB CYCLE / INVERT / OFF; INVALID sets the validity bit.
 * - CYCLE and INVERT clear B OFF; B OFF clears CYCLE and INVERT.
 * - `EXT` (external) locks to an AES (Audio Engineering Society) reference (here: the POD-33 when it runs at 48 kHz).
 *
 * The XTM EXTRAS are what the real unit does not have: SOURCE, LINE FAULT, CHANNEL STATUS
 * (professional / consumer) and DATA (audio / non-audio).
 *
 * The user can set the controls while the unit is off; they apply when it goes on.
 *
 * Why a separate file: the M452S face is one job. Used by: views/generators-view.ts, index.ts.
 */

import type { GeneratorRouter } from '../host';
import { setSpitterFile } from '../sources/bitbuddy-generator';
import type { BitBuddySettings } from '../sources/generator-configs';
import type { ApiTarget } from '../../../src/app/api-hover';
import { quads, spitterMeter, type QuadGroup } from './quads';
import { paintStep, stepHtml, stepScreenClick, type StepOption } from '../../../src/views/xtm/lib/dot-step';
import { FAULTS, SOURCES } from './spitter-options';

/** The longest file kept (seconds at 48 kHz). Why: a limit on the memory and on the upload to the Tap. */
const LONGEST_FILE_SECONDS = 120;

/** One key of a group: [value, label, title?, screen rows?]. Why: a short name. */
type KeyOption = StepOption;
/** A group of keys on the face: its title, its data attribute and its keys. Why: PANEL and EXTRAS. */
interface Group { title: string; attr: string; opts: readonly KeyOption[] }

/** The BIT SPITTER front panel, left to right. Why: the groups of the BIT SPITTER module. */
const PANEL: Group[] = [
  { title: 'LEVEL dBFS', attr: 'bs-lvl', opts: [['0', '0 dBFS'], ['-12', '-12 dBFS'], ['-20', '-20 dBFS'], ['off', 'Off']] },
  { title: 'TONE', attr: 'bs-tone', opts: [['1000', '1 kHz'], ['400', '400 Hz']] },
  { title: 'SAMPLE RATE', attr: 'bs-rate', opts: [['48000', '48 kHz'], ['44100', '44.1 kHz'], ['32000', '32 kHz'], ['ext', 'EXT', 'Lock to an AES reference: the POD-33 running at 48 kHz']] },
  { title: 'CHANNEL B', attr: 'bs-chb', opts: [['on', 'Normal', 'Channel B as channel A'], ['cycle', 'Cycle', 'Channel B on / off every half second'], ['invert', 'Ø 180°', 'Channel B out of phase', ['180 DEG']], ['cycle_invert', 'Cycle + Ø 180°', 'Channel B out of phase, on / off every half second', ['CYC 180']], ['off', 'Muted', 'Channel B muted']] },
  { title: 'VALIDITY', attr: 'bs-valid', opts: [['valid', 'Valid'], ['invalid', 'Invalid', 'Sets the validity bit on the AES stream']] },
];
/** The XTM extras: not on the real unit. Why: the groups of the XTM EXTRAS module. */
const EXTRAS: Group[] = [
  { title: 'SOURCE', attr: 'abb-pat', opts: [...SOURCES, ['file', 'WAV / MP3…', 'Loop an audio file (click again to load another)', ['WAV/MP3', 'FILE']]] },
  { title: 'LINE FAULT', attr: 'bs-fault', opts: FAULTS },
  { title: 'CHANNEL STATUS', attr: 'abb-pro', opts: [['pro', 'Professional', '', ['PRO']], ['cons', 'Consumer']] },
  { title: 'DATA', attr: 'abb-data', opts: [['audio', 'Audio'], ['data', 'Non-audio', '', ['NONAUDIO']]] },
];

/** Gives the state of channel B, as the Tap names it (ch_b). Why: the ring, the API (Application Programming Interface) card and the payload. */
const secondChannelState = (settings: BitBuddySettings): string => (settings.bOff ? 'off' : settings.invert ? (settings.cycle ? 'cycle_invert' : 'invert') : settings.cycle ? 'cycle' : 'on');
/** Gives, for each group attribute, the keys that light for the settings `b`. Why: the paint and the API card share it. */
const LIT: Record<string, (value: string, settings: BitBuddySettings) => boolean> = {
  'bs-lvl': (value, settings) => (value === 'off' ? settings.level === null : +value === settings.level),
  'bs-tone': (value, settings) => +value === settings.tone,
  'bs-rate': (value, settings) => (value === 'ext' ? settings.ext : !settings.ext && +value === settings.sampleRate),
  'bs-chb': (value, settings) => value === secondChannelState(settings),
  'bs-valid': (value, settings) => (value === 'invalid') === settings.invalid,
  'abb-pat': (value, settings) => value === settings.pattern,
  'bs-fault': (value, settings) => value === (settings.fault ?? 'clean'),
  'abb-pro': (value, settings) => (value === 'pro') === settings.proMode,
  'abb-data': (value, settings) => value === settings.audioData,
};
/** The /api/bitbuddy field that each group sets. Why: the API card's read path. */
const FIELD: Record<string, string> = {
  'bs-lvl': 'level_db', 'bs-tone': 'tone_hz', 'bs-rate': 'sample_rate, ext', 'bs-chb': 'ch_b', 'bs-valid': 'validity',
  'abb-pat': 'pattern', 'bs-fault': 'fault', 'abb-pro': 'pro_mode', 'abb-data': 'audio_data',
};
/** Gives the Tap's /api/bitbuddy body for the settings `b` (as the Web Router's bitBuddyPayload sends it). Why: the API card shows it. */
const payload = (settings: BitBuddySettings, externalLocked: boolean) => ({
  active: true, pattern: settings.pattern, pro_mode: settings.proMode, audio_data: settings.audioData === 'audio', sample_rate: settings.sampleRate,
  level_db: settings.level, tone_hz: settings.tone, ext: settings.ext, ch_b: secondChannelState(settings),
  validity: settings.invalid, fault: settings.fault ?? 'clean', ext_locked: externalLocked,
});

/** The groups with a screen of two rows. Why: the names of SOURCE and LINE FAULT do not go into 8 characters. */
const TWO_ROWS = ['abb-pat', 'bs-fault'];
/**
 * Gives a group as a ring: a red screen, BACK and NEXT (dot-step.ts). Why: a list with a small line for each option was
 * too small to read (user, 2026-12-16: "these dot matrix are unreadable").
 */
const ring = (title: string): QuadGroup => { const group = [...PANEL, ...EXTRAS].find((candidate) => candidate.title === title)!; return { html: stepHtml(group.title, group.attr, group.title, !TWO_ROWS.includes(group.attr)) }; };

/** The BIT SPITTER and XTM EXTRAS modules: their HTML (HyperText Markup Language), clicks, paint and API card. Why: generators-view.ts puts them in the SPITTERS bay. */
export class BitSetPanel {
  private boundTo?: HTMLElement;
  private hasFile = false;
  private loading = '';

  /** Decodes a WAV (Waveform Audio File Format) / MP3 at 48 kHz (the decoder resamples), keeps it and plays it. Why: the XTM EXTRAS SOURCE file. */
  private async loadFile(file: File, root: HTMLElement): Promise<void> {
    this.loading = `loading ${file.name}…`;
    this.paint(root);
    try {
      const decoded = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await file.arrayBuffer());
      const frameCount = Math.min(decoded.length, LONGEST_FILE_SECONDS * 48000);
      const leftChannel = decoded.getChannelData(0).slice(0, frameCount);
      const rightChannel = (decoded.numberOfChannels > 1 ? decoded.getChannelData(1) : decoded.getChannelData(0)).slice(0, frameCount);
      setSpitterFile({ left: leftChannel, right: rightChannel, rate: 48000 });
      this.hasFile = true;
      const name = file.name + (decoded.length > frameCount ? ` (first ${LONGEST_FILE_SECONDS} s)` : '');
      this.loading = this.router.setBitBuddyFile
        ? ((await this.router.setBitBuddyFile(name, leftChannel, rightChannel, 48000)) ? '' : 'the TAP did not take the file: playing it in the browser only')
        : (this.router.setBitBuddyConfiguration({ pattern: 'file', fileName: name }), '');
    } catch {
      this.loading = `${file.name}: not an audio file this browser can decode`;
    }
    this.paint(root);
  }

  /** Makes the panel on the router. Why: the router owns the M452S state. */
  constructor(private router: GeneratorRouter) {}

  /** Gives the HTML of the BIT SPITTER and XTM EXTRAS modules and the file input. Why: generators-view.ts puts it in the bay. */
  html(): string {
    return `
      <div class="rc-bs-panel wbs-contents">
        <!-- Only modules: the BIT SPITTER (its name is the power key), then the XTM EXTRAS that the real unit does not have (the fault generator). -->
        <section class="wbs-mod">
          <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>M452S</span></div><div class="wbs-mod-does">BIT SPITTER</div>
          ${spitterMeter('wbs-flow-bit-spitter', [0, 1])}
          <button type="button" id="btnToggleBitSpitter" class="wbs-key wbs-key-power" title="Bit Spitter on / off">M452S</button>
          ${quads([[ring('LEVEL dBFS')], [ring('SAMPLE RATE')], [ring('TONE'), ring('VALIDITY')], [ring('CHANNEL B')]])}
        </section>
        <section class="wbs-mod" title="XTM extras: not on the real unit">
          <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>M452S</span></div><div class="wbs-mod-does">XTM EXTRAS</div>
          ${quads([[ring('SOURCE')], [ring('LINE FAULT')], [ring('CHANNEL STATUS')], [ring('DATA')]])}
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
      const file = input.files?.[0];
      input.value = '';
      if (file) void this.loadFile(file, root);
    });
    root.addEventListener('click', (clickEvent) => {
      if ((clickEvent.target as Element).closest('.rc-bs-panel')
        && stepScreenClick(clickEvent, (stepGroup) => [...PANEL, ...EXTRAS].find((candidate) => candidate.attr === stepGroup.dataset.step)?.opts, (stepGroup, value) => ({ [stepGroup.dataset.step!]: value }))) return;
      const button = (clickEvent.target as Element).closest('button');
      if (!button || !button.closest('.rc-bs-panel')) return;
      // The file source: pick a file when none is loaded, or to change it.
      if (button.dataset.abbPat === 'file' && (!this.hasFile || this.router.bitBuddyConfiguration.pattern === 'file')) return input?.click();
      this.press(button);
      this.paint(root);
    });
  }

  /** Applies a key: the power, or a change of the settings. Why: each click. */
  private press(button: HTMLElement): void {
    const change = this.change(button);
    if (!change) return;
    if ('power' in change) return this.router.setBitBuddy(change.power);
    this.router.setBitBuddyConfiguration(change.patch);
  }

  /** Gives what a key does: the power key switches the unit; each other key changes the settings. Why: the click and the API card. */
  private change(button: HTMLElement): { power: boolean } | { patch: Partial<BitBuddySettings> } | null {
    const router = this.router, settings = router.bitBuddyConfiguration, keyData = button.dataset;
    const patch = (settingsPatch: Partial<BitBuddySettings>) => ({ patch: settingsPatch });
    if (button.id === 'btnToggleBitSpitter') return { power: !router.bitBuddyEngaged };
    if (keyData.bsLvl !== undefined) return patch({ level: keyData.bsLvl === 'off' ? null : (+keyData.bsLvl as 0 | -12 | -20) });
    if (keyData.bsTone !== undefined) return patch({ tone: +keyData.bsTone as 1000 | 400 });
    if (keyData.bsRate !== undefined) {
      return patch(keyData.bsRate === 'ext' ? { ext: true } : { ext: false, sampleRate: +keyData.bsRate as 48000 | 44100 | 32000 });
    }
    if (keyData.bsChb !== undefined) return patch({ bOff: keyData.bsChb === 'off', cycle: keyData.bsChb.startsWith('cycle'), invert: keyData.bsChb.endsWith('invert') });
    if (keyData.bsValid !== undefined) return patch({ invalid: keyData.bsValid === 'invalid' });
    if (keyData.abbPat !== undefined) return patch({ pattern: keyData.abbPat as any });
    if (keyData.bsFault !== undefined) return patch({ fault: keyData.bsFault as any });
    if (keyData.abbPro !== undefined) return patch({ proMode: keyData.abbPro === 'pro' });
    if (keyData.abbData !== undefined) return patch({ audioData: keyData.abbData as any });
    return null;
  }

  /** Gives the Tap API call of an M452S key, for the card that a resting pointer opens (XTM src/app/api-hover.ts). Why: each control shows its API. */
  apiOf(element: Element): ApiTarget | null {
    const hovered = element as HTMLElement;
    if (hovered.tagName !== 'BUTTON' || !hovered.closest('.rc-bs-panel')) return null;
    const router = this.router, settings = router.bitBuddyConfiguration, on = router.bitBuddyEngaged;
    const extras = !!hovered.closest('section[title]');
    const module = extras ? 'M452S Bit Spitter · XTM extras (the fault generator)' : 'M452S Audio Bit Spitter';
    const does = 'An AES3 test signal: tone, noise and test patterns with line faults; the Audio Tap plays it on wbs-flow-bit-spitter (X67-4)';
    if (hovered.id === 'btnToggleBitSpitter') {
      return { module, does, control: 'M452S (power)', value: on ? 'on' : 'off', range: 'on | off', method: 'POST', path: '/api/bitbuddy',
        body: on ? { active: false } : payload(settings, router.externalReferenceLocked), read: '/api/bitbuddy → active' };
    }
    const groupAttribute = Object.keys(LIT).find((attribute) => hovered.hasAttribute(`data-${attribute}`));
    const group = groupAttribute ? [...PANEL, ...EXTRAS].find((candidate) => candidate.attr === groupAttribute) : undefined;
    if (!groupAttribute || !group) return null;
    const value = group.opts.filter(([value]) => LIT[groupAttribute](value, settings)).map(([, label]) => label).join(' + ') || '—';
    const range = group.opts.map(([, label]) => label).join(' | ');
    const read = `/api/bitbuddy → config.${FIELD[groupAttribute].split(',')[0]}`;
    // The file source with no file (or with the file that plays) asks for a file: the page decodes it, the Tap loops it.
    if (groupAttribute === 'abb-pat' && hovered.dataset.abbPat === 'file' && (!this.hasFile || settings.pattern === 'file')) {
      return { module, does, control: group.title, value: settings.fileName ?? value, range: 'a WAV or MP3, decoded here, sent as 16-bit stereo PCM', method: 'POST', path: '/api/bitbuddy/file',
        body: { name: '<file name>', rate: 48000, pcm_b64: '<16-bit stereo PCM, base64>' }, read };
    }
    const change = this.change(hovered);
    if (!change || !('patch' in change)) return null;
    const body = { ...payload({ ...settings, ...change.patch }, router.externalReferenceLocked), restart: true };
    // Off: the page keeps it. The body is what POST /api/bitbuddy sends when the M452S goes on (a POST switches it on).
    if (!on) {
      return { module, does, control: group.title, value, range, method: 'LOCAL',
        path: 'kept in the page while the M452S is off; M452S on sends it: POST /api/bitbuddy', body, read };
    }
    return { module, does, control: group.title, value, range, method: 'POST', path: '/api/bitbuddy', body, read };
  }

  /** Lights the keys, the rings and the power key from the router's settings. Why: each router change and click. */
  paint(root: HTMLElement): void {
    const router = this.router, settings = router.bitBuddyConfiguration, on = router.bitBuddyEngaged;
    const mark = (attributeName: string, lit: (value: string) => boolean) =>
      root.querySelectorAll(`.rc-bs-panel [data-${attributeName}]`).forEach((element) => element.classList.toggle('active', lit(element.getAttribute(`data-${attributeName}`)!)));
    Object.entries(LIT).forEach(([attributeName, lit]) => mark(attributeName, (value) => lit(value, settings)));

    // The rings: the screen shows the state; BACK and NEXT point to each side of it.
    root.querySelectorAll<HTMLElement>('.rc-bs-panel .dm-step[data-step]').forEach((stepGroup) => {
      const attribute = stepGroup.dataset.step!, group = [...PANEL, ...EXTRAS].find((candidate) => candidate.attr === attribute);
      if (group) paintStep(stepGroup, group.opts, group.opts.find(([value]) => LIT[attribute]!(value, settings))?.[0] ?? '', (value) => ({ [attribute]: value }));
    });
    const powerKey = root.querySelector('#btnToggleBitSpitter');
    if (powerKey) powerKey.classList.toggle('active', on);
    // One line: what is on the AES output (or why nothing is).
    const statusLine = root.querySelector('#bsStatus');
    if (statusLine) {
      const externalLock = settings.ext && router.externalReferenceLocked;
      const how = settings.bOff ? 'B off' : [settings.invert && 'B Ø 180°', settings.cycle && 'B cycling'].filter(Boolean).join(', ') || 'A + B';
      const levelText = settings.level === null ? 'OFF' : `${settings.level} dBFS`;
      const names: Record<string, string> = { sweep: 'sweep 20 Hz–20 kHz', sweepdown: 'sweep 20 kHz–20 Hz', sweeplin: 'linear sweep 20 Hz–20 kHz', pink: 'pink noise', white: 'white noise', brown: 'brown noise', walk1s: 'walking 1s', prbs: 'PRBS-15', minmax: 'min/max' };
      const signalText = settings.pattern === 'tone' ? `${settings.tone === 1000 ? '1 kHz' : '400 Hz'} @ ${levelText}`
        : settings.pattern === 'file' ? `${settings.fileName ?? 'file'} @ ${levelText}`
        : ['sweep', 'sweepdown', 'sweeplin', 'pink', 'white', 'brown'].includes(settings.pattern) ? `${names[settings.pattern]} @ ${levelText}` : names[settings.pattern] ?? settings.pattern;
      const fault = settings.fault && settings.fault !== 'clean' ? ` · line: ${settings.fault}` : '';
      statusLine.textContent = this.loading ? this.loading : !on ? ''
        : settings.ext && !externalLock ? 'EXT: no AES reference, output muted. Start the POD-33 at 48 kHz to lock.'
        : `AES OUT ${settings.ext ? 48 : settings.sampleRate / 1000} kHz${externalLock ? ' (locked to POD-33)' : ''} · ${signalText} · ${how}${settings.invalid ? ' · V = 1' : ''}${fault}`;
      statusLine.classList.toggle('warn', on && settings.ext && !externalLock);
    }
  }
}
