import {PROBE_ID,COLS,ROWS,BUGS,EXAMPLE_BUG,CATEGORIES,EMPTY_EVIDENCE,isWall,createGame,matchReport} from './game.js?v=broken-game-v1';

const ENDPOINT='https://personal-guide-api.your-space.workers.dev/probes';
const TOTAL=BUGS.length;
const $=s=>document.querySelector(s);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nowIso=()=>new Date().toISOString();

// Доступ такой же, как у путеводителя: ключ во фрагменте ссылки, без него страница работает как демо.
let access=null;
try{
 const fragment=new URLSearchParams(location.hash.slice(1));
 const token=fragment.get('access');
 if(token&&/^[a-f0-9]{64}$/.test(token)){
  access={token,mode:fragment.get('mode')==='test'?'test':'participant'};
  sessionStorage.setItem('guide-access',JSON.stringify(access));
  history.replaceState(null,'',location.pathname+location.search);
 }else{
  const stored=JSON.parse(sessionStorage.getItem('guide-access'));
  if(stored&&/^[a-f0-9]{64}$/.test(stored.token))access=stored;
 }
}catch{}
const cloud=!!access;
const KEY=`compass-probe:${PROBE_ID}:${cloud?access.mode+':'+access.token.slice(0,16):'demo'}`;

const fresh=()=>({
 v:1,screen:'intro',consent:false,sessionId:null,revision:0,
 openedAt:nowIso(),firstStartAt:null,lastActiveAt:nowIso(),visits:0,activeSeconds:0,
 evidence:{...EMPTY_EVIDENCE},record:null,
 reports:[],found:[EXAMPLE_BUG],
 finishedAt:null,finishReason:null,completed:false,
 feedback:{more:null,annoying:[],annoyingText:'',next:null}
});
let state=fresh(),storageOK=true;
try{
 const saved=JSON.parse(localStorage.getItem(KEY));
 if(saved&&saved.v===1){state={...state,...saved,feedback:{...state.feedback,...saved.feedback}};}
}catch{storageOK=false;}
if(!['intro','game','feedback','done'].includes(state.screen))state.screen='intro';
if(cloud&&!state.consent)state.screen='intro';
state.visits+=1;state.lastActiveAt=nowIso();
function persist(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch{storageOK=false;}}
persist();

