// 구십구(한국판): 카드 효과, 탈락, 우승, 자동 대전, 서버 통합
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const g = require('../games/ninety-nine');
const { apply, legal, newDeck, HAND, DECK } = g._test;
const N = v => ({ t: 'n', v, k: 'n' + v + '-' + Math.random() }), PM = v => ({ t: 'pm', v, k: 'pm' + v + '-' + Math.random() });
const Z = () => ({ t: 'zero', v: 0, k: 'z-' + Math.random() }), J = () => ({ t: 'joker', v: null, k: 'j-' + Math.random() });

// 구성: 1~8 각 7장, 10 21장, 조커 2장
const d = newDeck();
for (let v = 1; v <= 8; v++) assert.equal(d.filter(c => c.t === 'n' && c.v === v).length, 7);
assert.equal(d.filter(c => c.t === 'n' && c.v === 10).length, 21);
assert.equal(d.filter(c => c.t === 'joker').length, 2);
assert.equal(d.length, 100, '전체 100장');
assert.equal(new Set(d.map(c => c.k)).size, d.length, '카드 키 중복 없음');

// 효과
assert.equal(apply(N(8), 90), 98); assert.equal(apply(N(10), 90), null);
assert.equal(apply(PM(9), 50, { mode: '+' }), 59); assert.equal(apply(PM(9), 50, { mode: '-' }), 41);
assert.equal(apply(PM(10), 95, { mode: '+' }), null); assert.equal(apply(PM(10), 95, { mode: '-' }), 85);
assert.equal(apply(PM(10), 5, { mode: '-' }), null, '0 아래로는 못 감');
assert.equal(apply(Z(), 99), 99);
assert.equal(apply(J(), 10, { value: 60 }), 60); assert.equal(apply(J(), 10, { value: 99 }), 99);
assert.equal(apply(J(), 10, { value: 59 }), null); assert.equal(apply(J(), 10, { value: 100 }), null);
assert.ok(legal(PM(10), 95)); assert.ok(legal(Z(), 99)); assert.ok(legal(J(), 99)); assert.ok(!legal(N(1), 99));

function room(n) { const r = { p: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })) }; g.start(r); return r; }
// 시작: 5장씩
let r = room(4); assert.ok(r.p.every(p => p.hand.length === HAND || p.out));

// 0 카드 방향 전환 + 다음 사람 낼 카드 없으면 탈락하고 그다음 사람으로
r = room(3); r.p.forEach(p => { p.out = false; }); r.phase = 'play'; r.turn = 0; r.total = 95; r.dir = 1;
r.p[0].hand = [Z(), N(1)]; r.p[2].hand = [N(5), N(6)]; r.p[1].hand = [PM(10), N(8)];
g.act(r, r.p[0], { action: 'nn-play', key: r.p[0].hand[0].k });
assert.equal(r.dir, -1); assert.equal(r.total, 95);
assert.equal(r.p[2].out, true, 'P2 탈락'); assert.equal(r.turn, 1, '역방향으로 P1 차례');
// P1이 −10 → 85, 다음은 P0
g.act(r, r.p[1], { action: 'nn-play', key: r.p[1].hand[0].k, mode: '-' });
assert.equal(r.total, 85); assert.equal(r.turn, 0);
// 2명 남은 상태에서 한 명이 막히면 우승
r.total = 99; r.p[0].hand = [Z()]; r.p[1].hand = [N(3), N(4)];
g.act(r, r.p[0], { action: 'nn-play', key: r.p[0].hand[0].k });
assert.equal(r.phase, 'finished'); assert.equal(r.winner, 'P0');
// 99 초과 카드는 거절
r = room(2); r.phase = 'play'; r.p.forEach(p => { p.out = false; }); r.turn = 0; r.total = 95; r.p[0].hand = [N(8), J()];
assert.throws(() => g.act(r, r.p[0], { action: 'nn-play', key: r.p[0].hand[0].k }));
assert.throws(() => g.act(r, r.p[0], { action: 'nn-play', key: r.p[0].hand[1].k, value: 50 }));

// 자동 대전 2000판(2~10명): 항상 우승자 1명, 합계 0~99 유지
for (let t = 0; t < 2000; t++) {
  const x = room(2 + (t % 9));
  for (let step = 0; step < 5000 && x.phase === 'play'; step++) { g.auto(x); assert.ok(x.total >= 0 && x.total <= 99); }
  assert.equal(x.phase, 'finished'); assert.ok(x.winner);
  assert.equal(x.p.filter(p => !p.out).length, 1);
}

(async () => {
  const PORT = 3150, base = `http://127.0.0.1:${PORT}/api/`;
  const post = async (op, b) => (await fetch(base + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  const server = spawn(process.execPath, ['server.js'], { cwd: __dirname + '/..', env: { ...process.env, PORT } });
  await new Promise(res => setTimeout(res, 500));
  try {
    const games = await (await fetch(base + 'games')).json();
    assert.ok(games.some(x => x.id === 'ninety-nine' && x.name === '구십구' && x.maxPlayers === 10));
    const a = await post('create', { name: 'A', game: 'ninety-nine' });
    const seats = [a, await post('join', { name: 'B', code: a.code }), await post('join', { name: 'C', code: a.code })].map(s => ({ ...s, code: a.code }));
    for (const s of seats) await post('ready', s);
    await new Promise(res => setTimeout(res, 3400));
    let s = await post('state', seats[0]);
    assert.equal(s.phase, 'play'); assert.equal(s.hand.length, HAND); assert.ok(s.deadline > s.now);
    const me = seats[s.turn]; const mine = await post('state', me);
    const card = mine.hand.find(c => c.t === 'n') || mine.hand[0];
    const after = await post('act', { ...me, action: 'nn-play', key: card.k, mode: '+', value: 99, turnId: mine.turnId });
    assert.ok(!after.error, after.error); assert.equal(after.hand.length, HAND);
    const stale = await post('act', { ...me, action: 'nn-play', key: after.hand[0].k, turnId: mine.turnId });
    assert.ok(stale.error, '지난 차례 요청 거절');
    console.log('구십구 구성·카드 효과·탈락·우승·자동 대전 2000판·서버 통합 통과 (덱', d.length, '장, 특수 카드', JSON.stringify(DECK) + ')');
  } finally { server.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
