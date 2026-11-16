// Serrano Signal icon mark: a mountain ridge that turns into a signal line.
// Redrawn as two strokes from the brand sheet (serrano-signal-brand-sheet.png,
// "icon only" variant) and fitted to it pixel by pixel. One source of truth for
// the header, the login page, the lobby sign texture and the favicon files.
export const MARK_VIEWBOX = { w: 190, h: 96 } as const;
/** The ridge: base right end, base left corner, three peaks, the descent. Mitered corners. */
export const MARK_RIDGE = 'M117.1 91.5H6.1L38.8 39.1 46.4 52.9 62.2 27 68.9 38.6 88.4 6.4 109 39.4';
/** The signal: flat lead-in, three spikes, flat tail. Round joins. */
export const MARK_SIGNAL = 'M97.1 58.8H114.6L122.2 34.8 132.1 92.6 144 13.5 156 92.6 165.7 34.8 173.4 58.8H190';
export const MARK_STROKE = 6.71;
export const TERRACOTTA = '#d85a38';

/** Inline SVG markup. `stroke` defaults to currentColor so CSS can theme it. */
export function markSvg(opts: { stroke?: string; cls?: string; width?: number } = {}): string {
  const s = opts.stroke ?? 'currentColor';
  const cls = opts.cls ? ` class="${opts.cls}"` : '';
  const wAttr = opts.width ? ` width="${opts.width}" height="${Math.round((opts.width * MARK_VIEWBOX.h) / MARK_VIEWBOX.w)}"` : '';
  return `<svg${cls} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_VIEWBOX.w} ${MARK_VIEWBOX.h}"${wAttr} aria-hidden="true" focusable="false"><g fill="none" stroke="${s}" stroke-width="${MARK_STROKE}"><path d="${MARK_RIDGE}" stroke-miterlimit="10"/><path d="${MARK_SIGNAL}" stroke-linejoin="round"/></g></svg>`;
}
