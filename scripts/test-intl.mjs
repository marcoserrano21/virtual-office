import assert from 'node:assert/strict';
import { convertWallTime, formatCurrencyMinor, groupByCurrency, isTimeZone, nextOverlap, overlapLabel, parseCurrencyToMinor } from '../src/intl.ts';
import { buildProspectsCsv, buildInvoicesCsv } from '../src/csv-export.ts';
let n=0; const t=(name,fn)=>{fn();n++;console.log('ok',name)};
t('timezone validation',()=>{assert.equal(isTimeZone('Europe/Berlin'),true);assert.equal(isTimeZone('Mars/Olympus'),false)});
t('DST conversion NY to Berlin spring',()=>{
  // 2026-03-29 Berlin springs forward; 8pm NY = 2am Berlin next day CEST
  assert.match(convertWallTime('2026-03-29',20,0,'America/New_York','Europe/Berlin'),/Mar 30.*2:00/);
  assert.match(convertWallTime('2026-01-15',20,0,'America/New_York','Europe/Berlin'),/Jan 16.*2:00/);
});
t('Tokyo and Sydney conversion',()=>{
  assert.match(convertWallTime('2026-12-18',9,0,'America/New_York','Asia/Tokyo'),/11:00/);
  assert.match(convertWallTime('2026-12-18',9,0,'America/New_York','Australia/Sydney'),/Dec 19.*1:00/);
});
t('currency decimals',()=>{
  assert.equal(parseCurrencyToMinor('1250','JPY'),1250);
  assert.equal(parseCurrencyToMinor('1250.50','JPY'),null);
  assert.equal(parseCurrencyToMinor('1250.50','EUR'),125050);
  assert.match(formatCurrencyMinor(1250,'JPY'),/1,250/);
  assert.match(formatCurrencyMinor(125050,'EUR'),/1\.250,50|1250,50/);
});
t('overlap Berlin exists, Tokyo async',()=>{
  const from=Date.UTC(2026,11,18,12);
  assert.ok(nextOverlap(from,'America/New_York','Europe/Berlin'));
  assert.equal(nextOverlap(from,'America/New_York','Asia/Tokyo'),null);
  assert.match(overlapLabel(from,'America/New_York','Asia/Tokyo'),/async/);
});
t('currency grouping never mixes',()=>{
  const g=groupByCurrency([{currency:'EUR',amountCents:100},{currency:'JPY',amountCents:200},{currency:'EUR',amountCents:50}]);
  assert.deepEqual(g.map(x=>[x.currency,x.totalMinor]),[['EUR',150],['JPY',200]]);
});
t('fictional Berlin Tokyo Sydney CSV',()=>{
  const prospects=[
    {id:'mock-berlin-salon',name:'MOCK Berlin Salon (Test)',area:'Berlin',status:'New',found:'2026-12-18',by:'Marco',note:'fictional',confidence:null,test:true,source:'fixture',hasBody:false,country:'Germany',timezone:'Europe/Berlin',currency:'EUR',language:'de',phoneCode:'+49',addressCountry:'Germany'},
    {id:'mock-tokyo-studio',name:'MOCK Tokyo Studio (Test)',area:'Tokyo',status:'New',found:'2026-12-18',by:'Marco',note:'fictional',confidence:null,test:true,source:'fixture',hasBody:false,country:'Japan',timezone:'Asia/Tokyo',currency:'JPY',language:'ja',phoneCode:'+81',addressCountry:'Japan'},
    {id:'mock-sydney-creator',name:'MOCK Sydney Creator (Test)',area:'Sydney',status:'New',found:'2026-12-18',by:'Marco',note:'fictional',confidence:null,test:true,source:'fixture',hasBody:false,country:'Australia',timezone:'Australia/Sydney',currency:'AUD',language:'en-AU',phoneCode:'+61',addressCountry:'Australia'},
  ];
  const csv=buildProspectsCsv(prospects,{now:Date.UTC(2026,11,18),includeTest:true}).csv;
  for(const s of ['Europe/Berlin','EUR','Asia/Tokyo','JPY','Australia/Sydney','AUD','+49','+81','+61'])assert.match(csv,new RegExp(s.replace('+','\\+')));
  const inv=buildInvoicesCsv([{id:1,number:'INV-2026-0001',client:'MOCK Berlin Salon (Test)',amountCents:25000,status:'draft',issuedDate:'2026-12-18',dueDate:'2026-12-25',paidDate:null,createdAt:0,currency:'EUR',country:'Germany',timezone:'Europe/Berlin',language:'de',phoneCode:'+49',addressCountry:'Germany',taxNote:'VAT note fictional',paymentNote:'Wise fictional'}],{now:Date.UTC(2026,11,18),includeTest:true}).csv;
  assert.match(inv,/EUR.*Germany.*Europe\/Berlin/);
});
console.log(`\n${n}/${n} passed`);
