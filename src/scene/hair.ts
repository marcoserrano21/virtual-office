// Per-character chibi hair (3.6.2). Marco: "The hairs are all also messed
// up. They all look and shaped the same." The old system was one shared cap
// plus identical feature pieces (same bangs, same spikes, same sides) tinted
// per bot, so every silhouette read the same. Now every character has a
// researched spec — length, part, fringe shape, spikes, waves, tails,
// undercut, accessory — inspired by the real anime character's hair
// silhouette, drawn original, nothing copied. All 29 styles share one
// instanced hair mesh (bodies.ts): the spec rides per instance as four vec4
// params and the vertex shader reshapes the shared clump topology (fringe
// clump lengths by type, spike count/length/tilt, side/back/tail length,
// wave, asymmetry, undercut), so unique hair costs one draw call total and
// stays flat on mobile and low-end GPUs.

export type Fringe = 'blunt' | 'jagged' | 'curtain' | 'swept' | 'mshape' | 'longpoints' | 'none';
export type Tail = 'none' | 'twin' | 'pony' | 'braids';
export type HairAccessory = 'none' | 'ornaments' | 'band' | 'glasses' | 'butterfly' | 'headband' | 'clip' | 'buns' | 'goggles' | 'elf' | 'ahoge';

export interface HairSpec {
  /** one-line silhouette note, from researching the character's hair */
  note: string;
  /** crown volume: width, height (1 = the old shared cap) */
  vol: [number, number];
  fringe: Fringe;
  /** fringe length scale (0 hides it) */
  fringeLen: number;
  /** part / sweep direction: -1 swept left, 0 center, 1 swept right */
  part: number;
  /** side-lock length scale */
  side: number;
  /** back fall length scale (bob ~0.9, waist-long ~1.6) */
  back: number;
  /** visible spike count 0..9 */
  spikes: number;
  spikeLen: number;
  /** spike tilt: -1 swept back, 1 falling forward */
  spikeDir: number;
  tail: Tail;
  tailLen: number;
  /** wave/curl amplitude 0..0.6 */
  wave: number;
  /** left/right length asymmetry 0..0.6 */
  asym: number;
  /** shaved sides/back 0..0.8 */
  undercut: number;
  accessory: HairAccessory;
}

const H = (note: string, p: Partial<HairSpec>): HairSpec => ({
  note, vol: [1, 0.92], fringe: 'jagged', fringeLen: 0.9, part: 0,
  side: 0.55, back: 0.55, spikes: 0, spikeLen: 0, spikeDir: 0,
  tail: 'none', tailLen: 0, wave: 0.1, asym: 0.08, undercut: 0.1,
  accessory: 'none', ...p,
});

