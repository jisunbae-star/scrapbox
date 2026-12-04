const assert = require('node:assert/strict');
const game = require('../games/number-stack');
const { makeDeck, roundScore } = game._internal;

// 덱 구성: 94장, 인원과 무관
const d = makeDeck();
assert.equal(d.length, 94);
assert.equal(d.filter(c => c.t === 'n').length, 79);
for (let v = 1; v <= 12; v++) assert.equal(d.filter(c => c.t === 'n' && c.v === v).length, v);
assert.equal(d.filter(c => c.t === 'n' && c.v === 0).length, 1);
for (const t of ['freeze', 'flip3', 'chance']) assert.equal(d.filter(c => c.t === t).length, 3);
assert.equal(d.filter(c => c.t === 'add').length, 5);
assert.equal(d.filter(c => c.t === 'x2').length, 1);

// 점수: ×2는 숫자 합만 두 배, 그다음 +, 플립 7은 +15
const N = v => ({ t: 'n', v });
assert.equal(roundScore({ status: 'stayed', cards: [N(5), N(7)], mods: [{ t: 'x2' }, { t: 'add', v: 4 }] }), 28);
assert.equal(roundScore({ status: 'bust', cards: [N(5)], mods: [] }), 0);
assert.equal(roundScore({ status: 'flip7', cards: [0, 1, 2, 3, 4, 5, 6].map(N), mods: [] }), 21 + 15);

const mk = () => { const a = { name: '가' }, b = { name: '나' }, c = { name: '다' }; return { p: [a, b, c], phase: 'lobby' }; };
// 덱은 pop()으로 뽑으니 뒤에서부터 나옴
const stack = (room, cards) => { room.deck = cards.slice().reverse(); room.discard = []; };

// 1) 첫 분배 + 중복 탈락 + 멈추기
{
  const room = mk(); const [a, b, c] = room.p;
  game.start(room);
  // 1라운드 딜러=0 → 나(1), 다(2), 가(0) 순서
  room.deck = []; room.discard = [];
  // 다시 시작하는 효과: 직접 라운드 상태를 만들어 검증
  for (const p of room.p) Object.assign(p, { cards: [], mods: [], sc: null, dupe: null, status: 'active', points: 0, total: 0 });
  room.round = 0; room.dealer = -1; room.phase = 'play';
  stack(room, [N(3), N(5), N(8), N(5), N(9), N(3)]);
  game.tick; // noop
  const startRound = () => { room.stage = 'done'; room.pauseUntil = 1; game.tick(room); };
  startRound();
  assert.equal(room.dealer, 0);
  assert.deepEqual([b.cards[0].v, c.cards[0].v, a.cards[0].v], [3, 5, 8]);
  assert.equal(room.turn, 1); // 딜러 다음 사람부터
  assert.throws(() => game.act(room, a, { action: 'flip-hit' }), /내 차례/);
  game.act(room, b, { action: 'flip-hit' }); // 나: 5
  assert.equal(room.turn, 2);
  game.act(room, c, { action: 'flip-hit' }); // 다: 9
  game.act(room, a, { action: 'flip-hit' }); // 가: 3
  game.act(room, b, { action: 'flip-stay' });
  assert.equal(b.status, 'stayed');
  stack(room, [N(5)]);
  game.act(room, c, { action: 'flip-hit' }); // 다: 5 중복
  assert.equal(c.status, 'bust'); assert.equal(c.dupe.v, 5);
  game.act(room, a, { action: 'flip-stay' });
  assert.equal(room.stage, 'done');
  assert.deepEqual(room.p.map(p => p.points), [11, 8, 0]);
}

