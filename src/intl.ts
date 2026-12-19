// 3.4 international/remote: pure timezone, currency and overlap helpers.
// Shared by dashboard, invoicing, proposal rendering, Worker validation and tests.
// Money stays integer minor units ("cents" in older fields); JPY has 0 decimals.
export const CURRENCIES = ['USD','EUR','GBP','JPY','AUD','CAD','CHF','NZD','SGD'] as const;
export type Currency = typeof CURRENCIES[number];
export const CURRENCY_META: Record<Currency,{label:string;locale:string;decimals:number;country:string}> = {
  USD:{label:'US dollar',locale:'en-US',decimals:2,country:'United States'},
  EUR:{label:'Euro',locale:'de-DE',decimals:2,country:'Eurozone'},
  GBP:{label:'British pound',locale:'en-GB',decimals:2,country:'United Kingdom'},
  JPY:{label:'Japanese yen',locale:'ja-JP',decimals:0,country:'Japan'},
  AUD:{label:'Australian dollar',locale:'en-AU',decimals:2,country:'Australia'},
  CAD:{label:'Canadian dollar',locale:'en-CA',decimals:2,country:'Canada'},
  CHF:{label:'Swiss franc',locale:'de-CH',decimals:2,country:'Switzerland'},
  NZD:{label:'New Zealand dollar',locale:'en-NZ',decimals:2,country:'New Zealand'},
  SGD:{label:'Singapore dollar',locale:'en-SG',decimals:2,country:'Singapore'},
};
export const isCurrency=(v:unknown):v is Currency=>typeof v==='string'&&(CURRENCIES as readonly string[]).includes(v);
export const currencyOr=(v:unknown):Currency=>isCurrency(v)?v:'USD';
export const minorPerMajor=(c:Currency)=>10**CURRENCY_META[c].decimals;
export function formatCurrencyMinor(minor:number,currency:Currency='USD',locale?:string):string{
  const meta=CURRENCY_META[currency];
  return new Intl.NumberFormat(locale||meta.locale,{style:'currency',currency,minimumFractionDigits:meta.decimals,maximumFractionDigits:meta.decimals}).format(minor/minorPerMajor(currency));
}
export function parseCurrencyToMinor(raw:unknown,currency:Currency='USD'):number|null{
  if(typeof raw!=='string')return null;
  const s=raw.trim().replace(/^[^\d-]+/,'').replace(/,/g,'');
  const dec=CURRENCY_META[currency].decimals;
  const re=dec?new RegExp(`^\\d{1,9}(\\.\\d{1,${dec}})?$`):/^\d{1,12}$/;
  if(!re.test(s))return null;
  const [a,b='']=s.split('.'); return Number(a)*minorPerMajor(currency)+Number(b.padEnd(dec,'0')||0);
}
export const minorToInput=(minor:number,c:Currency='USD')=>(minor/minorPerMajor(c)).toFixed(CURRENCY_META[c].decimals);
export const COMMON_TIMEZONES=['America/New_York','America/Chicago','America/Denver','America/Los_Angeles','America/Toronto','America/Mexico_City','America/Sao_Paulo','Europe/London','Europe/Berlin','Europe/Paris','Europe/Madrid','Africa/Lagos','Asia/Dubai','Asia/Karachi','Asia/Kolkata','Asia/Singapore','Asia/Shanghai','Asia/Tokyo','Australia/Sydney','Australia/Perth','Pacific/Auckland','UTC'] as const;
export function isTimeZone(v:unknown):v is string{
  if(typeof v!=='string'||v.length>64)return false;
  try{new Intl.DateTimeFormat('en-US',{timeZone:v});return true}catch{return false}
}
export const timeZoneOr=(v:unknown,fallback='America/New_York')=>isTimeZone(v)?v:fallback;
export function allTimeZones():string[]{
  const supported=(Intl as unknown as {supportedValuesOf?:(k:string)=>string[]}).supportedValuesOf;
  try{const xs=supported?.('timeZone'); if(xs?.length)return [...new Set([...COMMON_TIMEZONES,...xs])]}catch{}
  return [...COMMON_TIMEZONES];
}
export const detectTimeZone=():string=>{try{return timeZoneOr(Intl.DateTimeFormat().resolvedOptions().timeZone)}catch{return 'America/New_York'}};
export function formatInZone(ms:number,timeZone:string,locale='en-US'):string{
  return new Intl.DateTimeFormat(locale,{timeZone:timeZoneOr(timeZone),weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(ms);
}
export function dualTime(ms:number,marcoTz:string,clientTz:string,locale='en-US'):string{
  return `Marco ${formatInZone(ms,marcoTz,locale)} · Client ${formatInZone(ms,clientTz,locale)}`;
}
function parts(ms:number,tz:string){const p=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',weekday:'short'}).formatToParts(ms);const o:Record<string,string>={};for(const x of p)o[x.type]=x.value;return o}
export const zonedHour=(ms:number,tz:string)=>Number(parts(ms,tz).hour)%24;
export const isBusinessTime=(ms:number,tz:string,start=9,end=17)=>{const p=parts(ms,tz);const h=Number(p.hour)%24;return !['Sat','Sun'].includes(p.weekday)&&h>=start&&h<end};
export interface OverlapWindow{start:number;end:number;marcoTz:string;clientTz:string}
export function nextOverlap(from:number,marcoTz:string,clientTz:string,days=7):OverlapWindow|null{
  const step=30*60*1000;let t=Math.ceil(from/step)*step;
  for(let i=0;i<days*48;i++,t+=step){
    if(isBusinessTime(t,marcoTz)&&isBusinessTime(t,clientTz)){
      let end=t+step;while(end<t+8*60*60*1000&&isBusinessTime(end,marcoTz)&&isBusinessTime(end,clientTz))end+=step;
      return {start:t,end,marcoTz,clientTz};
    }
  }return null;
}
export function overlapLabel(from:number,marcoTz:string,clientTz:string,locale='en-US'):string{
  const w=nextOverlap(from,marcoTz,clientTz);
  if(!w)return 'No 9-5 overlap in next 7 days. Use async handoff.';
  return `Next overlap ${formatInZone(w.start,marcoTz,locale)} to ${formatInZone(w.end,marcoTz,locale)} Marco · ${formatInZone(w.start,clientTz,locale)} to ${formatInZone(w.end,clientTz,locale)} client`;
}
/** Convert a Marco-local wall time on a date to client display, DST-aware via Intl search. */
export function convertWallTime(date:string,hour:number,minute:number,fromTz:string,toTz:string,locale='en-US'):string{
  const [y,m,d]=date.split('-').map(Number);let guess=Date.UTC(y,m-1,d,hour,minute);
  for(let i=0;i<3;i++){const p=parts(guess,fromTz);const seen=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour)%24,Number(p.minute));guess+=Date.UTC(y,m-1,d,hour,minute)-seen}
  return formatInZone(guess,toTz,locale);
}
export const COUNTRY_PRESETS=[
 {country:'United States',timezone:'America/New_York',currency:'USD',language:'en',phoneCode:'+1'},
 {country:'Germany',timezone:'Europe/Berlin',currency:'EUR',language:'de',phoneCode:'+49'},
 {country:'United Kingdom',timezone:'Europe/London',currency:'GBP',language:'en-GB',phoneCode:'+44'},
 {country:'Japan',timezone:'Asia/Tokyo',currency:'JPY',language:'ja',phoneCode:'+81'},
 {country:'Australia',timezone:'Australia/Sydney',currency:'AUD',language:'en-AU',phoneCode:'+61'},
 {country:'Canada',timezone:'America/Toronto',currency:'CAD',language:'en-CA',phoneCode:'+1'},
] as const;
export interface IntlFields{country:string|null;timezone:string;currency:Currency;language:string;phoneCode:string|null;addressCountry:string|null;asyncNote:string|null}
export const defaultIntl=():IntlFields=>({country:'United States',timezone:'America/New_York',currency:'USD',language:'en',phoneCode:'+1',addressCountry:'United States',asyncNote:null});
export function cleanIntl(raw:Record<string,unknown>):IntlFields{
  const text=(k:string,max:number)=>typeof raw[k]==='string'&&raw[k].trim()?String(raw[k]).replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):null;
  return {country:text('country',80)||'United States',timezone:timeZoneOr(raw.timezone),currency:currencyOr(raw.currency),language:text('language',35)||'en',phoneCode:text('phoneCode',8)||'+1',addressCountry:text('addressCountry',80)||text('country',80)||'United States',asyncNote:text('asyncNote',500)};
}
export function groupByCurrency<T extends {currency?:string|null;amountCents:number}>(rows:readonly T[]){
  const out=new Map<Currency,{currency:Currency;totalMinor:number;count:number}>();
  for(const r of rows){const c=currencyOr(r.currency);const x=out.get(c)||{currency:c,totalMinor:0,count:0};x.totalMinor+=r.amountCents;x.count++;out.set(c,x)}
  return [...out.values()].sort((a,b)=>a.currency.localeCompare(b.currency));
}
