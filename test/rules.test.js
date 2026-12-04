// 기존 코드와 새 모듈의 족보 판정·비교 결과가 같은지 무작위 조합으로 확인
const fs=require('fs'),crypto=require('crypto');
// 비교용 원본 코드(old-server.js)가 test 폴더에 있을 때만 비교 테스트를 실행합니다.
if(!fs.existsSync(__dirname+'/old-server.js')){const {_test:N}=require('../games/lexio');let any=false;for(let s=0;s<4;s++)for(let n=1;n<=15;n++)if(N.beats([{s,n}],[{s:3,n:2}],15))any=true;console.log('해 2 싱글을 이기는 패:',any?'있음(오류)':'없음');process.exit(any?1:0)}
const oldSrc=fs.readFileSync(__dirname+'/old-server.js','utf8').split('\n')[1];
const old=new Function(oldSrc+';return {hand,beats}')();
const {_test:N}=require('../games/lexio');
let checked=0,bad=0;
for(const max of [9,13,15]){
  const deck=[];for(let s=0;s<4;s++)for(let n=1;n<=max;n++)deck.push({s,n,k:s+'-'+n});
  const pick=k=>{const d=[...deck];for(let i=d.length-1;i>0;i--){const j=crypto.randomInt(i+1);[d[i],d[j]]=[d[j],d[i]]}return d.slice(0,k)};
  for(let t=0;t<40000;t++){
    const k=[1,2,3,5][t%4];const a=pick(k),b=pick(k);
    const h1=JSON.stringify(old.hand(a,max)),h2=JSON.stringify(N.hand(a,max));
    if(h1!==h2){bad++;if(bad<5)console.log('hand diff',a,h1,h2)}
    if(old.hand(a,max)&&old.hand(b,max)){checked++;if(old.beats(a,b,max)!==N.beats(a,b,max)){bad++;console.log('beats diff')}}
  }
}
// 해 2 싱글
console.log('sun2 unbeatable:',N.unbeatable([{s:3,n:2}]),N.unbeatable([{s:2,n:2}]),N.unbeatable([{s:3,n:2},{s:2,n:2}]));
// 해 2 싱글을 이기는 싱글이 정말 없는지
let any=false;for(let s=0;s<4;s++)for(let n=1;n<=15;n++)if(N.beats([{s,n}],[{s:3,n:2}],15))any=true;
console.log('anything beats sun2 single?',any);
console.log('beats compared:',checked,'mismatches:',bad);
process.exit(bad?1:0);