// 2) 세컨드 찬스 + 프리즈 대상 고르기 + 플립 3
{
  const room = mk(); const [a, b, c] = room.p;
  game.start(room);
  for (const p of room.p) Object.assign(p, { cards: [], mods: [], sc: null, dupe: null, status: 'active', points: 0, total: 0 });
  room.round = 0; room.dealer = -1;
  stack(room, [{ t: 'chance' }, N(4), N(6)]);
  room.stage = 'done'; room.pauseUntil = 1; game.tick(room);
  assert.ok(b.sc);
  assert.equal(room.turn, 1); assert.equal(b.cards.length, 0);
  stack(room, [N(1), N(4)]);
  game.act(room, b, { action: 'flip-hit' }); // 1
  game.act(room, c, { action: 'flip-hit' }); // 4 중복 → 탈락
  assert.equal(c.status, 'bust');
  stack(room, [{ t: 'freeze' }]);
  game.act(room, a, { action: 'flip-hit' }); // 프리즈 → 대상 고르기
  assert.ok(room.pending); assert.equal(room.pending.kind, 'freeze');
  assert.deepEqual(room.pending.options, [0, 1]);
  assert.throws(() => game.act(room, a, { action: 'flip-hit' }), /골라/);
  game.act(room, a, { action: 'flip-target', target: 1 });
  assert.equal(b.status, 'frozen');
  // 가만 남음 → 다음 차례도 가
  assert.equal(room.turn, 0);
  stack(room, [{ t: 'flip3' }, N(2), N(12), N(2)]);
  game.act(room, a, { action: 'flip-hit' }); // 플립 3, 대상 1명(자신)뿐이라 자동
  assert.equal(a.status, 'bust'); assert.equal(a.dupe.v, 2);
  assert.equal(room.stage, 'done');
  assert.equal(b.points, 1);
}

// 3) 세컨드 찬스로 중복 넘기기, 플립 7 즉시 종료
{
  const room = mk(); const [a, b, c] = room.p;
  game.start(room);
  for (const p of room.p) Object.assign(p, { cards: [], mods: [], sc: null, dupe: null, status: 'active', points: 0, total: 0 });
  room.round = 0; room.dealer = -1;
  stack(room, [N(0), N(10), N(11)]);
  room.stage = 'done'; room.pauseUntil = 1; game.tick(room);
  b.sc = { t: 'chance' };
  stack(room, [N(0)]);
  game.act(room, b, { action: 'flip-hit' });
  assert.equal(b.status, 'active'); assert.equal(b.sc, null); assert.equal(b.cards.length, 1);
  game.act(room, c, { action: 'flip-stay' }); game.act(room, a, { action: 'flip-stay' });
  stack(room, [1, 2, 3, 4, 5, 6].map(N));
  for (let k = 0; k < 6; k++) game.act(room, b, { action: 'flip-hit' });
  assert.equal(b.status, 'flip7');
  assert.equal(b.points, 21 + 15);
  assert.equal(room.stage, 'done');
}

// 4) 자동 진행으로 200점까지 — 카드 수 보존
for (let g = 0; g < 200; g++) {
  const room = { p: Array.from({ length: 2 + (g % 7) }, (_, i) => ({ name: 'P' + i })), phase: 'lobby' };
  game.start(room);
  let steps = 0;
  while (room.phase === 'play' && steps++ < 20000) {
    if (room.stage === 'done') { room.pauseUntil = 1; game.tick(room); continue; }
    const p = room.p[room.turn];
    if (room.pending) game.auto(room);
    else if (p.cards.length < 4 + (steps % 3)) game.act(room, p, { action: 'flip-hit' });
    else game.act(room, p, { action: 'flip-stay' });
    const onTable = room.p.reduce((s, q) => s + q.cards.length + q.mods.length + (q.sc ? 1 : 0) + (q.dupe ? 1 : 0), 0);
    const held = room.queue.filter(q => q.card).length + Object.values(room.deferred).flat().length + (room.pending ? 1 : 0);
    assert.equal(room.deck.length + room.discard.length + onTable + held, 94, 'card count');
  }
  assert.equal(room.phase, 'finished');
  assert.ok(Math.max(...room.p.map(p => p.total)) >= 200);
  assert.ok(room.winners.length >= 1);
}
console.log('플립 테스트 통과');
