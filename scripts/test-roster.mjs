// Canonical roster integrity. The frozen fixture is from master c0b9711, not a second runtime roster.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
// The browser uses extensionless TS imports. Resolve those in Node for the real layout and demo.
registerHooks({ resolve(spec, context, next) {
  try { return next(spec, context); }
  catch (e) {
    if (e.code === 'ERR_MODULE_NOT_FOUND' && /^\.{1,2}\//.test(spec) && !/\.[a-z]+$/i.test(spec)) return next(spec + '.ts', context);
    throw e;
  }
} });
const { TEAM, BOT_IDS, ROSTER, byKey, directReports } = await import('../src/team.ts');
const { SEATS, DESKS, MARCO_SEAT, KILLUA_ID, claimBreakSpot, KILLUA_SPOT, zoneById } = await import('../src/scene/layout.ts');
const { demoSnapshot } = await import('../src/demo-data.ts');
const { chainOf, canHandOff } = await import('../src/with.ts');
const { default: viteConfig } = await import('../vite.config.ts');
const baseline = JSON.parse(readFileSync(new URL('./fixtures/roster-c0b9711.json', import.meta.url), 'utf8'));
let count = 0, fails = 0;
function t(name, fn) {
  count++;
  try { fn(); console.log('ok  ', name); }
  catch (e) { fails++; console.log('FAIL', name, '\n    ', e.message); }
}
const activeKeys = ['killua','lelouch','levi','frieren','gojo','senku','yor','jinwoo','kurapika','clipbot','ayanokoji','iggy'];
const managers = {killua:'marco',lelouch:'marco',levi:'lelouch',frieren:'lelouch',gojo:'frieren',senku:'lelouch',yor:'killua',jinwoo:'killua',kurapika:'lelouch',clipbot:'gojo',ayanokoji:'lelouch'};
t('28 bots plus Marco, with 12 active and 16 scenery and unique keys and IDs', () => {
  assert.equal(TEAM.length, 29);
  assert.equal(TEAM.filter(m => !m.lead && !m.scenery).length, 12);
  assert.equal(TEAM.filter(m => m.scenery).length, 16);
  assert.equal(new Set(TEAM.map(m => m.botId)).size, TEAM.length);
  assert.equal(new Set(TEAM.map(m => m.key)).size, TEAM.length);
  assert.deepEqual(TEAM.filter(m => !m.lead && !m.scenery).map(m=>m.key).sort(), activeKeys.sort());
});
t('original identities, departments, desks and hair colors retained', () => {
  // 3.6.2: hair silhouette moved to per-character specs (scene/hair.ts);
  // look now carries colors only, so compare colors, not the old pieces.
  for (const old of baseline) for (const field of ['botId','name','shortName','from','department','desk']) {
    if (old.key === 'ayanokoji' && (field === 'department' || field === 'desk')) continue;
    assert.deepEqual(byKey(old.key)[field], old[field], `${old.key}: ${field}`);
  }
  for (const old of baseline) {
    if (!old.look) continue;
    assert.equal(byKey(old.key).look.hair, old.look.hair, `${old.key}: hair color`);
    if (old.look.hair2) assert.equal(byKey(old.key).look.hair2, old.look.hair2, `${old.key}: hair2 color`);
  }
});
t('Ayanokoji is the active CIRO, same id, name, look and private office', () => {
  const m = byKey('ayanokoji');
  const old = baseline.find((x) => x.key === 'ayanokoji');
  assert.equal(m.scenery, undefined);
  assert.equal(m.botId, 'face053e-f02d-42fb-9e76-fdcebee2be8f');
  assert.equal(m.botId, old.botId);
  assert.equal(m.name, old.name);
  assert.equal(m.shortName, old.shortName);
  assert.equal(m.from, old.from);
  assert.equal(m.look.hair, old.look.hair);
  assert.equal(m.accessory, 'telescope');
  assert.equal(m.reportsTo, 'lelouch');
  assert.equal(m.title, 'CIRO');
  assert.equal(m.formal, 'Chief Intelligence & Research Officer');
  assert.equal(m.department, 'Strategic Intelligence');
  assert.equal(m.desk, 'CIRO Office');
  assert.notEqual(m.desk, old.desk);
});
t('scenery archival reporting and profile copy retained', () => {
  for (const old of baseline.filter(m => m.key !== 'marco' && !activeKeys.includes(m.key))) {
    assert.equal(byKey(old.key).scenery, true);
    for (const field of ['reportsTo','dottedTo','title']) assert.deepEqual(byKey(old.key)[field], old[field], old.key);
  }
});
t('approved reporting lines, no scenery routing manager or collaborator', () => {
  for (const [key, manager] of Object.entries(managers)) {
    const m=byKey(key); assert.ok(m, key); assert.equal(m.reportsTo, manager);
    assert.equal(ROSTER.managerOf.get(m.botId), byKey(manager).botId);
    assert.ok(directReports(byKey(manager)).includes(m));
  }
  assert.equal(byKey('clipbot').dottedTo, undefined);
  assert.deepEqual(chainOf(byKey('clipbot').botId, ROSTER), ['gojo','frieren','lelouch','marco'].map(k=>byKey(k).botId));
  assert.equal(canHandOff(byKey('clipbot').botId,byKey('gojo').botId,ROSTER), true);
});
t('Levi uses verified identity', () => {
  const m=byKey('levi'); assert.ok(m);
  assert.equal(m.botId,'2647dacd-309c-4dea-b133-d10cf614db2d');
  assert.equal(m.title,'Principal Full-Stack Engineer & QA Captain');
  assert.equal(m.accessory,'checklist');
});
t('one finite, unique desk per bot, all inside their zones', () => {
  assert.equal(SEATS.size,28); assert.equal(DESKS.length,28);
  const positions=[...SEATS.values(), MARCO_SEAT].map(s=>`${s.pos.x},${s.pos.z}`);
  assert.equal(new Set(positions).size,29);
  for (const m of TEAM) {
    const seat=m.lead?MARCO_SEAT:SEATS.get(m.botId), r=zoneById(m.desk).rect;
    assert.ok(Number.isFinite(seat.pos.x)&&Number.isFinite(seat.pos.z),m.key);
    assert.ok(seat.pos.x>=r.x0&&seat.pos.x<=r.x1&&seat.pos.z>=r.z0&&seat.pos.z<=r.z1,m.key);
  }
});
t('Killua metadata and home spot unchanged; Izuku retained as Operations scenery', () => {
  const k=byKey('killua'); assert.equal(k.department,'Product'); assert.equal(k.desk,'Killua Office');
  assert.equal(KILLUA_ID,k.botId); assert.equal(claimBreakSpot(k.botId),KILLUA_SPOT);
  const i=byKey('izuku'); assert.equal(i.department,'Operations'); assert.equal(i.scenery,true);
});
t('all archival managers and secondary references resolve without cycles', () => {
  assert.deepEqual(TEAM.filter(m=>m.lead).map(m=>m.key),['marco']);
  for (const m of TEAM) {
    const seen=new Set([m.key]); let parent=m.reportsTo?byKey(m.reportsTo):null;
    while(parent) {assert.ok(!seen.has(parent.key),m.key);seen.add(parent.key);parent=parent.reportsTo?byKey(parent.reportsTo):null;}
    if(!m.lead) assert.ok(seen.has('marco'),m.key);
    for(const key of [...m.worksWith,...(m.dottedTo?[m.dottedTo]:[])]) assert.ok(byKey(key),m.key);
  }
});
t('all IDs remain known, but operational roster contains only active bots plus human', () => {
  assert.deepEqual([...BOT_IDS].sort(),TEAM.map(m=>m.botId).sort());
  assert.deepEqual([...ROSTER.ids].sort(),TEAM.filter(m=>!m.scenery).map(m=>m.botId).sort());
  assert.equal(ROSTER.managerOf.size, TEAM.filter(m=>!m.scenery).length);
  assert.ok(ROSTER.ids.has(byKey('ayanokoji').botId));
});
t('demo uses active canonical keys with a valid blocked target and no scenery updates', () => {
  const snap=demoSnapshot(); assert.equal(snap.bots.length,12);
  assert.ok(snap.bots.some(b=>b.botId===byKey('ayanokoji').botId));
  assert.ok(snap.bots.every(b=>ROSTER.ids.has(b.botId)));
  assert.equal(snap.bots.find(b=>b.botId===byKey('clipbot').botId).updatedAt,null);
  assert.deepEqual(snap.bots.find(b=>b.botId===byKey('levi').botId).with.ids,[byKey('gojo').botId]);
});
t('demo identity independent of display name', () => {
  const m=byKey('gojo'),old=m.shortName;
  try {m.shortName='Renamed Motion';assert.deepEqual(demoSnapshot().bots.find(b=>b.botId===byKey('levi').botId).with.ids,[m.botId]);}
  finally {m.shortName=old;}
});
t('Vite count is active-only from canonical roster, not formatting', () => {
  const plugin=viteConfig({mode:'production'}).plugins.find(p=>p.name==='bot-count');
  assert.equal(plugin.transformIndexHtml('%BOT_COUNT%'), String(TEAM.filter(m => !m.lead && !m.scenery).length));
  assert.equal(plugin.transformIndexHtml('%BOT_COUNT%'),'12');
});
t('active client, automation and dispatcher roles reflect v3 ownership and approval boundaries',()=>{
 assert.equal(byKey('killua').title,'Lead Dispatcher & Operations Hub');
 assert.equal(byKey('yor').title,'Client Partner & Outreach Lead');
 assert.equal(byKey('jinwoo').title,'Automation, Lead Scraper & Template Architect');
 assert.match(byKey('jinwoo').about,/automations, lead research and reusable templates/);
 assert.match(byKey('yor').responsibilities.join(' '),/Draft prepared.*Awaiting Marco.*Approved.*Sent.*Follow-up required/);
 assert.match(byKey('senku').responsibilities.join(' '),/collected revenue/i);
 assert.match(byKey('gojo').role,/Clip Bot/);
});
t('local seed helper resolves canonical active keys rather than copied IDs',()=>{
 const src=readFileSync(new URL('./seed-local.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(src,/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
 assert.match(src,/byKey\(key\)/);assert.match(src,/isActiveBot/);
});
console.log(`\nRoster: ${count-fails}/${count} passed`);
if(fails) process.exitCode=1;
