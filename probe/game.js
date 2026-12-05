// «Сломанная игра»: маленькая игра с пятью намеренно спрятанными ошибками.
// Логика отделена от страницы, чтобы её можно было проверить тестами.

export const PROBE_ID='broken-game-v1';
export const COLS=9,ROWS=9,GAME_SECONDS=60,DRONE_STEP_MS=450;
export const MAP=[
 '.........',
 '.##...##.',
 '.#.....#.',
 '...#.#...',
 '.........',
 '...#.#...',
 '.#.....#.',
 '.##...##.',
 '.........'
];
export const BATTERY_SPOTS=[[0,0],[8,0],[0,8],[8,8],[4,0],[4,8]];
export const GOLD_SPOTS=[[2,4],[6,4],[4,2],[4,6],[0,4],[8,4]];
const DRONE_PATHS=[
 {axis:'x',fixed:2,from:2,to:6},
 {axis:'x',fixed:6,from:2,to:6}
];

// Пять спрятанных ошибок. Первая показана как пример и засчитана сразу.
export const BUGS=[
 {id:'gold',example:true,title:'Золотая батарейка показывает «+5», а счёт не растёт.'},
 {id:'wall',title:'Если идти вверх, робот проходит сквозь стены.'},
 {id:'restart',title:'После «Заново» счёт не обнуляется, а продолжается со старого.'},
 {id:'pause',title:'Во время паузы время продолжает идти, после паузы его становится меньше.'},
 {id:'record',title:'Рекорд не обновляется, если игру закончил дрон, даже когда счёт выше.'}
];
export const EXAMPLE_BUG='gold';

// Категории в окне «Нашёл ошибку». Они не подсказывают, где именно ошибки.
export const CATEGORIES=[
 ['move','Движение и стены'],
 ['score','Очки и счёт'],
 ['time','Время и пауза'],
 ['record','Рекорд'],
 ['drones','Дроны'],
 ['buttons','Кнопки и экран'],
 ['other','Другое']
];
const CATEGORY_BUG={move:'wall',score:'restart',time:'pause',record:'record'};

export function isWall(x,y){return MAP[y]?.[x]==='#';}
export function inside(x,y){return x>=0&&y>=0&&x<COLS&&y<ROWS;}

export const EMPTY_EVIDENCE={wallEntered:false,pauseUsed:false,gamesStarted:0,gamesEnded:0,goldCollected:0,maxScore:0,restartSeen:false,recordMissed:false};

