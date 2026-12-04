// 실제 서버를 띄우고 3명이 레디 → 카운트다운 → 1라운드 끝까지 자동 플레이
const {spawn}=require('child_process');const {_test:N}=require('../games/lexio');
const PORT=3123,base='http://127.0.0.1:'+PORT+'/api/';
const post=async(op,b)=>{const r=await fetch(base+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});return r.json()};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function choose(s){const h=s.cards,max={3:9,4:13,5:15}[s.players.length];if(!s.last)return [h[0].k];const n=s.last.cards.length;let found=null;
 (function walk(i,b){if(found)return;if(b.length===n){if(N.hand(b,max)&&N.beats(b,s.last.cards,max))found=b.map(x=>x.k);return}for(let j=i;j<=h.length-(n-b.length);j++)walk(j+1,[...b,h[j]])})(0,[]);return found}
(async()=>{
 const srv=spawn('node',['server.js'],{env:{...process.env,PORT}});await sleep(400);
 let ok=true;const fail=m=>{ok=false;console.log('FAIL',m)};
 try{
  const g=await (await fetch(base+'games')).json();console.log('games:',g.map(x=>x.name).join());
  const a=await post('create',{name:'가',game:'lexio'});const code=a.code;
  const b=await post('join',{name:'나',code}),c=await post('join',{name:'다',code});
  const P=[a,b,c].map(x=>({...x,code,since:0}));
  let s=await post('chat',{...P[0],text:'안녕하세요 이건 오십자가 넘는지 확인하는 아주 아주 긴 메시지 입니다 하나 둘 셋 넷 다섯 여섯'});
  const mine=s.chat.find(m=>!m.sys);console.log('chat len:',mine.text.length,'| sys msgs:',s.chat.filter(m=>m.sys).map(m=>m.text).join(' / '));
  if(mine.text.length>50)fail('chat length');
  const rl=await post('chat',{...P[0],text:'연속'});if(!rl.error)fail('rate limit');
  await post('ready',P[0]);await post('ready',P[1]);s=await post('ready',P[2]);
  if(!s.countdownUntil)fail('countdown not set');
  s=await post('ready',P[2]);if(s.countdownUntil)fail('cancel should clear countdown');
  s=await post('ready',P[2]);console.log('countdown(ms):',s.countdownUntil-s.now);
  await sleep(3400);s=await post('state',P[0]);console.log('phase after countdown:',s.phase,'round',s.round,'ready flags:',s.players.map(p=>p.ready).join());
  if(s.phase!=='play')fail('did not start');
  await sleep(3100);
  let moves=0,sunSeen=false;
  while(moves<400){
   s=await post('state',P[0]);if(s.phase!=='play')break;
   const t=s.turn,st=await post('state',P[t]);const keys=choose(st);
   const r=keys?await post('act',{...P[t],action:'play',keys,turnId:st.turnId}):await post('act',{...P[t],action:'pass',turnId:st.turnId});
   if(r.error){fail('act error '+r.error);break}
   if(keys&&keys.length===1&&keys[0]==='3-2'&&r.phase==='play'){sunSeen=true;if(r.last!==null||r.turn!==t)fail('sun2 did not clear');else console.log('해 2 싱글 → 판 정리, 같은 사람 선:',r.players[t].name)}
   moves++;
  }
  s=await post('state',P[0]);
  const sum=s.players.reduce((x,p)=>x+p.delta,0);
  console.log('round end:',s.phase,'winner',s.winner,'moves',moves,'deltas',s.players.map(p=>p.delta).join(','),'sum',sum);
  if(sum!==0)fail('score not zero-sum');
  console.log('chat sys:',s.chat.filter(m=>m.sys).map(m=>m.text).slice(-3).join(' / '));
  // 다음 라운드 레디
  for(const p of P)await post('ready',p);await sleep(3400);s=await post('state',P[0]);console.log('next round phase:',s.phase,'round',s.round);
  if(s.round!==2)fail('next round');
  const lv=await post('leave',P[2]);s=await post('state',P[0]);console.log('after leave:',s.phase,s.players.length,'명');
 }catch(e){fail(e.stack)}finally{srv.kill()}
 console.log(ok?'ALL OK':'FAILED');process.exit(ok?0:1);
})();
