const assert = require('node:assert/strict');
const g = require('../games/six-nimmt');
const { bulls } = g._internal;

// 소머리 수
assert.equal(bulls(55), 7); assert.equal(bulls(11), 5); assert.equal(bulls(22), 5);
assert.equal(bulls(10), 3); assert.equal(bulls(100), 3); assert.equal(bulls(5), 2); assert.equal(bulls(15), 2);
assert.equal(bulls(1), 1); assert.equal(bulls(104), 1);
let total = 0; for (let n = 1; n <= 104; n++) total += bulls(n);
assert.equal(total, 171, '소머리 합계 171');

const C = n => ({ n, b: bulls(n) });
const mk = n => { const room = { p: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), phase: 'lobby' }; g.start(room); return room; };
const flush = room => { for (let k = 0; k < 50 && ['reveal', 'place'].includes(room.stage); k++) { room.pauseUntil = 0; g.tick(room); } };

// 1) 가장 가까운 줄 뒤에 놓기, 6번째면 가져가기
{
  const r = mk(2);
  r.rows = [[C(10)], [C(20), C(21), C(23), C(24), C(25)], [C(50)], [C(90)]];
  r.p[0].hand = [C(26), C(60)]; r.p[1].hand = [C(12), C(70)];
  g.act(r, r.p[0], { action: 'six-pick', n: 26 });
  assert.equal(r.stage, 'choose');
  g.act(r, r.p[1], { action: 'six-pick', n: 12 });
  assert.equal(r.stage, 'reveal');
  flush(r);
  assert.deepEqual(r.rows[0].map(c => c.n), [10, 12]);
  assert.deepEqual(r.rows[1].map(c => c.n), [26], '6번째 → 줄 가져감');
  assert.equal(r.p[0].roundBulls, 3 + 1 + 1 + 1 + 2);
  assert.equal(r.take.i, 0);
  assert.equal(r.stage, 'choose', '다음 차례로');
}
// 2) 모든 줄보다 작으면 줄 고르기
{
  const r = mk(2);
  r.rows = [[C(30)], [C(40), C(55)], [C(50)], [C(90)]];
  r.p[0].hand = [C(5), C(60)]; r.p[1].hand = [C(95), C(70)];
  g.act(r, r.p[0], { action: 'six-pick', n: 5 });
  g.act(r, r.p[1], { action: 'six-pick', n: 95 });
  flush(r);
  assert.equal(r.stage, 'pick'); assert.equal(r.turn, 0);
  assert.throws(() => g.act(r, r.p[1], { action: 'six-row', row: 0 }));
  g.act(r, r.p[0], { action: 'six-row', row: 1 });
  assert.equal(r.p[0].roundBulls, 3 + 7);
  assert.deepEqual(r.rows[1].map(c => c.n), [5]);
  flush(r);
  assert.deepEqual(r.rows[3].map(c => c.n), [90, 95]);
}
// 3) 자동 진행 — 줄 고르기 시간 초과는 소머리 가장 적은 줄
{
  const r = mk(2);
  r.rows = [[C(30), C(55)], [C(41)], [C(50), C(10)], [C(90)]];
  r.stage = 'pick'; r.turn = 0; r.pickCard = C(3); r.queue = [];
  g.auto(r);
  assert.equal(r.p[0].roundBulls, 1, '소머리 1인 줄');
}
// 4) 자동 대전: 인원 2~10, 끝까지
for (let t = 0; t < 300; t++) {
  const n = 2 + (t % 9);
  const r = mk(n);
  let steps = 0;
  while (r.phase === 'play' && steps++ < 20000) {
    if (r.stage === 'choose') {
      for (const p of r.p) if (!p.pick) g.act(r, p, { action: 'six-pick', n: p.hand[Math.floor(Math.random() * p.hand.length)].n });
    } else if (r.stage === 'pick') {
      g.auto(r);
    } else { r.pauseUntil = 1; g.tick(r); }
    // 카드 수 보존: 바닥 + 손 + 가져간 카드 + 대기열 = 4 + 10n (라운드마다)
    const cnt = r.rows.reduce((a, row) => a + row.length, 0) + r.p.reduce((a, p) => a + p.hand.length + p.taken.length, 0) + r.queue.length + (r.stage === 'pick' ? 1 : 0);
    if (r.stage !== 'done' && r.phase === 'play') assert.equal(cnt, 4 + 10 * n, 'card count');
    for (const row of r.rows) assert.ok(row.length <= 5);
  }
  assert.equal(r.phase, 'finished');
  assert.ok(Math.max(...r.p.map(p => p.total)) >= 66);
  const best = Math.min(...r.p.map(p => p.total));
  assert.deepEqual(r.winners, r.p.filter(p => p.total === best).map(p => p.name));
}
console.log('젝스님트 테스트 통과');
// 택틱 규칙: 카드는 1~(인원×10+4)
for (const n of [2, 4, 7, 10]) {
  const r = mk(n);
  const all = [...r.rows.flat(), ...r.p.flatMap(p => p.hand)].map(c => c.n).sort((a, b) => a - b);
  assert.deepEqual(all, Array.from({ length: n * 10 + 4 }, (_, i) => i + 1), 'deck 1..10n+4');
}
console.log('택틱 덱 테스트 통과');
