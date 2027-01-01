// Phase 2 automation health: pure, deduped, never sends by itself.
export type AlertChannel='dashboard'|'chat'|'email';
export interface AutomationAlert{id:string;kind:string;title:string;detail:string;severity:'warn'|'alert';channels:AlertChannel[];createdAt:number;ackedAt:number|null;nextAt:number}
export interface AutomationState{lastTickAt:number|null;nextTickAt:number|null;leaseUntil:number|null;skippedDuplicates:number;alerts:AutomationAlert[];backupAt:number|null;backupSource:string|null;quotaState:'ok'|'warn'|'exceeded';killSwitch:boolean}
export const emptyAutomation=():AutomationState=>({lastTickAt:null,nextTickAt:null,leaseUntil:null,skippedDuplicates:0,alerts:[],backupAt:null,backupSource:null,quotaState:'ok',killSwitch:false});
export interface AutomationInputs{now:number;syncAt:number|null;externalAt:number|null;runnerAt:number|null;queueDepth:number|null;backupAt:number|null;quotaExceeded:boolean}
const H=3600000;
export function evaluateAutomation(prev:AutomationState,inp:AutomationInputs):AutomationState{
 const found:{kind:string;title:string;detail:string;severity:'warn'|'alert'}[]=[];
 if(!inp.syncAt||inp.now-inp.syncAt>15*60000)found.push({kind:'sync-stale',title:'Records stale',detail:'Auto-sync overdue: records older than 15 minutes.',severity:'alert'});
 if(!inp.externalAt||inp.now-inp.externalAt>26*H)found.push({kind:'briefs-stale',title:'Briefs stale',detail:'External briefs need import.',severity:'warn'});
 if(!inp.runnerAt||inp.now-inp.runnerAt>15*60000)found.push({kind:'runner-stale',title:'Runner quiet',detail:inp.queueDepth?`${inp.queueDepth} queued. Runner heartbeat older than 15 minutes.`:'Runner heartbeat older than 15 minutes.',severity:'alert'});
 if(!inp.backupAt||inp.now-inp.backupAt>26*H)found.push({kind:'backup-stale',title:'Backup stale',detail:'Save a fresh backup.',severity:'warn'});
 if(inp.quotaExceeded)found.push({kind:'quota',title:'Quota reached',detail:'Live data pauses until reset.',severity:'alert'});
 const day=new Date(inp.now).toISOString().slice(0,10);
 const alerts=[...prev.alerts];
 for(const f of found){const id=`${f.kind}:${day}`;if(!alerts.some(a=>a.id===id))alerts.unshift({...f,id,channels:['dashboard','chat','email'],createdAt:inp.now,ackedAt:null,nextAt:inp.now+6*H});}
 return {...prev,lastTickAt:inp.now,nextTickAt:inp.now+5*60000,leaseUntil:null,alerts:alerts.slice(0,50),backupAt:inp.backupAt,quotaState:inp.quotaExceeded?'exceeded':found.some(f=>f.kind==='quota')?'warn':'ok'};
}
export const openAlerts=(s:AutomationState)=>s.alerts.filter(a=>!a.ackedAt);
