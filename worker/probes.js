// Validation for behaviour probes (short tasks instead of questionnaires).
// Records go to probes/<mode>/<session>/<probeId>.json in the private data repository.
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
export const probes={
 'broken-game-v1':{
  bugs:['gold','wall','restart','pause','record'],
  categories:['move','score','time','record','drones','buttons','other'],
  statuses:['new','repeat','example','noted'],
  evidence:{wallEntered:'boolean',pauseUsed:'boolean',restartSeen:'boolean',recordMissed:'boolean',goldCollected:'number',gamesEnded:'number'},
  more:['yes','maybe','no'],
  annoying:['nothing','hard','boring','controls','unclear'],
  next:['another','change_rule','enough'],
  finishReasons:['all','stopped']
 }
};
const count=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
const time=x=>typeof x==='string'&&ISO.test(x)&&!Number.isNaN(Date.parse(x));
const timeOrNull=x=>x===null||time(x);
const oneOf=(x,list)=>x===null||list.includes(x);
const text=(x,max)=>typeof x==='string'&&x.length<=max;

export function validateProbe(x){
 const p=probes[x?.probeId];
 if(!p||x.schemaVersion!==1||x.consent!==true)throw Error('Invalid envelope');
 if(!/^[a-f0-9-]{36}$/.test(x.sessionId)||!Number.isSafeInteger(x.revision)||x.revision<1||typeof x.completed!=='boolean')throw Error('Invalid session');
 if(!time(x.openedAt)||!timeOrNull(x.firstStartAt)||!time(x.lastActiveAt)||!timeOrNull(x.finishedAt))throw Error('Invalid time');
 if(!count(x.visits,10000)||!count(x.activeSeconds,1e7)||!count(x.gamesPlayed,1e5)||!count(x.bestScore,1e6))throw Error('Invalid counter');
 const e=x.evidence;
 if(!e||typeof e!=='object'||Array.isArray(e)||Object.keys(e).length!==Object.keys(p.evidence).length)throw Error('Invalid evidence');
 const evidence={};
 for(const [k,type] of Object.entries(p.evidence)){if(type==='boolean'?typeof e[k]!=='boolean':!count(e[k],1e6))throw Error('Invalid evidence');evidence[k]=e[k];}
 if(!Array.isArray(x.reports)||x.reports.length>40)throw Error('Invalid reports');
 const reports=x.reports.map(r=>{
  if(!r||!time(r.at)||!p.categories.includes(r.category)||!text(r.text,400)||!oneOf(r.bug,p.bugs)||!p.statuses.includes(r.status))throw Error('Invalid report');
  if((r.status==='new'||r.status==='repeat')!==(r.bug!==null))throw Error('Invalid report');
  return {at:r.at,category:r.category,text:r.text,bug:r.bug,status:r.status};
 });
 if(!Array.isArray(x.found)||new Set(x.found).size!==x.found.length||x.found[0]!==p.bugs[0]||x.found.some(b=>!p.bugs.includes(b)))throw Error('Invalid found');
 for(const b of x.found.slice(1))if(!reports.some(r=>r.bug===b))throw Error('Unreported find');
 if(!oneOf(x.finishReason,p.finishReasons))throw Error('Invalid finish');
 if(x.completed&&(!x.finishedAt||!x.finishReason))throw Error('Incomplete finish');
 const f=x.feedback;
 if(!f||!oneOf(f.more,p.more)||!oneOf(f.next,p.next)||!text(f.annoyingText,400)||!Array.isArray(f.annoying)||new Set(f.annoying).size!==f.annoying.length||f.annoying.some(a=>!p.annoying.includes(a)))throw Error('Invalid feedback');
 return {schemaVersion:1,probeId:x.probeId,sessionId:x.sessionId,revision:x.revision,completed:x.completed,consent:true,
  openedAt:x.openedAt,firstStartAt:x.firstStartAt,lastActiveAt:x.lastActiveAt,visits:x.visits,activeSeconds:x.activeSeconds,
  gamesPlayed:x.gamesPlayed,bestScore:x.bestScore,evidence,reports,found:[...x.found],
  finishedAt:x.finishedAt,finishReason:x.finishReason,
  feedback:{more:f.more,annoying:[...f.annoying],annoyingText:f.annoyingText,next:f.next}};
}
