import { readFileSync } from 'node:fs';
const files=['src/dashboard/dashboard.css','src/invoicing/invoicing.css','src/style.css','src/styles/header.css','src/demo-ops/demo-ops.css'];
let bad=[];
for(const f of files){const s=readFileSync(f,'utf8');
 for(const [i,line] of s.split('\n').entries()){
  if(/(border|outline|box-shadow)[^;]*(--accent|--terra|--c-accent|--c-dk-accent|#d85a38|#ec8466)/i.test(line)) bad.push(`${f}:${i+1} ${line.trim()}`);
  if(/--focus:\s*var\(--c-(dk-)?accent\)/.test(line)) bad.push(`${f}:${i+1} accent focus token`);
 }}
const copy=readFileSync('src/dashboard/copy.ts','utf8');
if(!copy.includes("board: 'Pipeline'")||!copy.includes("list: 'Grid'")) bad.push('Work views must read Pipeline and Grid');
if(bad.length){console.error(bad.join('\n'));process.exit(1)}
console.log('no highlighted/accent borders: pass');
