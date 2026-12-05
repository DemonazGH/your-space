import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGame,matchReport,BUGS,CATEGORIES,EXAMPLE_BUG,GAME_SECONDS,DRONE_STEP_MS,isWall} from '../probe/game.js';
import {validateProbe,probes} from '../worker/probes.js';
import worker,{tokenHash} from '../worker/index.js';

const clock=()=>{let t=0;return {now:()=>t,go:ms=>{t+=ms;}};};
const record=()=>({schemaVersion:1,probeId:'broken-game-v1',consent:true,sessionId:'22222222-2222-4222-8222-222222222222',revision:1,completed:false,
 openedAt:'2026-12-05T20:00:00.000Z',firstStartAt:'2026-12-05T20:01:00.000Z',lastActiveAt:'2026-12-05T20:05:00.000Z',visits:1,activeSeconds:240,gamesPlayed:2,bestScore:7,
 evidence:{wallEntered:true,pauseUsed:false,restartSeen:false,recordMissed:false,goldCollected:1,gamesEnded:1},
 reports:[{at:'2026-12-05T20:03:00.000Z',category:'move',text:'прохожу сквозь стену вверх',bug:'wall',status:'new'}],
 found:['gold','wall'],finishedAt:null,finishReason:null,feedback:{more:null,annoying:[],annoyingText:'',next:null}});

test('The probe has five bugs, one of them shown as the example',()=>{
 assert.equal(BUGS.length,5);assert.equal(BUGS.filter(b=>b.example).length,1);assert.equal(BUGS[0].id,EXAMPLE_BUG);
 assert.deepEqual(probes['broken-game-v1'].bugs,BUGS.map(b=>b.id));
 assert.deepEqual(probes['broken-game-v1'].categories,CATEGORIES.map(c=>c[0]));
});

test('Bug "wall": walls block every direction except up',()=>{
 const c=clock(),g=createGame({now:c.now});g.start();
 // Робот стартует в (4,4); стена в (3,5) снизу-слева и (3,3) сверху-слева.
 g.move(-1,0);assert.deepEqual(g.view().robot,[3,4]);
 g.move(0,1);assert.deepEqual(g.view().robot,[3,4],'down into a wall is blocked');
 assert.ok(isWall(3,3));g.move(0,-1);assert.deepEqual(g.view().robot,[3,3],'up into a wall passes through');
 assert.equal(g.evidence().wallEntered,true);
});

test('Bug "gold": the gold battery shows +5 but the score stays the same',()=>{
 const c=clock(),g=createGame({now:c.now,random:()=>0});g.start();
 c.go(4000);g.tick();const gold=g.view().gold;assert.deepEqual(gold,[2,4]);
 g.move(-1,0);g.move(-1,0);
 const v=g.view();assert.equal(v.score,0);assert.ok(v.floats.some(f=>f.text==='+5'));assert.equal(v.evidence.goldCollected,1);
});

test('Bug "restart": score carries over into the next game',()=>{
 const c=clock(),g=createGame({now:c.now});g.start();
 // Батарейка (4,0) прямо над стартом.
 for(let i=0;i<4;i++)g.move(0,-1);assert.equal(g.view().score,1);
 c.go(GAME_SECONDS*1000);g.tick();assert.equal(g.view().phase,'over');
 g.start();assert.equal(g.view().score,1);assert.equal(g.evidence().restartSeen,true);
});

test('Bug "pause": time keeps running during the pause button, but not while reporting',()=>{
 const c=clock(),g=createGame({now:c.now});g.start();
 g.freeze();c.go(10000);g.unfreeze();assert.equal(g.view().time,60,'report sheet freeze is fair');
 g.togglePause();c.go(10000);assert.equal(g.view().time,60,'display is frozen during pause');
 g.togglePause();assert.equal(g.view().time,50,'paused time was lost');
});

