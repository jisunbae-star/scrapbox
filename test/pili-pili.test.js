// 필리필리: 예측 제한, 트릭 승패, 미션별 효과, 필리 계산, 자동 대전, 서버 통합
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const g = require('../games/pili-pili');
const T = g._test;
const C = n => ({ n, k: 'c' + n }), JK = { j: true, k: 'joker' };

function room(n, missionId, cards = 5, extra = {}) {
  const r = { p: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })) };
  g.start(r);
  const base = T.MISSIONS.find(m => m.id === missionId);
  r.mission = { ...base, cards, dir: 1, ...extra, desc: '' };
  r.dealer = 0; r.turn = 0; r.stage = 'bid'; r.bids = r.p.map(() => null); r.won = r.p.map(() => 0); r.trick = []; r.trickNo = 0; r.cursedHits = []; r.swap = null;
  if (['peek', 'blindplay'].includes(missionId)) { r.stage = 'peek'; r.turn = null; r.peekUntil = Date.now() + 9999; }
  return r;
}
const set = (r, hands) => hands.forEach((h, i) => { r.p[i].hand = h; });
const bid = (r, i, b) => g.act(r, r.p[i], { action: 'pp-bid', bid: b });
const play = (r, i, card, value) => g.act(r, r.p[i], { action: 'pp-play', key: card.k, value });

// 미션별 받을 카드 수가 정해져 있고, 8명이어도 덱이 모자라지 않음
for (const m of T.MISSIONS) assert.ok(m.cards * 8 + (m.id === 'draw' ? 8 : 0) <= 56, m.name);
assert.equal(T.MISSIONS.length, 23);
// 구성: 1~55 + 조커
const d = T.newDeck(); assert.equal(d.length, 56); assert.equal(d.filter(c => c.j).length, 1);

// 마지막 사람은 합계가 카드 수와 같아지면 안 됨 (5장, 앞 사람들 합 4 → 1 금지)
let r = room(3, 'reward', 5);
set(r, [[C(1), C(2), C(3), C(4), C(5)], [C(6), C(7), C(8), C(9), C(10)], [C(11), C(12), C(13), C(14), C(15)]]);
bid(r, 0, 2); bid(r, 1, 2);
assert.deepEqual(T.legalBids(r, 2), [0, 2, 3, 4, 5]);
assert.throws(() => bid(r, 2, 1));
// 예측 금지 / 따라 하기 금지
r = room(3, 'forbid', 5, { forbid: 0 }); assert.ok(!T.legalBids(r, 0).includes(0));
r = room(3, 'nocopy', 5); set(r, [[C(1)], [C(2)], [C(3)]]); bid(r, 0, 2); assert.ok(!T.legalBids(r, 1).includes(2));

// 트릭: 가장 높은 수 승리, 이긴 사람이 다음 선, 조커는 0~56 지정, 동점이면 먼저 낸 카드
r = room(3, 'open', 2);
set(r, [[C(10), C(50)], [C(30), JK], [C(20), C(5)]]);
bid(r, 0, 1); bid(r, 1, 0); bid(r, 2, 0); // 합 1 ≠ 2
assert.equal(r.stage, 'trick'); assert.equal(r.turn, 0);
play(r, 0, C(10)); play(r, 1, C(30)); play(r, 2, C(20));
assert.equal(r.won[1], 1); assert.equal(r.turn, 1, '이긴 사람이 다음 선');
play(r, 1, JK, 50); play(r, 2, C(5)); play(r, 0, C(50));
assert.equal(r.won[1], 2, '조커 50이 먼저 나와서 50 동점 시 조커 승리');
// 라운드 끝: 필리 = |예측 - 실제|, P0: 1-0=1, P1: |0-2|=2, P2: 0 → 성공
assert.equal(r.stage, 'done');
assert.deepEqual(r.p.map(p => p.pilis), [1, 2, 0]);

// 숫자 반전
r = room(2, 'reverse', 1); set(r, [[C(1)], [C(55)]]);
bid(r, 0, 0); bid(r, 1, 0); // 합 0 ≠ 1
play(r, 0, C(1)); play(r, 1, C(55)); assert.equal(r.won[0], 1, '반전이면 1이 승리');

