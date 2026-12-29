/** Chibi model registry (Marco, Dec 28): Meshy Killua pilot quality very good
 *  (30 credits/model) but GLB download is paid-only, so no spend/upgrade.
 *  $0 route: procedural chibi bodies (bodies.ts) stay canonical. When a GLB
 *  legitimately exists (Blender export or future approved Meshy download),
 *  All 27 reference sheets complete Dec 28 (~/workspace/projects/agent-hq/reference/). Register its URL here and the loader swaps it in per character. */
export const CHIBI_GLB: Record<string, string | null> = {
  marco: null, lelouch: null, killua: null, senku: null, frieren: null,
  ayanokoji: null, kurapika: null, yor: null, jinwoo: null, gojo: null,
  levi: null, nobara: null, erwin: null, denji: null, chrome: null,
  armin: null, tenya: null, yuta: null, nami: null, momo: null,
  izuku: null, mitsuri: null, hange: null, fern: null, kafka: null,
  nanami: null, will: null, iggy: null, clip: null,
};
export const glbFor = (botId: string): string | null => CHIBI_GLB[botId] ?? null;
