/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The layout helpers of the generator modules: quadrants, dot-matrix key groups and the spitter meter slots.
 *
 * Quadrants (user, 2026-12-01: "think quadrants"): a module's groups in a 2 × 2 layout. Each quadrant is a column of
 * groups on the XTM's (Ward-Beck XTM console) one row pitch (--wbs-row). Rows do not stretch to fill a quarter ("spacing between these should
 * be the same across the app"). The bottom pair starts below the taller top quadrant, and the space that is left
 * stays at the module's foot. The look is the module kit's (XTM css/components/wbs-modules.css, .wbs-quads).
 *
 * Why a separate file: the Bit Spitter faces share these helpers. Used by: views/bit-set-panel.ts,
 * views/bit-spitter-set-panel.ts, views/bit-spitter-batch-panel.ts.
 */

import { dotNameSvg, fitDots } from '../../../src/views/xtm/lib/dot-name';

/** The markup of one group (`rows` is kept for callers; the pitch, not the share, sets its height now). Why: a quadrant entry. */
export interface QuadGroup { html: string; rows?: number }

/** Gives the HTML (HyperText Markup Language) of four quadrants: top left, top right, bottom left, bottom right. Why: each module's 2 × 2 layout. */
export function quads(quarters: [QuadGroup[], QuadGroup[], QuadGroup[], QuadGroup[]]): string {
  return `<div class="wbs-quads rc-quads">${quarters
    .map((groups) => `<div class="wbs-quad rc-quad">${groups.map((group) => group.html).join('')}</div>`)
    .join('')}</div>`;
}

/** Gives the text that the 5×7 font can draw of a label: capitals, with words for the marks that it does not have (Ø 180° → PHASE 180). Why: `strip`. */
const dotMatrixText = (label: string) => label.replace(/Ø/g, 'PHASE').replace(/°/g, '').replace(/…/g, '...').replace(/\s+/g, ' ').trim().toUpperCase();

/** The letters on each screen of a `strip`. Why: the letters have one size in each group. */
const DOT_MATRIX_COLUMNS = 6;
/**
 * Gives the HTML of a group of choices: one red dot-matrix screen for each line, with its latching key next to it as
 * the selector (user, 2026-12-05: "i want to see the list as dot matrix art … and a selector"). The line picked turns
 * green, screen and key (css/components/wbs-modules.css .wbs-sels-dm). Each screen is DM_COLS letters. A longer label
 * is shortened to fit (fitDots), not squeezed: dot matrix has a fixed width.
 *
 * Why: each key group of the Bit Spitter faces.
 */
export function strip(title: string, lines: string, aria = title, role = 'group'): string {
  const label = /(<button\b[^>]*\bclass="wbs-sel\b[^"]*"[^>]*>)<span>([^<]*)<\/span>/g;
  const columns = DOT_MATRIX_COLUMNS;
  const screens = lines.replace(label, (_, open: string, label: string) => {
    const fitted = fitDots(dotMatrixText(label), columns);
    return `${open}<span class="dm-name" style="--dm-cols:${columns}"><span class="dm-sr">${label}</span>`
      + dotNameSvg(fitted, columns, 'red').replace('<svg ', '<svg class="dm-r" ') + dotNameSvg(fitted, columns, 'green').replace('<svg ', '<svg class="dm-g" ') + '</span>';
  });
  return `<div class="wbs-mod-grp"${title ? ` data-title="${title}"` : ''}><div class="wbs-sels wbs-sels-dm" role="${role}" aria-label="${aria}">${screens}</div></div>`;
}

/**
 * Gives the meter slots on top of a spitter module (user, 2026-12-03: "each spitter needs a meter"): one bar for each
 * channel in `chans` of `flow`. The view fills the [data-meter-ch] slots from the host's micro POD-22s (GeneratorsView).
 *
 * Why: each spitter module shows its level.
 */
export const spitterMeter = (flow: string, channels: number[]): string =>
  `<div class="wbs-mod-meter bs-meter" data-bs-flow="${flow}" aria-hidden="true">${channels.map((channel) => `<div class="bs-meter-ch" data-meter-ch="${channel}"></div>`).join('')}</div>`;
