// Signal Room: private Marco/Iggy/Killua, receipts, pinned, attachments, search.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { emptyRoom, postMessage, markRead, unreadCount, receiptSummary,
  togglePin, pinnedMessages, searchRoom, validateAttachment, SIGNAL_MEMBERS } from '../src/signal-room.ts';
let n=0,f=0;const t=(name,fn)=>{n++;try{fn();console.log('ok  ',name)}catch(e){f++;console.log('FAIL',name,e.message)}};
t('three members only, Marco Iggy Killua',()=>{
  assert.deepEqual(SIGNAL_MEMBERS.map(m=>m.name),['Marco','Iggy','Killua']);});
let room=emptyRoom();
room=postMessage(room,'iggy','Bumps drafted','2026-12-26 21:12',[{name:'copy.md',kind:'doc',sizeKb:18}]);
room=postMessage(room,'marco','Good','2026-12-26 21:24');
t('receipts delivered then read per member',()=>{
  assert.equal(unreadCount(room,'marco'),1);
  assert.equal(receiptSummary(room,'msg-2'),'Delivered');
  room=markRead(room,'marco'); room=markRead(room,'iggy');
  assert.equal(unreadCount(room,'marco'),0);
  assert.equal(receiptSummary(room,'msg-1'),'Read by Marco · delivered to Killua');
  room=markRead(room,'killua');
  assert.equal(receiptSummary(room,'msg-2'),'Read by Iggy and Killua');});
t('pin toggle, pinned newest first, message kept',()=>{
  room=togglePin(room,'msg-1'); room=togglePin(room,'msg-2');
  assert.deepEqual(pinnedMessages(room).map(m=>m.id),['msg-2','msg-1']);
  room=togglePin(room,'msg-2');
  assert.deepEqual(pinnedMessages(room).map(m=>m.id),['msg-1']);
  assert.equal(room.messages.length,2);});
t('search body sender attachment, every word',()=>{
  assert.equal(searchRoom(room,'bumps').length,1);
  assert.equal(searchRoom(room,'iggy copy.md').length,1);
  assert.equal(searchRoom(room,'marco').length,1);
  assert.equal(searchRoom(room,'zzz').length,0);
  assert.equal(searchRoom(room,'').length,2);});
t('attachment guard size name kind',()=>{
  assert.equal(validateAttachment('gate.PNG',512).kind,'image');
  assert.equal(validateAttachment('leads.csv',40).kind,'sheet');
  assert.throws(()=>validateAttachment('big.zip',99999),/10 MB/);
  assert.throws(()=>validateAttachment('  ',10),/name/);
  assert.throws(()=>postMessage(room,'marco','  ','2026-12-26'),/empty/);});
const main=readFileSync('src/demo-ops/main.ts','utf8'),css=readFileSync('src/demo-ops/demo-ops.css','utf8'),
  html=readFileSync('demo-ops.html','utf8');
t('surface: section, search, pin, compose, no pills',()=>{
  assert.ok(html.includes('id="signal"')); assert.ok(main.includes('data-signal-search'));
  assert.ok(main.includes('data-signal-pin')); assert.ok(main.includes('data-signal-form'));
  assert.ok(css.includes('.signal-msg')); assert.ok(!css.includes('.signal-pill'));});
console.log(`signal-room ${n-f}/${n}`); if(f)process.exit(1);