// 가장 높거나 낮은 카드만
r = room(2, 'hilo', 3); set(r, [[C(5), C(20), C(40)], [C(1), C(2), C(3)]]);
assert.deepEqual(T.legalCards(r, r.p[0]).map(c => c.n), [5, 40]);

// 성공 보상: 성공하면 예측 수만큼 필리 차감 (0 아래로는 안 감)
r = room(2, 'reward', 2); r.p[0].pilis = 3; set(r, [[C(50), C(51)], [C(1), C(2)]]);
bid(r, 0, 2); bid(r, 1, 1); play(r, 0, C(50)); play(r, 1, C(1)); play(r, 0, C(51)); play(r, 1, C(2));
assert.equal(r.p[0].pilis, 1, '3 - 2'); assert.equal(r.p[1].pilis, 1);

// 첫·마지막 트릭 벌점
r = room(2, 'firstlast', 2); set(r, [[C(50), C(51)], [C(1), C(2)]]);
bid(r, 0, 2); bid(r, 1, 1); play(r, 0, C(50)); play(r, 1, C(1)); play(r, 0, C(51)); play(r, 1, C(2));
assert.equal(r.p[0].pilis, 2, '예측 성공했지만 첫·마지막 트릭 +2');

// 카드 넘기기 (시계 방향 2장)
r = room(3, 'pass', 3, { x: 2 }); set(r, [[C(1), C(2), C(3)], [C(4), C(5), C(6)], [C(7), C(8), C(9)]]);
bid(r, 0, 1); bid(r, 1, 1); bid(r, 2, 0);
assert.equal(r.stage, 'pass');
g.act(r, r.p[0], { action: 'pp-pass', keys: ['c1', 'c2'] });
g.act(r, r.p[1], { action: 'pp-pass', keys: ['c4', 'c5'] });
g.act(r, r.p[2], { action: 'pp-pass', keys: ['c7', 'c8'] });
assert.deepEqual(r.p[1].hand.map(c => c.n), [1, 2, 6], 'P0 → P1');
assert.deepEqual(r.p[0].hand.map(c => c.n), [3, 7, 8], 'P2 → P0');
assert.equal(r.stage, 'trick');

// 손패 통째로 넘기기
r = room(3, 'passall', 1); set(r, [[C(1)], [C(2)], [C(3)]]);
bid(r, 0, 0); bid(r, 1, 0); bid(r, 2, 0);
assert.deepEqual(r.p.map(p => p.hand[0].n), [3, 1, 2]);

// 카드 1장 더
r = room(2, 'draw', 3); r.deck = T.newDeck(); set(r, [[C(1), C(2), C(3)], [C(4), C(5), C(6)]]);
bid(r, 0, 1); bid(r, 1, 1); assert.ok(r.p.every(p => p.hand.length === 4));

// 지목하기: 지목한 사람의 필리도 받음
r = room(2, 'victim', 1); set(r, [[C(50)], [C(1)]]);
bid(r, 0, 0); bid(r, 1, 0);
assert.equal(r.stage, 'victim');
g.act(r, r.p[0], { action: 'pp-victim', target: 1 }); g.act(r, r.p[1], { action: 'pp-victim', target: 0 });
play(r, 0, C(50)); play(r, 1, C(1));
assert.deepEqual(r.p.map(p => p.pilis), [1, 1], 'P0 실패 1 + P1 0 / P1 성공 0 + P0 1');

// 동시에 내기
r = room(3, 'simul', 1); set(r, [[C(10)], [C(40)], [C(20)]]);
bid(r, 0, 0); bid(r, 1, 0); bid(r, 2, 0);
assert.equal(r.stage, 'simul');
play(r, 1, C(40)); play(r, 0, C(10)); assert.equal(r.stage, 'simul');
play(r, 2, C(20)); assert.equal(r.won[1], 1);

