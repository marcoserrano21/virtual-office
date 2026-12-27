// Phase 1 audit: one founding truth. A spot claims only on signed agreement
// or first paid founding invoice, whichever comes first (Marco Dec 26).
export const FOUNDING_TOTAL = 3;
export const FOUNDING_PRICE_CENTS = 40000;
export interface FoundingClaim { client: string; via: 'signed' | 'paid'; at: string | null }
export interface FoundingState { total: number; claimed: number; open: number; claims: FoundingClaim[]; label: string }
const norm = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
export function foundingState(input: {
  agreements?: readonly { client: string; sprint: string; priceCents: number; status: string; acceptedDate?: string | null; prospectKey?: string }[];
  proposals?: readonly { id?: number | null; prospectKey: string; company?: string | null; clientName: string; sprint: string; founding?: boolean; foundingConfirmed?: boolean; priceCents: number }[];
  jobs?: readonly { job: { id: number; client: string; prospectKey?: string | null; proposalId?: number | null; sprint: string; priceCents: number; test?: boolean }; invoices?: readonly { status: string; deletedAt?: number | null }[] }[];
  invoices?: readonly { client: string; status: string; amountCents: number; paidDate?: string | null; test?: boolean; deletedAt?: number | null }[];
}): FoundingState {
  const claims = new Map<string, FoundingClaim>();
  const add = (key: string, client: string, via: FoundingClaim['via'], at: string | null) => {
    const k = norm(key) || norm(client); if (!k) return;
    const old = claims.get(k);
    if (!old || (at && (!old.at || at < old.at))) claims.set(k, { client, via, at });
  };
  for (const a of input.agreements ?? []) if (a.status === 'accepted' && a.sprint === 'discovery' && a.priceCents === FOUNDING_PRICE_CENTS) add(a.prospectKey || a.client, a.client, 'signed', a.acceptedDate ?? null);
  const foundingClients = new Set<string>();
  for (const p of input.proposals ?? []) if (p.sprint === 'discovery' && p.founding && p.foundingConfirmed && p.priceCents === FOUNDING_PRICE_CENTS) { foundingClients.add(norm(p.company || p.clientName)); foundingClients.add(norm(p.prospectKey)); }
  for (const f of input.jobs ?? []) {
    const j = f.job; if (j.test || j.sprint !== 'discovery' || j.priceCents !== FOUNDING_PRICE_CENTS) continue;
    foundingClients.add(norm(j.client)); if (j.prospectKey) foundingClients.add(norm(j.prospectKey));
    if ((f.invoices ?? []).some(i => i.status === 'paid' && !i.deletedAt)) add(j.prospectKey || j.client, j.client, 'paid', null);
  }
  for (const i of input.invoices ?? []) {
    if (i.test || i.deletedAt || i.status !== 'paid') continue;
    if (![20000, FOUNDING_PRICE_CENTS].includes(i.amountCents)) continue;
    if (foundingClients.has(norm(i.client))) add(i.client, i.client, 'paid', i.paidDate ?? null);
  }
  const list = [...claims.values()].sort((a,b)=>(a.at??'9999').localeCompare(b.at??'9999') || a.client.localeCompare(b.client)).slice(0, FOUNDING_TOTAL);
  const claimed = list.length, open = FOUNDING_TOTAL - claimed;
  return { total: FOUNDING_TOTAL, claimed, open, claims: list, label: `${open} founding ${open===1?'spot':'spots'} open · $400 Discovery · first 3` };
}
/** Marco Dec 26: once all 3 founding spots are claimed, every founding
    section/box/pill disappears — no "0 spots open" dead box anywhere. */
export const foundingVisible=(s:FoundingState)=>s.open>0;
export const foundingSeats = (s: FoundingState) => '●'.repeat(s.claimed) + '○'.repeat(s.open);