export function createGame({now=()=>Date.now(),random=Math.random,evidence:saved=null,record:savedRecord=null}={}){
 const evidence={...EMPTY_EVIDENCE};
 // Факты прошлых открытий страницы сохраняются, чтобы находки засчитывались и после перезагрузки.
 if(saved&&typeof saved==='object')for(const k of Object.keys(EMPTY_EVIDENCE))if(typeof saved[k]===typeof EMPTY_EVIDENCE[k])evidence[k]=saved[k];
 let g=null,record=Number.isSafeInteger(savedRecord)?savedRecord:null;

 function dronesStart(){return DRONE_PATHS.map((p,i)=>({path:p,pos:i?p.to:p.from,dir:i?-1:1}));}
 function dronePos(d){return d.path.axis==='x'?[d.pos,d.path.fixed]:[d.path.fixed,d.pos];}

 function start(){
  const keepScore=g?g.score:0,carried=g!==null;
  evidence.gamesStarted++;
  if(carried&&keepScore>0)evidence.restartSeen=true;
  g={
   phase:'running',
   robot:[4,4],
   // Ошибка «restart»: после первой игры счёт переносится в новую.
   score:carried?keepScore:0,
   batteries:BATTERY_SPOTS.map(p=>p.slice()),
   gold:null,nextGoldAt:4000,goldUntil:0,
   drones:dronesStart(),
   startedAt:now(),frozenTotal:0,frozenAt:null,
   paused:false,pausedDisplay:null,
   lastDroneAt:0,reason:null,floats:[]
  };
  return view();
 }

 function elapsed(t=now()){
  const freeze=g.frozenAt!==null?t-g.frozenAt:0;
  return Math.max(0,t-g.startedAt-g.frozenTotal-freeze);
 }
 function remaining(t=now()){return Math.max(0,GAME_SECONDS-Math.floor(elapsed(t)/1000));}

 function collide(){
  return g.drones.some(d=>{const [x,y]=dronePos(d);return x===g.robot[0]&&y===g.robot[1];});
 }
 function over(reason){
  g.phase='over';g.reason=reason;evidence.gamesEnded++;
  evidence.maxScore=Math.max(evidence.maxScore,g.score);
  // Ошибка «record»: рекорд обновляется, только если закончилось время.
  if(reason==='time')record=Math.max(record??0,g.score);
  else if(g.score>(record??0))evidence.recordMissed=true;
 }

 function collect(){
  const [x,y]=g.robot,t=elapsed();
  const i=g.batteries.findIndex(b=>b[0]===x&&b[1]===y);
  if(i>=0){
   g.batteries.splice(i,1);g.score+=1;g.floats.push({x,y,text:'+1',at:t});
   if(!g.batteries.length)g.batteries=BATTERY_SPOTS.map(p=>p.slice()).filter(p=>p[0]!==x||p[1]!==y);
  }
  if(g.gold&&g.gold[0]===x&&g.gold[1]===y){
   // Ошибка-пример «gold»: показываем «+5», но счёт не меняется.
   g.gold=null;evidence.goldCollected++;g.floats.push({x,y,text:'+5',at:t,gold:true});
  }
 }

 function move(dx,dy){
  if(!g||g.phase!=='running'||g.paused||g.frozenAt!==null)return view();
  const x=g.robot[0]+dx,y=g.robot[1]+dy;
  if(!inside(x,y))return view();
  // Ошибка «wall»: при движении вверх стены не проверяются.
  if(isWall(x,y)&&dy!==-1)return view();
  g.robot=[x,y];
  if(isWall(x,y))evidence.wallEntered=true;
  collect();
  if(collide())over('drone');
  return view();
 }

 function tick(){
  if(!g||g.phase!=='running'||g.paused||g.frozenAt!==null)return view();
  const t=elapsed();
  if(t>=GAME_SECONDS*1000){over('time');return view();}
  while(t-g.lastDroneAt>=DRONE_STEP_MS){
   g.lastDroneAt+=DRONE_STEP_MS;
   for(const d of g.drones){
    if(d.pos+d.dir>d.path.to||d.pos+d.dir<d.path.from)d.dir*=-1;
    d.pos+=d.dir;
   }
   if(collide()){over('drone');return view();}
  }
  if(!g.gold&&t>=g.nextGoldAt){
   const free=GOLD_SPOTS.filter(([x,y])=>x!==g.robot[0]||y!==g.robot[1]);
   g.gold=free[Math.floor(random()*free.length)]?.slice()??null;
   g.goldUntil=t+6000;g.nextGoldAt=t+12000;
  }else if(g.gold&&t>=g.goldUntil){g.gold=null;}
  g.floats=g.floats.filter(f=>t-f.at<900);
  return view();
 }

 // Кнопка «Пауза». Ошибка «pause»: время паузы не вычитается.
 function togglePause(){
  if(!g||g.phase!=='running')return view();
  if(!g.paused){g.paused=true;g.pausedDisplay=remaining();evidence.pauseUsed=true;}
  else{g.paused=false;g.pausedDisplay=null;}
  return view();
 }

 // Честная заморозка: когда открыто окно «Нашёл ошибку» или страница скрыта.
 function freeze(){if(g&&g.phase==='running'&&g.frozenAt===null&&!g.paused)g.frozenAt=now();}
 function unfreeze(){if(g&&g.frozenAt!==null){g.frozenTotal+=now()-g.frozenAt;g.frozenAt=null;}}

 function view(){
  if(!g)return {phase:'ready',record,evidence:{...evidence}};
  const t=elapsed();
  return {
   phase:g.phase,reason:g.reason,robot:g.robot,score:g.score,record,
   time:g.paused?g.pausedDisplay:remaining(),paused:g.paused,frozen:g.frozenAt!==null,
   batteries:g.batteries,gold:g.gold,drones:g.drones.map(dronePos),
   floats:g.floats.map(f=>({...f,age:t-f.at})),evidence:{...evidence}
  };
 }

 return {start,move,tick,togglePause,freeze,unfreeze,view,evidence:()=>({...evidence})};
}

// Сверяет сообщение об ошибке с тем, что спрятано. Засчитывает ошибку,
// только если игрок действительно мог её увидеть.
export function matchReport(category,evidence,found){
 const bug=CATEGORY_BUG[category]??null;
 if(!bug)return {bug:null,status:'noted'};
 const seen={
  wall:evidence.wallEntered,
  restart:evidence.restartSeen,
  pause:evidence.pauseUsed,
  record:evidence.recordMissed
 }[bug];
 if(!seen)return {bug:null,status:category==='score'?'example':'noted'};
 if(found.includes(bug))return {bug,status:'repeat'};
 return {bug,status:'new'};
}