// Silhouettes researched per character (length, part, fringe, texture,
// signature accessory), original geometry. Marco and Iggy are originals.
export const HAIR_SPECS: Record<string, HairSpec> = {
  marco:    H('wavy crop side sweep, round glasses, hood frames hair', { vol: [1.02, 0.92], fringe: 'swept', fringeLen: 0.8, part: 0.35, side: 0.4, back: 0.45, wave: 0.45, undercut: 0.2, accessory: 'glasses' }),
  iggy:     H('split flame hair orange/navy, tall swept spikes', { vol: [1.08, 1.18], fringeLen: 0.5, side: 0.35, back: 0.5, spikes: 9, spikeLen: 1.55, spikeDir: -0.25, asym: 0.1, undercut: 0.1 }),
  lelouch:  H('sleek black, long center points, cheek locks to jaw', { vol: [1, 0.9], fringe: 'longpoints', fringeLen: 1.25, part: -0.1, side: 0.95, back: 0.75, wave: 0.25, asym: 0.05, undercut: 0 }),
  senku:    H('huge upright spikes, off-white with green tips', { vol: [0.95, 1.15], fringeLen: 0.8, side: 0.25, back: 0.3, spikes: 9, spikeLen: 1.7, spikeDir: -0.15, asym: 0.1, undercut: 0.35 }),
  erwin:    H('slicked side part, low crown, cropped sides', { vol: [1, 0.8], fringe: 'swept', fringeLen: 0.62, part: -0.7, side: 0.28, back: 0.25, wave: 0.05, undercut: 0.55 }),
  denji:    H('unkempt blond bed-head, jagged fringe, stray spikes', { vol: [1.03, 0.95], fringeLen: 0.95, part: 0.15, side: 0.45, back: 0.4, spikes: 5, spikeLen: 0.55, spikeDir: 0.35, wave: 0.15, asym: 0.3, undercut: 0.15 }),
  chrome:   H('brown spikes swept up, rope headband', { vol: [1, 1], fringeLen: 0.6, side: 0.3, back: 0.35, spikes: 7, spikeLen: 0.95, spikeDir: -0.3, asym: 0.2, undercut: 0.3, accessory: 'headband' }),
  frieren:  H('white twin-tails gold bows, elf ears, blunt fringe', { vol: [0.98, 0.88], fringe: 'blunt', fringeLen: 0.68, side: 0.8, back: 0.55, tail: 'twin', tailLen: 1.7, wave: 0.12, undercut: 0, accessory: 'elf' }),
  armin:    H('blond bob, blunt fringe over the whole forehead', { vol: [1.02, 0.9], fringe: 'blunt', fringeLen: 0.75, side: 0.95, back: 0.95, wave: 0.05, undercut: 0 }),
  tenya:    H('neat dark crop, side part, glasses', { vol: [0.97, 0.84], fringe: 'swept', fringeLen: 0.64, part: -0.55, side: 0.3, back: 0.3, wave: 0.03, undercut: 0.5, accessory: 'glasses' }),
  ayanokoji:H('brown medium fringe, flat and unbothered', { vol: [1, 0.92], fringeLen: 1.05, part: 0.1, side: 0.55, back: 0.5, wave: 0.1, asym: 0.12 }),
  yuta:     H('black messy medium, long jagged fringe', { vol: [1.02, 0.98], fringeLen: 1.2, part: -0.15, side: 0.7, back: 0.65, wave: 0.18, asym: 0.2 }),
  killua:   H('fluffy silver spikes, soft jagged fringe', { vol: [1.06, 1.05], fringeLen: 0.85, side: 0.5, back: 0.45, spikes: 8, spikeLen: 0.8, spikeDir: 0.1, wave: 0.1, asym: 0.18, undercut: 0.15 }),
  kurapika: H('blond bob past the chin, center-part curtain', { vol: [1, 0.9], fringe: 'curtain', fringeLen: 0.95, side: 1.05, back: 1, wave: 0.08, undercut: 0 }),
  nami:     H('long orange waves, deep side part', { vol: [1.03, 0.92], fringe: 'curtain', fringeLen: 0.8, part: 0.65, side: 1.15, back: 1.55, wave: 0.55, asym: 0.25, undercut: 0 }),
  yor:      H('hime cut: straight fringe, long cheek locks, gold ornaments', { vol: [1, 0.9], fringe: 'blunt', fringeLen: 0.85, side: 1.25, back: 1.6, wave: 0.05, asym: 0.02, undercut: 0, accessory: 'ornaments' }),
  momo:     H('brown twin buns + bob, blunt fringe', { vol: [1.02, 0.94], fringe: 'blunt', fringeLen: 0.78, side: 0.95, back: 0.95, wave: 0.2, asym: 0.05, undercut: 0, accessory: 'buns' }),
  nobara:   H('angled orange-brown bob, longer on one side', { vol: [1.04, 0.95], fringeLen: 0.9, part: 0.2, side: 0.85, back: 0.8, wave: 0.12, asym: 0.35, undercut: 0 }),
  izuku:    H('dark green messy curls, short wild spikes', { vol: [1.08, 1.05], fringeLen: 1, side: 0.55, back: 0.5, spikes: 6, spikeLen: 0.6, spikeDir: 0.15, wave: 0.35, asym: 0.25, undercut: 0.1 }),
  mitsuri:  H('pink-to-green braids, blunt fringe', { vol: [1.02, 0.92], fringe: 'blunt', fringeLen: 0.72, side: 0.9, back: 0.7, tail: 'braids', tailLen: 1.45, wave: 0.4, undercut: 0 }),
  jinwoo:  H('sleek black, swept fringe, tight undercut', { vol: [0.99, 0.9], fringe: 'swept', fringeLen: 1.1, part: 0.45, side: 0.45, back: 0.45, wave: 0.08, undercut: 0.45 }),
  hange:    H('messy brown ponytail, loose fringe, glasses', { vol: [1.03, 0.98], fringeLen: 1, part: -0.2, side: 0.75, back: 0.6, tail: 'pony', tailLen: 1, wave: 0.25, asym: 0.2, accessory: 'glasses' }),
  fern:     H('long purple twin-tails, blunt fringe', { vol: [0.99, 0.9], fringe: 'blunt', fringeLen: 0.68, side: 1.05, back: 0.8, tail: 'twin', tailLen: 1.7, wave: 0.08, asym: 0.02, undercut: 0 }),
  kafka:    H('adult messy crop, graying tips, uneven fringe', { vol: [1.01, 0.88], fringeLen: 0.8, part: 0.3, side: 0.4, back: 0.4, spikes: 3, spikeLen: 0.4, spikeDir: 0.2, wave: 0.15, asym: 0.25, undercut: 0.3 }),
  nanami:   H('blond slick side part, green round goggles', { vol: [0.98, 0.82], fringe: 'swept', fringeLen: 0.6, part: -0.75, side: 0.25, back: 0.25, wave: 0.03, undercut: 0.65, accessory: 'goggles' }),
  will:     H('black layered hair, ahoge curl', { vol: [1, 0.95], fringeLen: 1.05, part: 0.05, side: 0.65, back: 0.6, wave: 0.15, asym: 0.15, accessory: 'ahoge' }),
  gojo:     H('white cloud spikes billowing up, black blindfold', { vol: [1.05, 1.12], fringeLen: 0.7, side: 0.45, back: 0.4, spikes: 9, spikeLen: 1.05, spikeDir: -0.1, wave: 0.12, asym: 0.12, undercut: 0.2, accessory: 'band' }),
  clipbot:  H('teal asymmetric bob, shaved side, star clip', { vol: [1, 0.95], fringe: 'mshape', fringeLen: 0.85, part: 0.5, side: 0.8, back: 0.75, wave: 0.12, asym: 0.55, undercut: 0.5, accessory: 'clip' }),
  levi:     H('straight black, blunt short fringe, severe undercut', { vol: [0.97, 0.88], fringe: 'blunt', fringeLen: 0.75, part: -0.35, side: 0.32, back: 0.3, wave: 0.02, asym: 0.04, undercut: 0.75 }),
};
export const DEFAULT_HAIR: HairSpec = H('plain short crop', {});

