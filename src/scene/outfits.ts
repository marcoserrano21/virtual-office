// Per-character chibi outfits from the Dec 28 reference sheets
// (~/workspace/projects/agent-hq/reference/VIRTUAL-OFFICE-CHARACTER-PACK.md).
// Marco: "where are our chibi characters? Right now they're the same ones we
// had." Hair/face were already per-character; the torso was a department-color
// capsule for everyone. This spec drives one instanced outfit mesh
// (bodies.ts): layers + prop + colors + scale per character, so silhouette
// differs in grayscale, not just tint. Original procedural geometry inspired
// by the sheets; no assets copied. Kafka patch stays blank, Armin base disc
// ignored, Jinwoo aura is trim only.
export type Layer =
  | 'coat' | 'skirt' | 'apron' | 'hood' | 'cloak' | 'collar' | 'tie' | 'belt'
  | 'tabard' | 'epaulettes' | 'backpack' | 'satchel' | 'harness' | 'armor'
  | 'pocket' | 'stripes' | 'bow' | 'scarf' | 'openfront' | 'shorts';
export type Prop =
  | 'none' | 'staff' | 'hammer' | 'katana' | 'sword' | 'book' | 'cup'
  | 'plush' | 'chain' | 'bolt' | 'patch' | 'crystal';

export interface OutfitSpec {
  note: string;
  top: string; accent: string; bottom: string; shoe: string;
  /** relative height vs Marco 1.00 (pack scale column) */
  scale: number;
  /** torso width multiplier */
  build: number;
  layers: Layer[];
  prop: Prop;
}

const O = (note: string, top: string, accent: string, bottom: string, shoe: string,
  scale: number, build: number, layers: Layer[], prop: Prop = 'none'): OutfitSpec =>
  ({ note, top, accent, bottom, shoe, scale, build, layers, prop });