test('Bug "record": the record ignores games ended by a drone',()=>{
 const c=clock(),g=createGame({now:c.now});g.start();
 for(let i=0;i<4;i++)g.move(0,-1);
 // Возвращаемся к ряду дронов и ждём, пока дрон врежется.
 g.move(0,1);g.move(0,1);
 for(let i=0;i<40&&g.view().phase==='running';i++){c.go(DRONE_STEP_MS);g.tick();}
 const v=g.view();assert.equal(v.phase,'over');assert.equal(v.reason,'drone');
 assert.equal(v.record,null);assert.equal(g.evidence().recordMissed,true);
});

test('Reports count only bugs the player could actually have seen',()=>{
 const none={wallEntered:false,pauseUsed:false,restartSeen:false,recordMissed:false};
 assert.equal(matchReport('move',none,['gold']).status,'noted');
 assert.equal(matchReport('score',none,['gold']).status,'example');
 assert.deepEqual(matchReport('move',{...none,wallEntered:true},['gold']),{bug:'wall',status:'new'});
 assert.equal(matchReport('move',{...none,wallEntered:true},['gold','wall']).status,'repeat');
 assert.equal(matchReport('drones',{...none,wallEntered:true},['gold']).status,'noted');
});

test('Probe records are validated strictly',()=>{
 const ok=validateProbe(record());assert.deepEqual(ok.found,['gold','wall']);
 for(const broken of [
  r=>{r.found=['wall'];},r=>{r.found=['gold','pause'];},r=>{r.reports[0].category='hack';},r=>{r.reports[0].text='x'.repeat(401);},
  r=>{r.evidence.extra=true;},r=>{r.completed=true;},r=>{r.feedback.next='later';},r=>{r.openedAt='yesterday';},r=>{r.probeId='other';}
 ]){const r=record();broken(r);assert.throws(()=>validateProbe(r));}
 const done=record();done.completed=true;done.finishedAt='2026-12-05T20:10:00.000Z';done.finishReason='stopped';done.feedback={more:'yes',annoying:['hard'],annoyingText:'',next:'another'};
 assert.equal(validateProbe(done).completed,true);
});

test('Probe saves go to a separate private path and never send block thanks',async()=>{
 const oldFetch=globalThis.fetch,token='d'.repeat(64);let written,url;
 globalThis.fetch=async(u,options={})=>{if(String(u).includes('telegram'))throw Error('no telegram');url=u;if(options.method==='PUT'){written=JSON.parse(options.body);return Response.json({});}return new Response('',{status:404});};
 try{
  const env={ALLOWED_ORIGIN:'https://example.org',GITHUB_TOKEN:'fake',DATA_REPO:'owner/data',TEST_TOKEN_HASH:await tokenHash(token),TELEGRAM_BOT_TOKEN:'x'};
  const r=await worker.fetch(new Request('https://api/probes',{method:'POST',headers:{Origin:env.ALLOWED_ORIGIN,Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(record())}),env);
  assert.equal(r.status,200);assert.match(url,/contents\/probes\/test\/22222222-2222-4222-8222-222222222222\/broken-game-v1\.json$/);
  const saved=JSON.parse(Buffer.from(written.content,'base64').toString());assert.equal(saved.mode,'test');assert.equal(saved.reports[0].text,'прохожу сквозь стену вверх');
  const bad=await worker.fetch(new Request('https://api/probes',{method:'POST',headers:{Origin:env.ALLOWED_ORIGIN,Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({...record(),found:['wall']})}),env);
  assert.equal(bad.status,400);
 }finally{globalThis.fetch=oldFetch;}
});

test('The probe page is published and served locally',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/pages.yml',import.meta.url),'utf8');
 assert.match(workflow,/cp probe\/index\.html probe\/app\.js probe\/game\.js probe\/style\.css public\/probe\//);
 const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
 assert.match(server,/'\/probe\/game\.js':'probe\/game\.js'/);
});