/* ---------- Сохранение для Дмитрия ---------- */
let syncStatus=cloud?'idle':'demo',syncTimer=null,inFlight=false,retry=0,lastSent='';
function payload(){
 return {
  schemaVersion:1,probeId:PROBE_ID,consent:true,sessionId:state.sessionId,revision:state.revision,completed:state.completed,
  openedAt:state.openedAt,firstStartAt:state.firstStartAt,lastActiveAt:state.lastActiveAt,
  visits:state.visits,activeSeconds:state.activeSeconds,
  gamesPlayed:state.evidence.gamesStarted,bestScore:state.evidence.maxScore,
  evidence:{wallEntered:state.evidence.wallEntered,pauseUsed:state.evidence.pauseUsed,restartSeen:state.evidence.restartSeen,recordMissed:state.evidence.recordMissed,goldCollected:state.evidence.goldCollected,gamesEnded:state.evidence.gamesEnded},
  reports:state.reports.slice(-40),found:state.found,
  finishedAt:state.finishedAt,finishReason:state.finishReason,feedback:state.feedback
 };
}
function setSync(s){syncStatus=s;const el=$('#sync');if(el)el.textContent=syncText();}
function syncText(){
 return {demo:'Демо: ничего никуда не отправляется.',idle:'',pending:'Сохраняю…',saving:'Сохраняю…',saved:'Сохранено.',offline:'Нет связи. Всё хранится здесь и отправится, когда связь появится.',accessError:'Ссылка не подходит для сохранения. Скажи Дмитрию.'}[syncStatus]??'';
}
function queue(delay=1500){
 if(!cloud||!state.consent)return;
 state.sessionId??=crypto.randomUUID();
 const body=JSON.stringify({...payload(),revision:0});
 if(body===lastSent)return;
 clearTimeout(syncTimer);syncTimer=setTimeout(send,delay);
 if(syncStatus!=='saving')setSync('pending');
}
async function send(){
 if(inFlight){clearTimeout(syncTimer);syncTimer=setTimeout(send,800);return;}
 const snapshot=JSON.stringify({...payload(),revision:0});
 if(snapshot===lastSent){setSync('saved');return;}
 state.revision+=1;persist();
 const body=JSON.stringify(payload());
 inFlight=true;setSync('saving');
 const controller=new AbortController(),deadline=setTimeout(()=>controller.abort(),15000);
 let status='';
 try{
  const r=await fetch(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${access.token}`},body,signal:controller.signal,keepalive:body.length<=20000,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!r.ok){status=String(r.status);throw Error('save failed');}
  const result=await r.json();if(result.saved!==true)throw Error('not acknowledged');
  lastSent=snapshot;retry=0;setSync('saved');
 }catch{
  setSync(['401','403'].includes(status)?'accessError':'offline');
  retry=Math.min(retry+1,5);clearTimeout(syncTimer);syncTimer=setTimeout(send,Math.min(60000,3000*2**retry));
 }finally{clearTimeout(deadline);inFlight=false;}
}
function flush(){if(cloud&&state.consent&&!inFlight){clearTimeout(syncTimer);send();}}
window.addEventListener('pagehide',flush);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){game?.freeze();flush();}else{game?.unfreeze();}});
window.addEventListener('online',flush);

// Время на странице: считаем только пока вкладка видна и проба не закончена.
setInterval(()=>{
 if(document.visibilityState!=='visible'||state.screen==='done'||state.screen==='intro')return;
 state.activeSeconds+=5;state.lastActiveAt=nowIso();persist();
 if(state.activeSeconds%30===0)queue(500);
},5000);

/* ---------- Игра ---------- */
let game=null,canvas=null,ctx=null,raf=0,lastPhase=null;
function syncEvidence(){if(game){state.evidence=game.evidence();state.record=game.view().record;}}
function ensureGame(){game??=createGame({evidence:state.evidence,record:state.record});}

function draw(){
 if(!canvas||!game)return;
 const v=game.tick();
 if(v.phase!==lastPhase){lastPhase=v.phase;syncEvidence();persist();queue();overlay(v);}
 hud(v);
 const dpr=window.devicePixelRatio||1,size=canvas.clientWidth;
 if(canvas.width!==Math.round(size*dpr)){canvas.width=Math.round(size*dpr);canvas.height=Math.round(size*dpr);}
 const c=ctx,cell=canvas.width/COLS;
 c.fillStyle='#0d1627';c.fillRect(0,0,canvas.width,canvas.height);
 for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){
  if(isWall(x,y)){c.fillStyle='#3a4d6b';round(c,x*cell+1,y*cell+1,cell-2,cell-2,cell*.18);c.fill();c.fillStyle='#4a6084';c.fillRect(x*cell+cell*.18,y*cell+cell*.2,cell*.64,cell*.12);}
  else{c.fillStyle='#14223a';c.fillRect(x*cell+cell*.47,y*cell+cell*.47,cell*.06,cell*.06);}
 }
 if(v.phase!=='ready'){
  for(const [x,y] of v.batteries)battery(c,x,y,cell,'#7fe0a8','#2f6b4c');
  if(v.gold){const pulse=.85+.15*Math.sin(performance.now()/160);battery(c,v.gold[0],v.gold[1],cell*pulse,'#ffd166','#8a6a12',cell);}
  for(const [x,y] of v.drones)drone(c,x,y,cell);
  robot(c,v.robot[0],v.robot[1],cell,isWall(v.robot[0],v.robot[1]));
  for(const f of v.floats){
   c.globalAlpha=Math.max(0,1-f.age/900);c.fillStyle=f.gold?'#ffd166':'#a5e8dc';
   c.font=`700 ${Math.round(cell*.42)}px system-ui,sans-serif`;c.textAlign='center';
   c.fillText(f.text,(f.x+.5)*cell,(f.y+.3)*cell-f.age/900*cell*.6);c.globalAlpha=1;
  }
 }
 raf=requestAnimationFrame(draw);
}
function round(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
function battery(c,x,y,size,fill,dark,base=size){
 const cx=(x+.5)*base,cy=(y+.5)*base,w=size*.34,h=size*.5;
 c.fillStyle=dark;round(c,cx-w/2,cy-h/2,w,h,w*.2);c.fill();
 c.fillStyle=fill;round(c,cx-w/2+2,cy-h/2+2,w-4,h-4,w*.16);c.fill();
 c.fillStyle=dark;c.fillRect(cx-w*.2,cy-h/2-size*.06,w*.4,size*.07);
}
function drone(c,x,y,cell){
 const cx=(x+.5)*cell,cy=(y+.5)*cell,r=cell*.3,t=performance.now()/60;
 c.strokeStyle='#ff8fa3';c.lineWidth=Math.max(1,cell*.05);
 for(const [dx,dy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){c.beginPath();c.moveTo(cx,cy);c.lineTo(cx+dx*r,cy+dy*r);c.stroke();
  c.beginPath();c.ellipse(cx+dx*r,cy+dy*r,cell*.13,cell*.04,t+dx,0,Math.PI*2);c.stroke();}
 c.fillStyle='#e5546d';c.beginPath();c.arc(cx,cy,cell*.15,0,Math.PI*2);c.fill();
 c.fillStyle='#fff3';c.beginPath();c.arc(cx-cell*.04,cy-cell*.04,cell*.05,0,Math.PI*2);c.fill();
}
function robot(c,x,y,cell,inWall){
 const cx=(x+.5)*cell,cy=(y+.5)*cell,s=cell*.62;
 c.globalAlpha=inWall?.8:1;
 c.fillStyle='#a5e8dc';round(c,cx-s/2,cy-s/2+cell*.04,s,s*.86,s*.22);c.fill();
 c.fillStyle='#102d34';c.fillRect(cx-s*.28,cy-s*.12,s*.16,s*.16);c.fillRect(cx+s*.12,cy-s*.12,s*.16,s*.16);
 c.strokeStyle='#a5e8dc';c.lineWidth=Math.max(1,cell*.05);c.beginPath();c.moveTo(cx,cy-s/2+cell*.04);c.lineTo(cx,cy-s*.72);c.stroke();
 c.fillStyle='#ffd166';c.beginPath();c.arc(cx,cy-s*.74,cell*.05,0,Math.PI*2);c.fill();
 c.globalAlpha=1;
}
function fmt(sec){return `${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}`;}
function hud(v){
 const s=$('#hud-score'),t=$('#hud-time'),r=$('#hud-record'),p=$('#pause');
 if(!s)return;
 const score=v.phase==='ready'?0:v.score,time=v.phase==='ready'?60:v.time;
 if(s.textContent!==String(score))s.textContent=score;
 if(t.textContent!==fmt(time))t.textContent=fmt(time);
 const rec=v.record===null?'—':String(v.record);if(r.textContent!==rec)r.textContent=rec;
 p.disabled=v.phase!=='running';
 const label=v.paused?'Продолжить':'Пауза';if(p.textContent!==label)p.textContent=label;
 const o=$('#overlay');
 if(v.phase==='running'){o.hidden=!v.paused;if(v.paused)o.innerHTML='<p class="ov-title">Пауза</p>';}
}
function overlay(v){
 const o=$('#overlay');if(!o)return;
 if(v.phase==='ready'){o.hidden=false;o.innerHTML='<p class="ov-title">Робот-сборщик</p><p>Собирай батарейки и не попадайся дронам. Управление: кнопки внизу, свайп по полю или стрелки.</p><button class="primary" id="play">Играть</button>';}
 else if(v.phase==='over'){o.hidden=false;o.innerHTML=`<p class="ov-title">Игра окончена</p><p>${v.reason==='drone'?'Тебя поймал дрон.':'Время вышло.'} Счёт: ${v.score}</p><button class="primary" id="play">Заново</button>`;}
 else{o.hidden=true;o.innerHTML='';}
 const play=$('#play');if(play)play.onclick=()=>{ensureGame();game.start();syncEvidence();persist();lastPhase=null;};
}
function moveBy(dx,dy){if(!game)return;const before=game.view().phase;game.move(dx,dy);const v=game.view();if(v.evidence.wallEntered!==state.evidence.wallEntered||v.phase!==before)syncEvidence();}

/* ---------- Экраны ---------- */
function render(){
 cancelAnimationFrame(raf);canvas=null;
 document.body.classList.toggle('playing',state.screen==='game');
 const app=$('#app');
 if(state.screen==='intro')app.innerHTML=introHtml();
 else if(state.screen==='game')app.innerHTML=gameHtml();
 else if(state.screen==='feedback')app.innerHTML=feedbackHtml();
 else app.innerHTML=doneHtml();
 bind();
 $('#sync')&&($('#sync').textContent=syncText());
 window.scrollTo(0,0);
}
function introHtml(){
 const started=state.firstStartAt!==null;
 return `<section class="hero"><p class="eyebrow">Проба · около 10 минут</p><h1>Сломанная игра</h1>
 <p class="lead">В маленькой игре спрятано ${TOTAL} ошибок. Одну мы уже нашли для разгона. Сможешь найти остальные?</p></section>
 <div class="card example"><p class="label">Пример ошибки</p><p>${esc(BUGS[0].title)}</p><p class="small">Нашёл что-то странное: нажми «Нашёл ошибку» и выбери, что случилось, или напиши своими словами.</p></div>
 <ul class="facts"><li>Остановиться можно в любой момент.</li><li>Неправильных ответов нет: пиши всё, что кажется странным.</li></ul>
 ${cloud?`<p class="small">Что ты нашёл, что написал и сколько времени играл, сохранится для Дмитрия так же, как ответы в путеводителе (Cloudflare и закрытое хранилище на GitHub). Видит это только он.</p>
 <label class="check"><input id="consent" type="checkbox" ${state.consent?'checked':''}><span>Понятно, хочу попробовать.</span></label>`:'<p class="small demo">Демо-режим: ничего никуда не отправляется.</p>'}
 <button class="primary wide" id="begin" ${cloud&&!state.consent?'disabled':''}>${started?'Продолжить':'Начать'}</button>`;
}
function counter(){return `<div class="counter" aria-live="polite"><span>Найдено</span><b id="found-count">${state.found.length}</b><span>из ${TOTAL}</span><span class="dots">${BUGS.map(b=>`<i class="${state.found.includes(b.id)?'on':''}"></i>`).join('')}</span></div>`;}
function gameHtml(){
 return `${counter()}
 <p class="example-line">Пример: ${esc(BUGS[0].title)}</p>
 <div class="hud"><span>🔋 <b id="hud-score">0</b></span><span>⏱ <b id="hud-time">1:00</b></span><span>Рекорд <b id="hud-record">—</b></span><button class="secondary small-btn" id="pause" disabled>Пауза</button></div>
 <div class="board"><canvas id="field" aria-label="Игровое поле"></canvas><div id="overlay" class="overlay"></div></div>
 <div class="controls">
  <div class="pad" aria-label="Управление">
   <button data-d="0,-1" aria-label="Вверх">▲</button>
   <button data-d="-1,0" aria-label="Влево">◀</button><button data-d="0,1" aria-label="Вниз">▼</button><button data-d="1,0" aria-label="Вправо">▶</button>
  </div>
  <div class="side"><button class="primary" id="report">Нашёл ошибку</button><button class="secondary" id="finish">Закончить</button></div>
 </div>
 <p class="small" id="sync" role="status"></p>
 <div id="toast" class="toast" role="status" hidden></div>
 <div id="sheet" class="sheet" hidden></div>`;
}
function sheetHtml(){
 return `<div class="sheet-card" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><h2 id="sheet-title">Что случилось?</h2>
 <p class="small">Игра на паузе, пока открыто это окно.</p>
 <div class="chips" role="radiogroup">${CATEGORIES.map(([id,label])=>`<button type="button" role="radio" aria-checked="false" data-cat="${id}">${esc(label)}</button>`).join('')}</div>
 <label class="field"><span>Своими словами (необязательно)</span><textarea id="report-text" maxlength="400" rows="3" placeholder="Например: когда нажимаю…"></textarea></label>
 <div class="actions"><button class="primary" id="report-save" disabled>Записать</button><button class="secondary" id="report-cancel">Отмена</button></div></div>`;
}
const MORE=[['yes','Да'],['maybe','Может быть'],['no','Нет']];
const ANNOY=[['nothing','Ничего'],['hard','Долго не находилось'],['boring','Сама игра скучная'],['controls','Неудобное управление'],['unclear','Непонятно, что считать ошибкой']];
const NEXT=[['another','Найти ошибки в другой игре'],['change_rule','Самому поменять одно правило в этой игре'],['enough','Хватит пока']];
function choice(name,list,value,multi=false){
 return `<div class="chips" data-q="${name}">${list.map(([id,label])=>{const on=multi?value.includes(id):value===id;return `<button type="button" aria-pressed="${on}" data-v="${id}">${esc(label)}</button>`;}).join('')}</div>`;
}
function feedbackHtml(){
 const f=state.feedback;
 return `<section class="hero"><p class="eyebrow">Найдено ${state.found.length} из ${TOTAL}</p><h1>${state.found.length===TOTAL?'Все ошибки найдены!':'Почти всё'}</h1>
 <p class="lead">Два коротких вопроса и выбор, что дальше. Можно ничего не отмечать.</p></section>
 <div class="q"><h2>Хочешь ещё одну такую?</h2>${choice('more',MORE,f.more)}</div>
 <div class="q"><h2>Что было скучно или раздражало?</h2><p class="small">Можно выбрать несколько.</p>${choice('annoying',ANNOY,f.annoying,true)}
 <label class="field"><span>Своими словами (необязательно)</span><textarea id="annoy-text" maxlength="400" rows="2">${esc(f.annoyingText)}</textarea></label></div>
 <div class="q"><h2>Что дальше?</h2>${choice('next',NEXT,f.next)}</div>
 <div class="actions"><button class="primary" id="done">Готово</button>${state.completed?'':'<button class="secondary" id="back">Вернуться к игре</button>'}</div>
 <p class="small" id="sync" role="status"></p>`;
}
function doneHtml(){
 const found=BUGS.filter(b=>state.found.includes(b.id)),rest=BUGS.filter(b=>!state.found.includes(b.id));
 const nextText={another:'Ты выбрал найти ошибки в другой игре. Дмитрий узнает.',change_rule:'Ты выбрал поменять правило в этой игре. Дмитрий узнает.',enough:'Понял, пока хватит.'}[state.feedback.next]??'';
 return `<section class="hero"><p class="eyebrow">Проба закончена</p><h1>Спасибо!</h1><p class="lead">Найдено ${found.length} из ${TOTAL}. ${esc(nextText)}</p></section>
 <div class="card"><p class="label">Ты нашёл</p><ul class="bugs">${found.map(b=>`<li class="on">${esc(b.title)}</li>`).join('')}</ul></div>
 ${rest.length?`<div class="card"><p class="label">Что ещё было спрятано</p><ul class="bugs">${rest.map(b=>`<li>${esc(b.title)}</li>`).join('')}</ul></div>`:''}
 <p class="small" id="sync" role="status"></p>
 <div class="actions"><button class="secondary" id="edit">Изменить ответы</button></div>`;
}

function toast(text){
 const t=$('#toast');if(!t)return;t.textContent=text;t.hidden=false;
 clearTimeout(toast.timer);toast.timer=setTimeout(()=>{t.hidden=true;},3800);
}
function openSheet(){
 ensureGame();game.freeze();
 const sheet=$('#sheet');sheet.innerHTML=sheetHtml();sheet.hidden=false;
 let category=null;
 const save=$('#report-save'),text=$('#report-text');
 const refresh=()=>{save.disabled=!category&&!text.value.trim();};
 sheet.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{category=b.dataset.cat;sheet.querySelectorAll('[data-cat]').forEach(x=>x.setAttribute('aria-checked',String(x===b)));refresh();});
 text.oninput=refresh;
 const close=()=>{sheet.hidden=true;sheet.innerHTML='';game.unfreeze();$('#report')?.focus();};
 $('#report-cancel').onclick=close;
 save.onclick=()=>{
  syncEvidence();
  const cat=category??'other',words=text.value.trim().slice(0,400);
  const result=matchReport(cat,state.evidence,state.found);
  state.reports.push({at:nowIso(),category:cat,text:words,bug:result.bug,status:result.status});
  if(result.status==='new')state.found.push(result.bug);
  state.lastActiveAt=nowIso();persist();queue(300);close();
  $('#found-count').textContent=state.found.length;
  document.querySelectorAll('.dots i').forEach((el,i)=>el.classList.toggle('on',state.found.includes(BUGS[i].id)));
  toast({new:`Есть! Это одна из спрятанных ошибок. Найдено ${state.found.length} из ${TOTAL}.`,repeat:'Эту ошибку ты уже нашёл. Ищи дальше.',example:'Похоже на ошибку из примера. Если это что-то другое, опиши, когда это случается.',noted:'Записал. Со спрятанными ошибками пока не совпало. Посмотри ещё.'}[result.status]);
  if(state.found.length===TOTAL){state.finishReason='all';setTimeout(()=>{state.screen='feedback';persist();render();},1800);}
 };
 sheet.querySelector('[data-cat]').focus();
}
function bind(){
 if(state.screen==='intro'){
  const c=$('#consent'),b=$('#begin');
  if(c)c.onchange=()=>{state.consent=c.checked;b.disabled=!state.consent;persist();};
  b.onclick=()=>{if(cloud&&!state.consent)return;state.firstStartAt??=nowIso();state.screen=state.completed?'done':state.finishReason?'feedback':'game';persist();queue(300);render();};
 }
 if(state.screen==='game'){
  ensureGame();canvas=$('#field');ctx=canvas.getContext('2d');lastPhase=null;
  const v=game.view();overlay(v);hud(v);
  document.querySelectorAll('.pad [data-d]').forEach(b=>{const [dx,dy]=b.dataset.d.split(',').map(Number);b.onpointerdown=e=>{e.preventDefault();moveBy(dx,dy);};b.onclick=e=>{if(e.detail===0)moveBy(dx,dy);};});
  let touch=null;
  canvas.addEventListener('touchstart',e=>{const t=e.touches[0];touch=[t.clientX,t.clientY];},{passive:true});
  canvas.addEventListener('touchend',e=>{if(!touch)return;const t=e.changedTouches[0],dx=t.clientX-touch[0],dy=t.clientY-touch[1];touch=null;if(Math.max(Math.abs(dx),Math.abs(dy))<24)return;if(Math.abs(dx)>Math.abs(dy))moveBy(Math.sign(dx),0);else moveBy(0,Math.sign(dy));},{passive:true});
  $('#pause').onclick=()=>{game.togglePause();syncEvidence();persist();};
  $('#report').onclick=openSheet;
  $('#finish').onclick=()=>{syncEvidence();game.freeze();state.finishReason??='stopped';state.screen='feedback';persist();queue(300);render();};
  raf=requestAnimationFrame(draw);
 }
 if(state.screen==='feedback'){
  document.querySelectorAll('.chips[data-q]').forEach(group=>{
   const q=group.dataset.q;
   group.querySelectorAll('button').forEach(b=>b.onclick=()=>{
    const id=b.dataset.v,f=state.feedback;
    if(q==='annoying'){
     let list=f.annoying.includes(id)?f.annoying.filter(x=>x!==id):[...f.annoying,id];
     if(id==='nothing'&&list.includes('nothing'))list=['nothing'];else list=list.filter(x=>x!=='nothing'||id==='nothing');
     f.annoying=list;
    }else f[q]=f[q]===id?null:id;
    group.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(q==='annoying'?f.annoying.includes(x.dataset.v):f[q]===x.dataset.v)));
    persist();queue();
   });
  });
  $('#annoy-text').oninput=e=>{state.feedback.annoyingText=e.target.value.slice(0,400);persist();queue();};
  $('#done').onclick=()=>{state.completed=true;state.finishedAt??=nowIso();state.screen='done';persist();queue(0);render();};
  const back=$('#back');if(back)back.onclick=()=>{state.finishReason=null;state.screen='game';persist();render();};
 }
 if(state.screen==='done'){$('#edit').onclick=()=>{state.screen='feedback';persist();render();};}
}
document.addEventListener('keydown',e=>{
 if(state.screen!=='game'||!$('#sheet')?.hidden)return;
 const d={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0],w:[0,-1],s:[0,1],a:[-1,0],d:[1,0]}[e.key];
 if(d){e.preventDefault();moveBy(...d);}
});
if(!storageOK)document.body.insertAdjacentHTML('afterbegin','<p class="small warn">Браузер не даёт сохранить прогресс: не закрывай страницу до конца.</p>');
render();
queue(1000);
