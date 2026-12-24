/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The M452M arpeggio: an 8-channel song on its own flow (wbs-flow-bit-spitter-arp) and AES67 transmitter
 * (.22).
 *
 * Ten modules (user, 2026-12-07: "one instrument selector and piano roll per channel"):
 * - One module for each channel: its own roll, 4 octaves wide and 4 bars (64 sixteenths) long. The keyboard is across
 *   the top and the notes fall from it (user: "flip this vertically so the notes fall from the piano"). A key lights
 *   while its note plays. The voice (tone or drum, LEVEL, a drum's TUNE / DECAY) is behind the bottom screw.
 * - Then the eight meters, then ARP (transport, tempo, note length, NEW / CLEAR).
 *
 * A click on a roll adds a note of the selected length; a click on a note removes it. NEW writes a new 8-channel song
 * (bass, arpeggios, pad, melody, then a kit: kick, snare, closed and open hi-hat).
 *
 * A track is a tone (sine, triangle, saw, square, pluck) or a drum (kick, snare, closed hat, open hat; a closed hat
 * stops the open one). A drum's notes are hits: its roll is one lane of steps, and its module shows a TUNE and a DECAY
 * below its LEVEL.
 *
 * The Tap plays it (Generators/rust/src/arpeggio.rs). This panel talks to the Tap at /api/arpeggio and /api/aes67.
 * With the Tap off, it only says so.
 *
 * Why a separate file: the arpeggio face is one job. Used by: views/generators-view.ts (the ARPEGGIO tab).
 */

import type { ApiTarget } from '../../../src/app/api-hover';
import { shownEvery, shownFrames } from '../../../src/modules/visible-loop';
import { tapBase } from '../../../src/core/tap-base';
import { keyRefused, paintRefused, refusedOf } from '../../../src/views/xtm/lib/refused-key';

/** The Tap's address. Why: the panel talks to the Tap. */
const TAP = tapBase();
/** The id of the arpeggio's flow and transmitter. Why: `TX` and the meters find it. */
const TRANSMITTER_ID = 'wbs-flow-bit-spitter-arp';
/** What the panel asks of /api/aes67: the running key of its one transmitter. Why: the whole answer is about 330 kilobytes (XTM (Ward-Beck XTM console) issue 42). */
const TRANSMITTER_PICK = { fields: 'running', flow: TRANSMITTER_ID };
/** The steps of the song (4 bars of sixteenths). Why: the same as the Tap's STEPS. */
const STEPS = 64;
/** The pitches of a roll (4 octaves). Why: the same as the Tap's range. */
const PITCHES = 48;
/** The roll's canvas: one column for each pitch (COLUMN_WIDTH pixels), one row for each sixteenth (ROW_HEIGHT pixels), the keyboard on top (KEYBOARD_HEIGHT pixels). Why: the size of the drawing. */
const COLUMN_WIDTH = 4;
/** See COLUMN_WIDTH. */
const ROW_HEIGHT = 5;
/** See COLUMN_WIDTH. */
const KEYBOARD_HEIGHT = 26;
/** One colour for each track: the same in the strip, the roll and the ghosts. Why: the user sees which track is which. */
const HUES = [0, 30, 55, 140, 180, 215, 265, 310];
/** The note lengths (steps, label). Why: the length of a new note. */
const NOTE_LENGTHS: [number, string][] = [[1, '1/16'], [2, '1/8'], [4, '1/4'], [8, '1/2'], [16, '1 bar']];
/** The LEVEL keys (dBFS; null = OFF). Why: each track's level. */
const LEVELS: [number | null, string][] = [[0, '0'], [-6, '-6'], [-12, '-12'], [-20, '-20'], [null, 'OFF']];
/** The note names. Why: the title of a key or note. */
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** The tracks (channels) of the song. Why: the same as the Tap's TRACKS. */
const TRACKS = 8;

/** The tone voices of a track: the Tap's wave name, the words on its scribble strip, its icon (24 x 10). Why: the voice keys. */
const TONES: [string, string, string][] = [
  ['sine', 'Sine', 'M0 5Q3-1 6 5T12 5T18 5T24 5'],
  ['triangle', 'Triangle', 'M0 5L3 1L9 9L15 1L21 9L24 5'],
  ['saw', 'Saw', 'M0 9L8 1V9L16 1V9L24 1'],
  ['square', 'Square', 'M0 9V1H6V9H12V1H18V9H24'],
  ['pluck', 'Pluck', 'M0 5L2 0L4 10L6 1L8 9L10 2.5L12 7.5L14 4L16 6L18 4.8L24 5'],
];
/** The drum voices of a track, as TONES. Why: the voice keys. */
const DRUMS: [string, string, string][] = [
  ['kick', 'Kick', 'M0 5Q3-4 7 5Q11 14 15 5Q18 0 21 5L24 5'],
  ['snare', 'Snare', 'M0 5L1 1L2 9L3 2L4 8L5 1L6 9L7 3L8 7L9 2L10 8L11 4L12 6L13 3.5L14 6.5L15 4.5L16 5.5L24 5'],
  ['hat_closed', 'Closed hat', 'M0 5L1 1L2 9L3 3L4 7L5 4.5L6 5.5L7 5L24 5'],
  ['hat_open', 'Open hat', 'M0 5L1 1L2 9L3 2L4 8L5 2L6 8L7 3L8 7L9 3L10 7L11 3.5L12 6.5L13 3.5L14 6.5L15 4L16 6L17 4L18 6L19 4.5L20 5.5L22 5L24 5'],
];
/** Is true for a drum voice. Why: a drum's roll and module are different. */
const isDrum = (wave: string) => DRUMS.some(([key]) => key === wave);
/** A drum's TUNE and DECAY keys: [value, cap]. Hats tune in kHz (the high-pass). Why: the drum rows of a module. */
const DRUM_KEYS: Record<string, { tune: [number, string][]; decay: [number, string][] }> = {
  kick: { tune: [[40, '40'], [50, '50'], [60, '60'], [80, '80']], decay: [[150, '150'], [300, '300'], [500, '500'], [800, '800']] },
  snare: { tune: [[140, '140'], [180, '180'], [240, '240'], [320, '320']], decay: [[100, '100'], [180, '180'], [280, '280'], [400, '400']] },
  hat_closed: { tune: [[6000, '6k'], [8000, '8k'], [10000, '10k'], [12000, '12k']], decay: [[30, '30'], [60, '60'], [100, '100'], [160, '160']] },
  hat_open: { tune: [[6000, '6k'], [8000, '8k'], [10000, '10k'], [12000, '12k']], decay: [[250, '250'], [450, '450'], [700, '700'], [1000, '1000']] },
};
/** The keys in one row of a module. Why: the rows of TUNE and DECAY. */
const ROW_KEYS = 4;

/** One track, as /api/arpeggio gives it. Why: the type of the reply. */
interface Track { name: string; wave: string; level_db: number | null; tune_hz?: number; decay_ms?: number; notes: [number, number, number, number][] }
/** The song, as /api/arpeggio gives it. Why: the type of the reply. */
interface Song { active: boolean; running: boolean; bpm: number; base_midi: number; seed: number; step: number; tracks: Track[]; waves: string[] }

/** The host draws a flow's 8-channel meters into `host`; the function that it gives draws them again. Why: the arpeggio's meter module. */
export type MeterRackFactory = (host: HTMLElement, flowId: string) => () => void;

/** The arpeggio modules: HTML (HyperText Markup Language), clicks, polls, paint, rolls and API (Application Programming Interface) card. Why: generators-view.ts puts them in the ARPEGGIO tab. */
export class ArpeggioPanel {
  /** The XTM's AMS-8 style meters (micro POD-22 rack), when the host offers them. */
  meters?: MeterRackFactory;
  private drawMeters?: () => void;
  private boundTo?: HTMLElement;
  private song: Song | null = null;
  private transmitting = false;
  private tap: boolean | null = null;
  private selectedTrack = 0;
  private noteLength = 2;
  private stops: Array<() => void> = [];
  /** The playhead: the Tap's step at a time, then counted here. */
  private head = { step: 0, at: 0 };

  /** Gives the HTML of the ten modules. Why: generators-view.ts puts it in the tab. */
  html(): string {
    const top = '<div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>M452M</span></div>'; // One model number: the foot tells the ten modules apart.
    // The label is the key (no icons on the caps): short names, the full name as its title.
    const CAP: Record<string, string> = { sine: 'SIN', triangle: 'TRI', saw: 'SAW', square: 'SQR', pluck: 'PLK', kick: 'KICK', snare: 'SNR', hat_closed: 'CH', hat_open: 'OH' };
    const keys = (voices: [string, string, string][]) => voices.map(([wave, label]) =>
      `<button type="button" class="wbs-key rc-arp-voice" data-arp-wave="${wave}" title="${label}">${CAP[wave]}</button>`).join('');
    const channel = (trackIndex: number) => `
        <section class="wbs-mod rc-arp-ch-mod" data-arp-trk="${trackIndex}" style="--arp-hue:${HUES[trackIndex]}">
          ${top}
          <div class="rc-arp-name"><b>${trackIndex + 1}</b><span></span></div>
          <div class="rc-arp-set" role="group" aria-label="CH ${trackIndex + 1} voice">
          <div class="wbs-mod-grp" data-title="TONE"><div class="wbs-keys" style="--wbs-keys:${TONES.length}" role="group" aria-label="Tone">${keys(TONES)}</div></div>
          <div class="wbs-mod-grp" data-title="DRUM"><div class="wbs-keys" style="--wbs-keys:${DRUMS.length}" role="group" aria-label="Drum">${keys(DRUMS)}</div></div>
          <div class="wbs-mod-grp" data-title="LEVEL dBFS"><div class="wbs-keys" style="--wbs-keys:5">${LEVELS.map(([level, label]) =>
            `<button type="button" class="wbs-key" data-arp-level="${level === null ? 'off' : level}">${label}</button>`).join('')}</div></div>
          <div class="wbs-mod-grp rc-arp-tune" data-title="TUNE Hz"><div class="wbs-keys" style="--wbs-keys:${ROW_KEYS}"></div></div>
          <div class="wbs-mod-grp rc-arp-decay" data-title="DECAY ms"><div class="wbs-keys" style="--wbs-keys:${ROW_KEYS}"></div></div>
          </div>
          <button type="button" class="rc-arp-screw" data-arp-screw aria-expanded="false" title="CH ${trackIndex + 1} voice: tone or drum, level, tune, decay"></button>
          <canvas class="rc-arp-roll" data-arp-roll="${trackIndex}" width="${PITCHES * COLUMN_WIDTH}" height="${KEYBOARD_HEIGHT + STEPS * ROW_HEIGHT}" aria-label="CH ${trackIndex + 1} roll: click to add or remove a note"></canvas>
          <div class="wbs-mod-does">CH ${trackIndex + 1}</div>
        </section>`;
    return `
      <div class="rc-arp-panel wbs-bay">
        <!-- Only modules (XTM docs/MODULE-CONTRACT.md): one module for each channel (voice, level, its roll), the meters, ARP. -->
        ${Array.from({ length: TRACKS }, (_, trackIndex) => channel(trackIndex)).join('')}
        <section class="wbs-mod rc-arp-tracks-mod">
          ${top}<div class="wbs-mod-does">TRACKS</div>
          <div class="rc-arp-tracks">${Array.from({ length: TRACKS }, (_, trackIndex) => `<div class="rc-arp-vu" data-meter-ch="${trackIndex}" title="CH ${trackIndex + 1} level"></div>`).join('')}</div>
        </section>
        <section class="wbs-mod">
          ${top}<div class="wbs-mod-does">ARP</div>
          <div class="wbs-mod-grp"><div class="wbs-keys" style="--wbs-keys:2">
            <button type="button" class="wbs-key" data-arp="play" title="The song plays">PLAY</button>
            <button type="button" class="wbs-key" data-arp="tx" title="AES67 .22 · 8 ch L24 48k on the network">TX</button></div></div>
          <div class="wbs-mod-grp" data-title="TEMPO"><div class="wbs-keys">
            <button type="button" class="wbs-key" data-arp="slower" title="Slower">−</button><span class="wbs-mod-label rc-arp-bpm" id="arpBpm">—</span><button type="button" class="wbs-key" data-arp="faster" title="Faster">+</button></div></div>
          <div class="wbs-mod-grp rc-arp-len" data-title="NOTE"><div class="wbs-keys" role="group" aria-label="Note length">${NOTE_LENGTHS.map(([steps, label]) => `<button type="button" class="wbs-key" data-arp-len="${steps}">${label}</button>`).join('')}</div></div>
          <div class="wbs-mod-grp" data-title="SONG"><div class="wbs-keys" style="--wbs-keys:2"><button type="button" class="wbs-key" data-arp="generate" title="Write a new 8-channel song">NEW</button><button type="button" class="wbs-key" data-arp="clear" title="Every track empty">CLEAR</button></div></div>
        </section>
      </div>`;
  }

  /** Connects the clicks on keys and rolls, the meters, and the poll and draw loops while on screen. Why: `build` of the view. */
  bind(root: HTMLElement): void {
    if (this.boundTo === root) return;
    this.boundTo = root;
    const panel = root.querySelector<HTMLElement>('.rc-arp-panel');
    if (!panel) return;
    panel.addEventListener('click', (clickEvent) => {
      const target = clickEvent.target as HTMLElement;
      const button = target.closest<HTMLButtonElement>('button');
      if (button) return this.button(button);
      const canvas = target.closest<HTMLCanvasElement>('canvas.rc-arp-roll');
      if (canvas && this.song) {
        const trackIndex = +canvas.dataset.arpRoll!;
        const bounds = canvas.getBoundingClientRect();
        const horizontalPosition = ((clickEvent as MouseEvent).clientX - bounds.left) * (canvas.width / bounds.width);
        const verticalPosition = ((clickEvent as MouseEvent).clientY - bounds.top) * (canvas.height / bounds.height) - KEYBOARD_HEIGHT;
        const step = Math.floor(verticalPosition / ROW_HEIGHT);
        if (verticalPosition < 0 || step < 0 || step >= STEPS) return;
        this.selectedTrack = trackIndex;
        const track = this.song.tracks[trackIndex];
        if (!track) return;
        // A drum: the lane is the track; a hit has no pitch.
        if (isDrum(track.wave)) {
          const noteIndex = track.notes.findIndex((note) => note[0] === step);
          if (noteIndex >= 0) track.notes.splice(noteIndex, 1); else track.notes.push([step, 1, 0, 0.8]);
          this.drawRoll(canvas);
          void this.post({ toggle: { track: trackIndex, step } });
          return;
        }
        const pitch = Math.floor(horizontalPosition / COLUMN_WIDTH);
        if (pitch < 0 || pitch >= PITCHES) return;
        // Draw it now; the Tap's answer corrects it.
        const noteIndex = track.notes.findIndex((note) => note[2] === pitch && (step - note[0] + STEPS) % STEPS < note[1]);
        if (noteIndex >= 0) track.notes.splice(noteIndex, 1); else track.notes.push([step, this.noteLength, pitch, 0.8]);
        this.drawRoll(canvas);
        void this.post({ toggle: { track: trackIndex, step, pitch, len: this.noteLength } });
      }
    });
    // The eight meters in their own module (micro POD-22 pairs).
    const meterHost = panel.querySelector<HTMLElement>('.rc-arp-tracks');
    if (meterHost && this.meters) this.drawMeters = this.meters(meterHost, TRANSMITTER_ID);
    else panel.querySelectorAll('.rc-arp-vu').forEach((meterSlot) => meterSlot.remove());
    // Lazy: polled and drawn only while on screen.
    this.stops.forEach((stop) => stop());
    this.stops = [
      shownEvery(panel, 1000, () => void this.refresh()),
      shownFrames(panel, () => {
        if (this.song?.running) this.draw();
        this.drawMeters?.();
      }),
    ];
  }

  /**
   * Calls the Tap (GET, or POST with `body`) and gives the JSON (JavaScript Object Notation), or null. It records whether the Tap answers.
   *
   * - `key`: the selector of the key that sent the POST. A 409 refusal (TEST MODE off) puts the yellow dot alarm on
   *   it and gives null.
   *
   * Why: all Tap calls.
   */
  private async call(path: string, body?: unknown, key?: string): Promise<any> {
    try {
      const response = await fetch(`${TAP}${path}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const reply = await response.json();
      this.tap = true;
      const why = refusedOf(response.status, reply);
      if (why) {
        if (key) keyRefused(this.boundTo?.querySelector('.rc-arp-panel'), key, why);
        return null;
      }
      return reply;
    } catch {
      this.tap = false;
      return null;
    }
  }

  /** Keeps the song from a Tap reply and sets the playhead. Why: the poll and each POST. */
  private take(reply: any): void {
    if (!reply || !Array.isArray(reply.tracks)) return;
    this.song = reply as Song;
    this.head = { step: reply.step ?? 0, at: performance.now() };
  }

  /** Keeps the transmitter's state from a /api/aes67 reply. Why: the `TX` key. */
  private takeTransmitter(reply: any): void {
    const transmitter = (reply?.transmitters ?? []).find((candidate: any) => candidate.flow_id === TRANSMITTER_ID);
    if (transmitter) this.transmitting = !!transmitter.running;
  }

  /** Reads the song and the transmitter, then paints. Why: the poll. */
  private async refresh(): Promise<void> {
    const [song, transmitterReply] = await Promise.all([this.call('/api/arpeggio'), this.call(`/api/aes67?fields=${TRANSMITTER_PICK.fields}&flow=${TRANSMITTER_PICK.flow}`)]);
    this.take(song);
    this.takeTransmitter(transmitterReply);
    this.paint();
  }

  /** Sends a change of the song and keeps the reply (`key`: the selector of the key that sent it). Why: each key and roll click. */
  private async post(body: unknown, key?: string): Promise<void> {
    const reply = await this.call('/api/arpeggio', body, key);
    if (reply?.error) { this.status(reply.error); return; }
    this.take(reply);
    this.paint();
  }

  /** Shows a message on the panel. Why: the Tap is off or an error. */
  private status(message: string): void {
    const statusElement = this.boundTo?.querySelector<HTMLElement>('#arpStatus');
    if (statusElement) statusElement.textContent = message;
  }

  /** Applies a key: voice, level, TUNE / DECAY, transport, tempo, length, NEW / CLEAR, `TX`. Why: each click on a key. */
  private button(button: HTMLButtonElement): void {
    const keyData = button.dataset, song = this.song;
    // Behind the bottom screw (user, 2026-12-07: "this should all be behind the bottom screw"): the channel's voice.
    if (keyData.arpScrew !== undefined) {
      const module = button.closest<HTMLElement>('.rc-arp-ch-mod')!;
      const open = module.classList.toggle('rc-arp-open');
      button.setAttribute('aria-expanded', String(open));
      return;
    }
    if (keyData.arpLen) { this.noteLength = +keyData.arpLen; return this.paint(); }
    const trackModule = button.closest<HTMLElement>('[data-arp-trk]');
    if (trackModule) this.selectedTrack = +trackModule.dataset.arpTrk!;
    if (!song) return;
    if (keyData.arpWave) return void this.post({ tracks: this.only({ wave: keyData.arpWave }) });
    if (keyData.arpLevel !== undefined) return void this.post({ tracks: this.only({ level_db: keyData.arpLevel === 'off' ? null : +keyData.arpLevel }) });
    if (keyData.arpTune) return void this.post({ tracks: this.only({ tune_hz: +keyData.arpTune }) });
    if (keyData.arpDecay) return void this.post({ tracks: this.only({ decay_ms: +keyData.arpDecay }) });
    switch (keyData.arp) {
      case 'play': return void this.post({ active: !song.active }, '[data-arp="play"]');
      case 'tx': {
        const on = !this.transmitting;
        // Silence on the network helps nobody: `TX` also plays the song.
        if (on && !song.active) void this.post({ active: true }, '[data-arp="play"]');
        void this.call('/api/aes67', { flow_id: TRANSMITTER_ID, enabled: on, ...TRANSMITTER_PICK }, '[data-arp="tx"]').then((reply) => { this.takeTransmitter(reply); this.paint(); });
        return;
      }
      case 'slower': return void this.post({ bpm: Math.max(40, song.bpm - 4) });
      case 'faster': return void this.post({ bpm: Math.min(240, song.bpm + 4) });
      case 'generate': return void this.post({ generate: null });
      case 'clear': return void this.post({ clear: true });
    }
  }

  /** Gives the Tap API call of an arpeggio control, for the card that a resting pointer opens (XTM src/app/api-hover.ts). Why: each control shows its API. */
  apiOf(element: Element): ApiTarget | null {
    const hovered = element as HTMLElement;
    if ((hovered.tagName !== 'BUTTON' && !hovered.matches('canvas.rc-arp-roll')) || !this.boundTo?.contains(hovered) || !hovered.closest('.rc-arp-panel')) return null;
    const trackModule = hovered.closest<HTMLElement>('[data-arp-trk]');
    if (trackModule) this.selectedTrack = +trackModule.dataset.arpTrk!;
    const song = this.song, keyData = hovered.dataset, track = song?.tracks[this.selectedTrack];
    const module = 'M452M Arpeggio';
    const does = `An 8-channel song on its own flow (${TRANSMITTER_ID}) and AES67 transmitter (.22); the Audio Tap plays it`;
    const post = (control: string, value: string, range: string, body: Record<string, unknown>, read: string): ApiTarget =>
      ({ module, does, control, value, range, method: 'POST', path: '/api/arpeggio', body, read: `/api/arpeggio → ${read}` });
    const channelName = `CH ${this.selectedTrack + 1}`;
    const levelText = (level: number | null | undefined) => (level === null ? 'OFF' : level === undefined ? '—' : String(level));
    if (hovered.matches('canvas.rc-arp-roll')) {
      const drum = isDrum(track?.wave ?? '');
      return post(`ROLL (${channelName})`, `${track?.notes.length ?? 0} notes`, drum ? 'step 0 … 63: a hit on or off' : 'step 0 … 63 · pitch 0 … 47 (from base_midi) · len in sixteenths: a note on or off',
        { toggle: drum ? { track: this.selectedTrack, step: 0 } : { track: this.selectedTrack, step: 0, pitch: 24, len: this.noteLength } }, `tracks[${this.selectedTrack}].notes`);
    }
    if (keyData.arpLen) {
      return { module, does, control: 'NOTE', value: NOTE_LENGTHS.find(([steps]) => steps === this.noteLength)?.[1] ?? String(this.noteLength), range: NOTE_LENGTHS.map(([, label]) => label).join(' | '),
        method: 'LOCAL', path: 'the length a click on the roll writes: toggle.len in POST /api/arpeggio' };
    }
    if (keyData.arpWave) return post(`${channelName} VOICE`, track?.wave ?? '—', [...TONES, ...DRUMS].map(([wave]) => wave).join(' | '), { tracks: this.only({ wave: keyData.arpWave }) }, `tracks[${this.selectedTrack}].wave`);
    if (keyData.arpLevel !== undefined) {
      return post(`${channelName} LEVEL`, `${levelText(track?.level_db)} dBFS`, LEVELS.map(([, label]) => label).join(' | ') + ' dBFS (OFF: null)',
        { tracks: this.only({ level_db: keyData.arpLevel === 'off' ? null : +keyData.arpLevel }) }, `tracks[${this.selectedTrack}].level_db`);
    }
    if (keyData.arpTune) {
      const drumKeys = DRUM_KEYS[track?.wave ?? '']?.tune;
      return post(`${channelName} TUNE`, `${track?.tune_hz ?? '—'} Hz`, drumKeys ? `${drumKeys[0][0]} … ${drumKeys[drumKeys.length - 1][0]} Hz` : 'drums only', { tracks: this.only({ tune_hz: +keyData.arpTune }) }, `tracks[${this.selectedTrack}].tune_hz`);
    }
    if (keyData.arpDecay) {
      return post(`${channelName} DECAY`, `${track?.decay_ms ?? '—'} ms`, '10 … 2000 ms (to fall 60 dB)', { tracks: this.only({ decay_ms: +keyData.arpDecay }) }, `tracks[${this.selectedTrack}].decay_ms`);
    }
    const bpm = song?.bpm ?? 120;
    switch (keyData.arp) {
      case 'play': return post('PLAY', song?.active ? 'playing' : 'stopped', 'true | false', { active: !song?.active }, 'active');
      case 'tx': return { module, does, control: 'TX', value: this.transmitting ? 'on air' : 'off', range: 'true | false (TX on also plays the song)',
        method: 'POST', path: '/api/aes67', body: { flow_id: TRANSMITTER_ID, enabled: !this.transmitting }, read: `/api/aes67 → transmitters[flow_id = ${TRANSMITTER_ID}].running` };
      case 'slower': return post('TEMPO −', `${Math.round(bpm)} BPM`, '40 … 240 BPM, 4 a press', { bpm: Math.max(40, bpm - 4) }, 'bpm');
      case 'faster': return post('TEMPO +', `${Math.round(bpm)} BPM`, '40 … 240 BPM, 4 a press', { bpm: Math.min(240, bpm + 4) }, 'bpm');
      case 'generate': return post('NEW', song ? `seed ${song.seed}` : '—', 'null: a new song; a number: that seed\'s song', { generate: null }, 'seed');
      case 'clear': return post('CLEAR', song ? `${song.tracks.reduce((noteCount, track) => noteCount + track.notes.length, 0)} notes` : '—', 'every track empty', { clear: true }, 'tracks[].notes');
    }
    return null;
  }

  /** Gives a tracks list that changes only the selected track. Why: a POST changes one track. */
  private only(change: Partial<Track>): (Partial<Track> | null)[] {
    return Array.from({ length: TRACKS }, (_, trackIndex) => (trackIndex === this.selectedTrack ? change : null));
  }

  /** Lights the keys and the strips of each module and ARP from the song. Why: each reply and click. */
  paint(): void {
    const root = this.boundTo, panel = root?.querySelector<HTMLElement>('.rc-arp-panel');
    if (!panel) return;
    const song = this.song, up = this.tap === true;
    if (!up || !song) {
      this.status(this.tap === false ? 'The TAP is not running: the arpeggio plays in the TAP.' : '');
      panel.classList.add('rc-arp-off');
      return;
    }
    panel.classList.remove('rc-arp-off');
    this.status('');
    const set = (selector: string, on: boolean, label?: string) => {
      const button = panel.querySelector<HTMLElement>(selector);
      if (!button) return;
      button.classList.toggle('active', on);
      if (label) button.title = `${label} ${on ? 'on' : 'off'}`;
    };
    set('[data-arp="play"]', song.active, 'PLAY');
    set('[data-arp="tx"]', this.transmitting, 'TRANSMIT');
    // TEST MODE (Tap #10): the refused keys keep their yellow alarm until the Tap refuses nothing.
    paintRefused(panel, (song as { refused?: string | null }).refused ?? null);
    panel.querySelector('#arpBpm')!.textContent = `${Math.round(song.bpm)} BPM`;
    panel.querySelectorAll<HTMLElement>('[data-arp-len]').forEach((button) => button.classList.toggle('active', +button.dataset.arpLen! === this.noteLength));
    // Each channel module: its name, voice, level, a drum's TUNE and DECAY (a tone has none: the rows are removed).
    panel.querySelectorAll<HTMLElement>('.rc-arp-ch-mod').forEach((module) => {
      const trackIndex = +module.dataset.arpTrk!, track = song.tracks[trackIndex];
      if (!track) return;
      const paintKey = JSON.stringify([track.name, track.wave, track.level_db, track.tune_hz, track.decay_ms]);
      if (module.dataset.key === paintKey) return;
      module.dataset.key = paintKey;
      const voice = [...TONES, ...DRUMS].find(([wave]) => wave === track.wave);
      module.querySelector('.rc-arp-name span')!.textContent = track.name;
      module.classList.toggle('rc-arp-muted', track.level_db === null);
      module.title = `CH ${trackIndex + 1} ${track.name}: ${voice?.[1] ?? track.wave}, ${track.level_db === null ? 'off' : `${track.level_db} dBFS`}`;
      module.querySelectorAll<HTMLElement>('[data-arp-wave]').forEach((button) => button.classList.toggle('active', button.dataset.arpWave === track.wave));
      module.querySelectorAll<HTMLElement>('[data-arp-level]').forEach((button) => button.classList.toggle('active', button.dataset.arpLevel === (track.level_db === null ? 'off' : String(track.level_db))));
      const keys = DRUM_KEYS[track.wave];
      const hats = track.wave.startsWith('hat');
      const row = (selector: string, title: string, attribute: string, list: [number, string][] | undefined, now: number | undefined, unit: string) => {
        const group = module.querySelector<HTMLElement>(selector)!;
        group.dataset.title = title;
        group.hidden = !list;
        group.querySelector('.wbs-keys')!.innerHTML = (list ?? []).map(([value, label]) =>
          `<button type="button" class="wbs-key${value === now ? ' active' : ''}" data-arp-${attribute}="${value}" title="${value} ${unit}">${label}</button>`).join('');
      };
      row('.rc-arp-tune', hats ? 'TUNE kHz' : 'TUNE Hz', 'tune', keys?.tune, track.tune_hz, 'Hz');
      row('.rc-arp-decay', 'DECAY ms', 'decay', keys?.decay, track.decay_ms, 'ms');
    });
    this.draw();
  }

  /** Draws the roll of each channel. Why: the frame loop. */
  private draw(): void {
    this.boundTo?.querySelectorAll<HTMLCanvasElement>('canvas.rc-arp-roll').forEach((canvas) => this.drawRoll(canvas));
  }

  /** Gives the playhead's step now (fractional), or null while stopped. Why: the rolls' playhead and lit keys. */
  private playPosition(): number | null {
    const song = this.song;
    if (!song?.running) return null;
    const secondsPerStep = 60 / song.bpm / 4;
    return (this.head.step + (performance.now() - this.head.at) / 1000 / secondsPerStep) % STEPS;
  }

  /** Draws a channel's roll: the keyboard across the top (a key lit while its note plays), the notes that fall from
   *  it, a line at each beat and bar, the playhead that moves down. A drum's roll is one lane: one hit on a step.
   *  Why: the piano roll of each channel. */
  private drawRoll(canvas: HTMLCanvasElement): void {
    const song = this.song, trackIndex = +canvas.dataset.arpRoll!, track = song?.tracks[trackIndex];
    if (!song || !track) return;
    const context = canvas.getContext('2d')!;
    const ink = getComputedStyle(canvas).color || '#ddd';
    const width = canvas.width, height = canvas.height, drum = isDrum(track.wave);
    const muted = track.level_db === null;
    const hue = HUES[trackIndex];
    const playhead = this.playPosition();
    const now = playhead === null ? -1 : Math.floor(playhead);
    const sounding = new Set<number>();
    for (const [start, noteLength, pitch] of track.notes) if (now >= 0 && (now - start + STEPS) % STEPS < (drum ? 1 : noteLength)) sounding.add(drum ? 0 : pitch);
    context.clearRect(0, 0, width, height);
    // The columns: the column of a black key is darker.
    if (!drum) {
      for (let pitch = 0; pitch < PITCHES; pitch++) {
        const black = NAMES[(song.base_midi + pitch) % 12].includes('#');
        context.globalAlpha = black ? 0.16 : 0.05;
        context.fillStyle = ink;
        context.fillRect(pitch * COLUMN_WIDTH, KEYBOARD_HEIGHT, COLUMN_WIDTH, height - KEYBOARD_HEIGHT);
        if (NAMES[(song.base_midi + pitch) % 12] === 'C') { context.globalAlpha = 0.3; context.fillRect(pitch * COLUMN_WIDTH, KEYBOARD_HEIGHT, 0.6, height - KEYBOARD_HEIGHT); }
      }
    } else {
      context.globalAlpha = 0.08;
      context.fillStyle = ink;
      context.fillRect(0, KEYBOARD_HEIGHT, width, height - KEYBOARD_HEIGHT);
    }
    // The beat and bar lines across.
    for (let step = 0; step <= STEPS; step++) {
      context.globalAlpha = step % 16 === 0 ? 0.6 : step % 4 === 0 ? 0.25 : 0.07;
      context.fillStyle = ink;
      context.fillRect(0, KEYBOARD_HEIGHT + step * ROW_HEIGHT, width, step % 16 === 0 ? 1.5 : 0.6);
    }
    // The notes.
    context.fillStyle = `hsl(${hue} 85% 58%)`;
    for (const [start, noteLength, pitch, velocity] of track.notes) {
      context.globalAlpha = (muted ? 0.4 : 1) * (drum ? 0.45 + 0.55 * (velocity ?? 0.8) : 1);
      const horizontalPosition = drum ? 3 : pitch * COLUMN_WIDTH + 0.5, noteWidth = drum ? width - 6 : COLUMN_WIDTH - 1;
      const first = drum ? 1 : Math.min(noteLength, STEPS - start);
      context.fillRect(horizontalPosition, KEYBOARD_HEIGHT + start * ROW_HEIGHT + 0.5, noteWidth, first * ROW_HEIGHT - 1);
      // A note after the 4th bar continues at the top.
      if (!drum && noteLength > first) context.fillRect(horizontalPosition, KEYBOARD_HEIGHT + 0.5, noteWidth, (noteLength - first) * ROW_HEIGHT - 1);
    }
    context.globalAlpha = 1;
    // The keyboard on top: white keys, the black keys shorter; a key lights while its note plays.
    if (drum) {
      context.fillStyle = sounding.size ? `hsl(${hue} 90% 62%)` : `hsl(${hue} 60% 30%)`;
      context.fillRect(1, 1, width - 2, KEYBOARD_HEIGHT - 3);
    } else {
      context.fillStyle = '#0b0c0e';
      context.fillRect(0, 0, width, KEYBOARD_HEIGHT);
      for (let pitch = 0; pitch < PITCHES; pitch++) {
        const black = NAMES[(song.base_midi + pitch) % 12].includes('#');
        if (black) continue;
        context.fillStyle = sounding.has(pitch) ? `hsl(${hue} 90% 62%)` : '#eeeae0';
        context.fillRect(pitch * COLUMN_WIDTH - (pitch > 0 && NAMES[(song.base_midi + pitch - 1) % 12].includes('#') ? COLUMN_WIDTH / 2 : 0) + 0.5, 0,
          COLUMN_WIDTH * (1 + (pitch > 0 && NAMES[(song.base_midi + pitch - 1) % 12].includes('#') ? 0.5 : 0) + (pitch < PITCHES - 1 && NAMES[(song.base_midi + pitch + 1) % 12].includes('#') ? 0.5 : 0)) - 1, KEYBOARD_HEIGHT - 2);
      }
      for (let pitch = 0; pitch < PITCHES; pitch++) {
        if (!NAMES[(song.base_midi + pitch) % 12].includes('#')) continue;
        context.fillStyle = sounding.has(pitch) ? `hsl(${hue} 90% 55%)` : '#16171a';
        context.fillRect(pitch * COLUMN_WIDTH, 0, COLUMN_WIDTH, KEYBOARD_HEIGHT * 0.6);
      }
    }
    // The playhead (it glows while the song plays).
    if (playhead !== null) {
      context.fillStyle = '#22c55e';
      context.shadowColor = 'rgba(34, 197, 94, 0.8)';
      context.shadowBlur = 6;
      context.fillRect(0, KEYBOARD_HEIGHT + playhead * ROW_HEIGHT, width, 2);
      context.shadowBlur = 0;
    }
  }
}