// 보기 전에 예측 / 이마 카드: 화면에 보이는 정보
r = room(3, 'blindbid', 3); assert.ok(g.view(r, r.p[0]).hand.every(c => c.hidden));
r = room(3, 'forehead', 3); let v = g.view(r, r.p[0]);
assert.ok(v.hand.every(c => c.hidden)); assert.ok(v.players[1].hand && v.players[1].hand.length === r.p[1].hand.length); assert.equal(v.players[0].hand, null);
bid(r, 0, 1); bid(r, 1, 1); bid(r, 2, 0); v = g.view(r, r.p[0]);
assert.ok(!v.hand[0].hidden, '예측 후 내 카드가 보임'); assert.equal(v.players[1].hand, null);

// 3초 보고 예측: 처음엔 보이고, 예측 중엔 안 보이고, 예측 끝나면 보임
r = room(3, 'peek', 4);
assert.equal(r.stage, 'peek'); assert.ok(g.view(r, r.p[0]).hand.every(c => !c.hidden));
r.peekUntil = 1; g.tick(r); assert.equal(r.stage, 'bid'); assert.ok(g.view(r, r.p[0]).hand.every(c => c.hidden));
// 안 보고 내기: 위치로만 내고, 내 카드는 끝까지 안 보임
r = room(3, 'blindplay', 3); set(r, [[C(5), C(30)], [C(10), C(20)], [C(1), C(2)]]);
r.peekUntil = 1; g.tick(r);
bid(r, 0, 1); bid(r, 1, 1); bid(r, 2, 0);
v = g.view(r, r.p[r.turn]); assert.ok(v.hand.every(c => c.hidden && /^b\d$/.test(c.k)));
{ const t = r.turn; g.act(r, r.p[t], { action: 'pp-play', key: 'b1' }); assert.equal(r.trick[0].card.n, [30, 20, 2][t]); }
// 숫자 벌점: 벌점 숫자가 든 트릭을 가져가면 +1
r = room(2, 'cursed', 1); r.mission = { ...r.mission, nums: [3, 4, 5, 6, 7, 8] }; set(r, [[C(5)], [C(40)]]);
bid(r, r.turn, 0); bid(r, r.turn, 0);
play(r, r.turn, r.turn === 0 ? C(5) : C(40)); play(r, r.turn, r.turn === 0 ? C(5) : C(40));
assert.equal(r.stage, 'done'); assert.equal(r.p[1].delta, 1 + 1, '벌점 숫자 트릭 +1');
// 트릭마다 교환: 이긴 사람이 대상과 카드를 고르고, 대상도 줄 카드를 고름
r = room(2, 'swap', 2); set(r, [[C(50), C(1)], [C(10), C(20)]]);
bid(r, r.turn, 1); bid(r, r.turn, 0);
play(r, r.turn, r.turn === 0 ? C(50) : C(10)); play(r, r.turn, r.turn === 0 ? C(50) : C(10));
assert.equal(r.stage, 'swap'); assert.equal(r.turn, 0);
g.act(r, r.p[0], { action: 'pp-swap', target: 1, key: 'c1' }); assert.equal(r.turn, 1);
g.act(r, r.p[1], { action: 'pp-swap', key: 'c20' });
assert.equal(r.stage, 'trick'); assert.equal(r.p[0].hand[0].n, 20); assert.equal(r.p[1].hand[0].n, 1);

// 자동 대전 1500판 (2~8명, 모든 미션 무작위): 항상 끝나고, 우승자는 필리 최소
for (let t = 0; t < 1500; t++) {
  const x = { p: Array.from({ length: 2 + (t % 7) }, (_, i) => ({ name: 'P' + i })) };
  g.start(x);
  for (let s = 0; s < 20000 && x.phase === 'play'; s++) {
    if (x.stage === 'done') { x.pauseUntil = 1; g.tick(x); continue; }
    if (x.stage === 'peek') { x.peekUntil = 1; g.tick(x); continue; }
    if (['pass', 'victim', 'simul'].includes(x.stage)) { for (const p of x.p) T.autoSimultaneous(x, p); continue; }
    const before = x.bids.filter(b => b !== null).length;
    if (x.stage === 'bid') { g.auto(x); continue; }
    g.auto(x);
    assert.ok(x.p.every(p => p.hand.length <= 8));
  }
  assert.equal(x.phase, 'finished', 'game ends');
  assert.ok(x.p.some(p => p.pilis >= T.END_PILIS)); assert.equal(T.END_PILIS, 6);
  const low = Math.min(...x.p.map(p => p.pilis));
  assert.ok(x.winners.length && x.winners.every(w => x.p.find(p => p.name === w).pilis === low));
}

