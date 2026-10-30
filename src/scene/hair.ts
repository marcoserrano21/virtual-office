// Hair piece feature bits, shared by the body batch and the avatar (kept apart to avoid an import loop).
import type { HairPiece } from '../team';

/** Feature bits for the optional head pieces. 0 means always drawn. */
export const FEAT: Record<HairPiece, number> = {
  short: 1, long: 2, sides: 4, bob: 8, bangs: 16, spiky: 32, twin: 64, pony: 128, band: 256, glasses: 512,
};