export const OUTFITS: Record<string, OutfitSpec> = {
  marco:    O('mustard hoodie, pocket, backpack, glasses, navy pants, white sneakers', '#e0a32e', '#b57a1e', '#26324a', '#f7f4ee', 1.0, 1.0, ['hood', 'pocket', 'backpack']),
  iggy:     O('navy long coat, scarf, gold epaulettes/buttons, split flame hair', '#232a5e', '#e3b83c', '#1c2148', '#1c2148', 1.0, 0.96, ['coat', 'scarf', 'epaulettes', 'belt']),
  lelouch:  O('black high-collar coat, gold trim, white cravat, epaulettes', '#1d1b24', '#e3b83c', '#1d1b24', '#141318', 1.02, 0.94, ['coat', 'collar', 'tie', 'epaulettes']),
  killua:   O('teal open hoodie, white bolt tee, black shorts, teal sneakers', '#17808c', '#f4f2ec', '#26262b', '#17808c', 0.96, 0.9, ['hood', 'openfront', 'shorts'], 'bolt'),
  senku:    O('cream lab coat, blue shirt, rope belt, satchel, green hair tips', '#efe6d2', '#4a6a9e', '#3a3f4a', '#6a4a30', 1.0, 0.94, ['coat', 'openfront', 'belt', 'satchel']),
  frieren:  O('white-gold mage dress, black tights, staff, elf ears', '#f4efe2', '#c9a227', '#26262b', '#6a4a30', 0.97, 0.88, ['skirt', 'bow'], 'staff'),
  ayanokoji:O('red blazer gold trim, white shirt, dark tie', '#8e2432', '#e3b83c', '#1d1b24', '#2b2118', 1.0, 0.95, ['coat', 'openfront', 'tie']),
  kurapika: O('blue-gold tabard over white, hand chain', '#2e4a7a', '#e3b83c', '#33302e', '#2b2118', 0.98, 0.92, ['tabard'], 'chain'),
  yor:      O('burgundy dress, white apron, front bow, gold rose headband', '#6e2434', '#f7f2e8', '#6e2434', '#1c1a1e', 1.0, 0.9, ['skirt', 'apron', 'bow']),
  jinwoo:   O('black hooded coat, purple trim only, no glow mesh', '#1c1a26', '#7a4ae0', '#1c1a26', '#14121c', 1.01, 0.96, ['coat', 'hood', 'collar']),
  gojo:     O('navy high-collar uniform, gold buttons, blindfold on forehead', '#232a4a', '#e3b83c', '#1c1e28', '#14151c', 1.03, 0.97, ['collar', 'belt']),
  levi:     O('brown jacket, white cravat, harness, green cloak, tall boots', '#6a5138', '#f4efe2', '#33302e', '#4a3626', 0.95, 0.92, ['cloak', 'tie', 'harness'], 'none'),
  nobara:   O('navy uniform, skirt, hammer, belt pouch', '#2a3050', '#e3b83c', '#1c1e28', '#6a4a30', 0.97, 0.9, ['skirt', 'belt'], 'hammer'),
  erwin:    O('brown jacket, harness, green cloak, broad', '#6a5138', '#4a5e3a', '#e8ddc8', '#4a3626', 1.04, 1.08, ['cloak', 'harness']),
  denji:    O('white shirt, black tie, toothy grin, plush at feet', '#f4f0e6', '#26262b', '#26262b', '#3a3a40', 0.98, 0.95, ['tie'], 'plush'),
  chrome:   O('blue sleeveless tunic, rope belt, pouch, headband', '#3a6a9e', '#c9a86a', '#5a4632', '#6a4a30', 0.97, 0.95, ['belt', 'satchel']),
  armin:    O('brown jacket, harness, green cloak, book (no base disc)', '#6a5138', '#4a5e3a', '#e8ddc8', '#4a3626', 0.96, 0.9, ['cloak', 'harness'], 'book'),
  tenya:    O('white-navy armor suit, blue belt, calf engines, glasses', '#eef0f2', '#2e4a8e', '#2e3a5e', '#d8dce2', 1.02, 1.02, ['armor', 'belt']),
  yuta:     O('white high-collar jacket, katana on back', '#f0ece2', '#e3b83c', '#2e3242', '#26262b', 0.99, 0.94, ['collar'], 'katana'),
  nami:     O('blue-white striped tee, jeans, gold staff', '#4a7ab5', '#f4f2ec', '#3a5a8e', '#c9a86a', 1.0, 0.9, ['stripes'], 'staff'),
  momo:     O('pink sweater, cream skirt, twin buns, coffee cup', '#e8a8b8', '#f4ead2', '#f4ead2', '#8a5a44', 0.94, 0.92, ['skirt', 'bow', 'stripes'], 'cup'),
  izuku:    O('green hero suit, belt, red shoes, freckles', '#2e6a4a', '#c93a3a', '#2e6a4a', '#c93a3a', 0.96, 0.94, ['armor', 'belt']),
  mitsuri:  O('white haori, black uniform skirt, pink-green braids', '#f4efe6', '#26262b', '#26262b', '#6a4a30', 0.98, 0.92, ['coat', 'skirt', 'openfront']),
  hange:    O('brown jacket, harness, green cloak, ponytail, glasses', '#6a5138', '#4a5e3a', '#e8ddc8', '#4a3626', 0.99, 0.94, ['cloak', 'harness']),
  fern:     O('white dress, purple bow, branch staff, crystal', '#f4f0f6', '#7a5aa8', '#26262b', '#4a3626', 0.95, 0.88, ['skirt', 'bow'], 'crystal'),
  kafka:    O('black-grey defense armor, blank shoulder patch', '#33363e', '#8a929e', '#26292f', '#1c1e22', 1.01, 1.06, ['armor', 'belt'], 'patch'),
  nanami:   O('beige suit, blue shirt, yellow dotted tie, goggles', '#d8c8a8', '#e3c83c', '#c8b898', '#6a4a30', 1.02, 1.0, ['coat', 'openfront', 'tie'], 'sword'),
  will:     O('white shirt, black-gold cape coat, ahoge, sword at hip', '#f4f0e6', '#e3b83c', '#1d1b24', '#141318', 0.97, 0.94, ['coat', 'collar'], 'sword'),
  clipbot:  O('teal asymmetric bob, star clip, cream cardigan', '#7ab5b0', '#f2c94c', '#3a4a52', '#f4f2ec', 0.95, 0.92, ['pocket']),
};
export const DEFAULT_OUTFIT: OutfitSpec = O('plain', '#9a8f85', '#f4efe2', '#4a423c', '#2e2723', 1, 0.95, []);

export const LAYER_CODE: Record<Layer, number> = {
  coat: 1, skirt: 2, apron: 3, hood: 4, cloak: 5, collar: 6, tie: 7, belt: 8,
  tabard: 9, epaulettes: 10, backpack: 11, satchel: 12, harness: 13, armor: 14,
  pocket: 15, stripes: 16, bow: 17, scarf: 18, openfront: 19, shorts: 20,
};
export const PROP_CODE: Record<Prop, number> = {
  none: 0, staff: 1, hammer: 2, katana: 3, sword: 4, book: 5, cup: 6,
  plush: 7, chain: 8, bolt: 9, patch: 10, crystal: 11,
};
/** bitmask of layers for the outfit shader (roles 1..20) */
export function layerMask(spec: OutfitSpec): number {
  return spec.layers.reduce((m, l) => m | (1 << LAYER_CODE[l]), 0);
}