(async () => {
  const PORT = 3170, base = `http://127.0.0.1:${PORT}/api/`;
  const post = async (op, b) => (await fetch(base + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  const server = spawn(process.execPath, ['server.js'], { cwd: __dirname + '/..', env: { ...process.env, PORT } });
  await new Promise(res => setTimeout(res, 500));
  try {
    const games = await (await fetch(base + 'games')).json();
    assert.ok(games.some(x => x.id === 'pili-pili' && x.name === '필리필리' && x.maxPlayers === 8));
    const a = await post('create', { name: 'A', game: 'pili-pili' });
    const seats = [a, await post('join', { name: 'B', code: a.code }), await post('join', { name: 'C', code: a.code })].map(s => ({ ...s, code: a.code }));
    for (const s of seats) await post('ready', s);
    await new Promise(res => setTimeout(res, 3400));
    let s = await post('state', seats[0]);
    assert.equal(s.phase, 'play'); assert.ok(['bid', 'peek'].includes(s.stage), s.stage); assert.ok(s.mission && s.mission.desc);
    // 한 라운드를 API로 끝까지 진행
    for (let k = 0; k < 400; k++) {
      s = await post('state', seats[0]);
      if (s.stage === 'done' || s.phase !== 'play') break;
      if (s.stage === 'peek') { await new Promise(res => setTimeout(res, 300)); continue; } // 3초 보기 미션은 끝날 때까지 기다림
      if (s.stage === 'bid' || s.stage === 'trick') {
        const me = seats[s.turn]; const st = await post('state', me);
        const r = st.stage === 'bid' ? await post('act', { ...me, action: 'pp-bid', bid: st.legalBids[0], turnId: st.turnId })
          : await post('act', { ...me, action: 'pp-play', key: st.legalKeys[0], value: 10, turnId: st.turnId });
        assert.ok(!r.error, r.error);
      } else {
        for (const me of seats) {
          const st = await post('state', me); if (st.myDone) continue;
          let r;
          if (st.stage === 'pass') r = await post('act', { ...me, action: 'pp-pass', keys: st.hand.slice(0, st.mission.x).map(c => c.k) });
          if (st.stage === 'victim') r = await post('act', { ...me, action: 'pp-victim', target: (seats.indexOf(me) + 1) % 3 });
          if (st.stage === 'simul') r = await post('act', { ...me, action: 'pp-play', key: st.legalKeys[0], value: 10, turnId: st.turnId });
          if (r) assert.ok(!r.error, r.error);
        }
      }
    }
    s = await post('state', seats[0]);
    assert.ok(s.stage === 'done' || s.phase === 'finished', 'round finished via API: ' + s.stage);
    assert.ok(s.roundPilis);
    console.log('필리필리 예측 제한·트릭·조커·미션 23가지·필리 계산·자동 대전 1500판·서버 통합 통과');
  } finally { server.kill(); }
})().catch(e => { console.error(e); process.exit(1); });

// 미션 순환: 23라운드 동안 겹치지 않고, 첫 라운드엔 '성공 보상' 없음
{
  const pp = require('../games/pili-pili');
  for (let g = 0; g < 200; g++) {
    const room = { p: [{ name: 'a' }, { name: 'b' }, { name: 'c' }], phase: 'lobby' };
    pp.start(room);
    if (room.mission.id === 'reward') throw Error('첫 라운드에 성공 보상');
    const key = m => m.name; const seen = [key(room.mission)];
    for (let r = 2; r <= 23; r++) { room.stage = 'done'; room.pauseUntil = 1; pp.tick(room); seen.push(key(room.mission)); }
    if (new Set(seen).size !== 23) throw Error('미션 중복: ' + seen.join(','));
    room.stage = 'done'; room.pauseUntil = 1; pp.tick(room);
    if (!room.mission) throw Error('18라운드 미션 없음');
  }
  console.log('미션 순환 확인');
}