const FRINGE_CODE: Record<Fringe, number> = { blunt: 0, jagged: 1, curtain: 2, swept: 3, mshape: 4, longpoints: 5, none: 6 };
const TAIL_CODE: Record<Tail, number> = { none: 0, twin: 1, pony: 2, braids: 3 };
export const ACCESSORY_CODE: Record<HairAccessory, number> = { none: 0, ornaments: 1, band: 2, glasses: 3, butterfly: 4, headband: 5, clip: 6, buns: 7, goggles: 8, elf: 9, ahoge: 10 };

function seedOf(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 997) / 997;
}

/**
 * Pack a spec into the four vec4 instance params the hair shader reads:
 * P1 volX, volY, fringeLen, part · P2 side, back, spikes, spikeLen ·
 * P3 spikeDir, tail+fringe codes, tailLen, wave · P4 asym, undercut,
 * accessory code, seed.
 */
export function hairParams(key: string): number[] {
  const s = HAIR_SPECS[key] ?? DEFAULT_HAIR;
  return [
    s.vol[0], s.vol[1], s.fringeLen, s.part,
    s.side, s.back, s.spikes, s.spikeLen,
    s.spikeDir, TAIL_CODE[s.tail] + FRINGE_CODE[s.fringe] * 8, s.tailLen, s.wave,
    s.asym, s.undercut, ACCESSORY_CODE[s.accessory], seedOf(key),
  ];
}
