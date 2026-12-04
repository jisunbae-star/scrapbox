// 스컬킹: 카드 구성, 트릭 승패(특수 카드·확장 카드), 무늬 따르기, 점수·보너스, 라운드 수, 자동 대전, 서버 통합
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const g = require('../games/skull-king');
const T = g._test;

const N = (s, n) => ({ t: 'num', s, n, k: s + n });
const E = (k = 'e1') => ({ t: 'esc', k }), PI = (k = 'pi1') => ({ t: 'pirate', k }), SK = { t: 'sk', k: 'sk' };
const M = (k = 'm1') => ({ t: 'mermaid', k }), KR = { t: 'kraken', k: 'kr' }, WH = { t: 'whale', k: 'wh' }, L = (k = 'l1') => ({ t: 'loot', k });
const TGP = { t: 'tigress', k: 'tg', as: 'pirate' }, TGE = { t: 'tigress', k: 'tg', as: 'esc' };
const tr = (...cards) => cards.map((card, i) => ({ i, card }));
const win = (...cards) => T.judge(tr(...cards)).winner;

// 카드 구성 74장
const d = T.newDeck();
assert.equal(d.length, 74);
assert.equal(new Set(d.map(c => c.k)).size, 74);
const cnt = t => d.filter(c => c.t === t).length;
assert.deepEqual([cnt('num'), cnt('esc'), cnt('pirate'), cnt('tigress'), cnt('sk'), cnt('mermaid'), cnt('kraken'), cnt('whale'), cnt('loot')], [56, 5, 5, 1, 1, 2, 1, 1, 2]);
// 라운드별 카드 수: 8명이면 최대 9장
assert.equal(T.cardsFor(10, 7), 10); assert.equal(T.cardsFor(10, 8), 9); assert.equal(T.cardsFor(3, 8), 3);

// 숫자: 따라 낸 무늬 중 큰 수, 다른 무늬는 못 이김, 검정은 으뜸
assert.equal(win(N('g', 5), N('g', 9), N('y', 14)), 1);
assert.equal(win(N('g', 5), N('b', 1), N('g', 14)), 1);
assert.equal(win(N('b', 3), N('b', 12)), 1);
// 탈출로 시작하면 다음 숫자가 무늬를 정함
assert.equal(T.leadSuit(tr(E(), N('y', 3))), 'y');
assert.equal(win(E(), N('y', 3), N('g', 13)), 1);
// 인물 카드로 시작하면 무늬 없음
assert.equal(T.leadSuit(tr(PI(), N('y', 3))), null);
// 모두 탈출이면 먼저 낸 사람
assert.equal(win(E('e1'), E('e2'), L(), TGE), 0);
// 특수 카드 서열
assert.equal(win(N('b', 14), M()), 1, '인어 > 숫자');
assert.equal(win(M(), PI()), 1, '해적 > 인어');
assert.equal(win(PI(), SK), 1, '스컬킹 > 해적');
assert.equal(win(SK, M()), 1, '인어 > 스컬킹');
assert.equal(win(PI(), SK, M()), 2, '셋 다 나오면 인어');
assert.equal(win(PI('pi1'), PI('pi2')), 0, '해적끼리는 먼저 낸 쪽');
assert.equal(win(M('m1'), M('m2')), 0, '인어끼리는 먼저 낸 쪽');
assert.equal(win(TGP, PI()), 0, '티그리스(해적)는 해적');
assert.equal(win(TGE, N('g', 1)), 1, '티그리스(탈출)는 탈출');
assert.equal(win(L(), N('g', 1)), 1, '전리품은 탈출처럼 짐');

// 보너스
assert.equal(T.judge(tr(SK, PI('pi1'), TGP)).bonus, 60, '스컬킹이 해적 2명 잡음');
assert.equal(T.judge(tr(PI(), M('m1'), M('m2'))).bonus, 40, '해적이 인어 2명');
assert.equal(T.judge(tr(SK, M())).bonus, 40, '인어가 스컬킹');
assert.equal(T.judge(tr(N('g', 14), N('b', 14))).bonus, 30, '14 보너스: 색 10 + 검정 20');

// 크라켄: 아무도 못 가져가고, 원래 이겼을 사람이 다음 선
let j = T.judge(tr(N('g', 3), KR, N('g', 9)));
assert.equal(j.winner, null); assert.equal(j.leader, 2); assert.equal(j.bonus, 0);
// 흰 고래: 특수 카드는 탈출, 무늬 상관없이 가장 큰 숫자
j = T.judge(tr(SK, N('g', 12), WH, N('b', 5)));
assert.equal(j.winner, 1); assert.equal(j.bonus, 0);
j = T.judge(tr(SK, WH, M())); assert.equal(j.winner, null); assert.equal(j.leader, 1, '숫자가 없으면 흰 고래 낸 사람이 선');
// 둘 다 나오면 나중에 낸 것만 효과
assert.equal(T.judge(tr(KR, N('g', 2), WH, N('y', 9))).winner, 3, '흰 고래가 나중');
assert.equal(T.judge(tr(WH, N('g', 2), KR, N('y', 9))).winner, null, '크라켄이 나중');

// 무늬 따르기: 있으면 그 무늬나 특수 카드만
const r0 = { trick: tr(N('g', 5)) };
const hand = [N('g', 2), N('y', 9), SK, N('b', 13)];
assert.deepEqual(T.legalCards(r0, { hand }).map(c => c.k), ['g2', 'sk']);
assert.equal(T.legalCards(r0, { hand: [N('y', 9), N('b', 1)] }).length, 2, '없으면 아무거나');

// 점수
assert.equal(T.scoreOf({ bid: 0, won: 0 }, 7), 70);
assert.equal(T.scoreOf({ bid: 0, won: 2 }, 7), -70);
assert.equal(T.scoreOf({ bid: 3, won: 3 }, 7), 60);
assert.equal(T.scoreOf({ bid: 3, won: 1 }, 7), -20);

// 라운드 진행 헬퍼
function room(n, rounds = 10) { const r = { p: Array.from({ length: n }, (_, i) => ({ name: 'P' + i })), phase: 'lobby' }; if (rounds) g.act(r, r.p[0], { action: 'sk-rounds', n: rounds }); g.start(r); return r; }
const bid = (r, i, b) => g.act(r, r.p[i], { action: 'sk-bid', bid: b });
const play = (r, i, card, as) => g.act(r, r.p[i], { action: 'sk-play', key: card.k, as });

// 직접 짠 라운드: 보너스는 예측 성공했을 때만, 전리품 동맹
let r = room(3);
r.cards = 2; r.round = 2; r.leader = 0;
r.p[0].hand = [SK, N('g', 3)]; r.p[1].hand = [PI(), N('g', 5)]; r.p[2].hand = [L(), N('g', 14)];
bid(r, 0, 1); bid(r, 1, 0);
assert.equal(r.stage, 'bid', '모두 예측하기 전엔 공개 안 함');
assert.equal(g.view(r, r.p[1]).players[0].bid, null, '남의 예측은 안 보임');
bid(r, 2, 1);
assert.equal(r.stage, 'trick'); assert.equal(r.turn, 0);
assert.throws(() => play(r, 1, PI()), /차례/);
play(r, 0, SK); play(r, 1, PI()); play(r, 2, L());
assert.equal(r.p[0].won, 1); assert.equal(r.p[0].bonus, 30); assert.equal(r.turn, 0);
play(r, 0, N('g', 3)); play(r, 1, N('g', 5)); play(r, 2, N('g', 14));
assert.equal(r.stage, 'done');
// P0: 1/1 → 20 + 30 + 전리품 20 = 70, P1: 0/0 → 20, P2: 1/1 → 20 + 14보너스 10 + 전리품 20 = 50
assert.deepEqual(r.p.map(p => p.delta), [70, 20, 50]);

// 티그리스는 고르지 않으면 못 냄, 무늬 위반 막음
r = room(2); r.cards = 2; r.leader = 0;
r.p[0].hand = [{ t: 'tigress', k: 'tg' }, N('y', 2)]; r.p[1].hand = [N('y', 9), N('g', 1)];
bid(r, 0, 1); bid(r, 1, 1);
assert.throws(() => play(r, 0, { k: 'tg' }), /티그리스/);
play(r, 0, N('y', 2));
assert.throws(() => play(r, 1, N('g', 1)), /노랑/);
play(r, 1, N('y', 9));
assert.equal(r.turn, 1);

// 라운드 수 고르기: 대기실에서만, 레디 풀림
r = { p: [{ name: 'A', ready: true }, { name: 'B', ready: true }], phase: 'lobby' };
g.act(r, r.p[1], { action: 'sk-rounds', n: 5 });
assert.equal(r.skRounds, 5); assert.ok(r.p.every(p => !p.ready));
assert.throws(() => g.act(r, r.p[0], { action: 'sk-rounds', n: 4 }));
g.start(r); assert.equal(r.rounds, 5);
assert.throws(() => g.act(r, r.p[0], { action: 'sk-rounds', n: 3 }), /대기실/);

// ===== 해적 능력 =====
const PR = k => ({ t: 'pirate', k: { rosie: 'pi1', bendt: 'pi2', rascal: 'pi3', juanita: 'pi4', harry: 'pi5' }[k], pn: k });
assert.deepEqual(T.newDeck().filter(c => c.t === 'pirate').map(c => c.pn).sort(), ['bendt', 'harry', 'juanita', 'rascal', 'rosie']);
function setup(n, hands, bids) {
  const r = room(n); r.cards = hands[0].length; r.leader = 0;
  hands.forEach((h, i) => { r.p[i].hand = h; });
  bids.forEach((b, i) => bid(r, i, b));
  return r;
}
// 로지: 다음 트릭 선 지정
r = setup(3, [[PR('rosie'), N('g', 1)], [N('g', 5), N('g', 6)], [N('g', 7), N('g', 8)]], [1, 0, 1]);
play(r, 0, PR('rosie')); play(r, 1, N('g', 5)); play(r, 2, N('g', 7));
assert.equal(r.stage, 'ability'); assert.equal(r.turn, 0); assert.equal(g.view(r, r.p[0]).ability.kind, 'rosie');
assert.throws(() => play(r, 0, N('g', 1)), /차례|아닙니다/);
g.act(r, r.p[0], { action: 'sk-ability', target: 2 });
assert.equal(r.stage, 'trick'); assert.equal(r.turn, 2, '로지가 고른 사람이 선');
// 벤트: 남은 카드 2장 받고 2장 골라 버림
r = setup(2, [[PR('bendt'), N('g', 1)], [N('g', 5), N('g', 6)]], [1, 1]);
const deckBefore = r.deck.length;
play(r, 0, PR('bendt')); play(r, 1, N('g', 5));
assert.equal(r.stage, 'ability'); assert.equal(r.p[0].hand.length, 3); assert.equal(r.deck.length, deckBefore - 2);
const v = g.view(r, r.p[0]); assert.equal(v.drawn.length, 2); assert.equal(g.view(r, r.p[1]).drawn.length, 0, '남은 볼 수 없음');
assert.throws(() => g.act(r, r.p[0], { action: 'sk-ability', keys: ['g1'] }), /2장/);
g.act(r, r.p[0], { action: 'sk-ability', keys: [v.drawn[0], 'g1'] });
assert.equal(r.p[0].hand.length, 1); assert.equal(r.stage, 'trick');
// 래스컬: 걸고, 성공하면 +, 실패하면 − (마지막 트릭에서도 씀)
r = setup(2, [[PR('rascal')], [N('g', 5)]], [1, 0]);
play(r, 0, PR('rascal')); play(r, 1, N('g', 5));
assert.equal(r.stage, 'ability'); g.act(r, r.p[0], { action: 'sk-ability', bet: 20 });
assert.equal(r.stage, 'done'); assert.equal(r.p[0].delta, 40, '20 + 래스컬 20');
r = setup(2, [[PR('rascal')], [N('g', 5)]], [0, 0]);
play(r, 0, PR('rascal')); play(r, 1, N('g', 5)); g.act(r, r.p[0], { action: 'sk-ability', bet: 10 });
assert.equal(r.p[0].delta, -10 - 10, '0 예측 실패(−10) + 래스컬 −10');
// 후아니타: 본인만 남은 카드를 봄
r = setup(2, [[PR('juanita'), N('g', 1)], [N('g', 5), N('g', 6)]], [1, 1]);
play(r, 0, PR('juanita')); play(r, 1, N('g', 5));
assert.equal(g.view(r, r.p[0]).peek.length, r.deck.length); assert.equal(g.view(r, r.p[1]).peek, null);
g.act(r, r.p[0], { action: 'sk-ability' }); assert.equal(r.stage, 'trick');
// 마지막 트릭의 로지는 넘어감
r = setup(2, [[PR('rosie')], [N('g', 5)]], [1, 0]);
play(r, 0, PR('rosie')); play(r, 1, N('g', 5)); assert.equal(r.stage, 'done');
// 해리: 라운드 끝에 예측 ±1
r = setup(2, [[PR('harry'), N('g', 1)], [N('g', 5), N('g', 6)]], [2, 0]);
play(r, 0, PR('harry')); play(r, 1, N('g', 5));
assert.equal(r.stage, 'trick', '해리는 바로 쓰지 않음');
play(r, 0, N('g', 1)); play(r, 1, N('g', 6));
assert.equal(r.stage, 'harry'); assert.equal(r.turn, 0);
assert.throws(() => g.act(r, r.p[0], { action: 'sk-harry', d: 2 }));
g.act(r, r.p[0], { action: 'sk-harry', d: -1 });
assert.equal(r.stage, 'done'); assert.equal(r.p[0].bid, 1); assert.equal(r.p[0].delta, 20, '예측 2→1로 바꿔 성공');
// 티그리스·흰 고래 아래 해적은 능력 없음
r = setup(2, [[TGP], [N('g', 5)]], [1, 0]); r.p[0].hand = [{ t: 'tigress', k: 'tg' }];
g.act(r, r.p[0], { action: 'sk-play', key: 'tg', as: 'pirate' }); play(r, 1, N('g', 5)); assert.equal(r.stage, 'done');
r = setup(3, [[PR('rosie'), N('g', 1)], [WH, N('g', 2)], [N('g', 9), N('g', 3)]], [0, 0, 1]);
play(r, 0, PR('rosie')); play(r, 1, WH); play(r, 2, N('g', 9)); assert.equal(r.stage, 'trick'); assert.equal(r.turn, 2);
// 시간 초과 자동: 벤트는 받은 카드를 그대로 버림
r = setup(2, [[PR('bendt'), N('g', 1)], [N('g', 5), N('g', 6)]], [1, 1]);
play(r, 0, PR('bendt')); play(r, 1, N('g', 5)); const before = r.p[0].hand.filter(c => !r.p[0].drawn.includes(c.k)).map(c => c.k);
g.auto(r); assert.deepEqual(r.p[0].hand.map(c => c.k), before);

// 자동 대전: 인원·라운드 수 바꿔 가며 끝까지 (시간 초과 처리 포함)
let games = 0; const abilityStages = {};
for (const n of [2, 3, 4, 5, 6, 7, 8]) for (const R of T.ROUND_CHOICES) for (let rep = 0; rep < 12; rep++) {
  r = room(n, R);
  for (let guard = 0; guard < 5000 && r.phase === 'play'; guard++) {
    if (r.stage === 'bid') {
      // 일부는 직접, 나머지는 시간 초과
      r.p.forEach((p, i) => { if (i % 2 === 0) bid(r, i, Math.floor(Math.random() * (r.cards + 1))); });
      if (r.stage === 'bid') { r.stageDeadline = 1; g.tick(r); }
      assert.equal(r.stage, 'trick');
      // 손패 수 확인
      assert.ok(r.p.every(p => p.hand.length === r.cards));
    } else if (['trick', 'ability', 'harry'].includes(r.stage)) {
      if (r.stage !== 'trick') abilityStages[r.stage === 'harry' ? 'harry' : r.ability.kind] = (abilityStages[r.stage === 'harry' ? 'harry' : r.ability.kind] || 0) + 1;
      g.auto(r);
      if (r.stage === 'trick' && !r.trick.length) assert.ok(r.p.every(p => p.hand.length === r.p[0].hand.length), '트릭 시작 때 손패 수가 같음');
    } else if (r.stage === 'done') { r.pauseUntil = 1; g.tick(r); }
  }
  assert.equal(r.phase, 'finished', `${n}명 ${R}라운드 끝남`);
  assert.equal(r.round, R);
  // 트릭 수 합 + 사라진 트릭 수 = 카드 수 (마지막 라운드)
  const won = r.p.reduce((s, p) => s + p.won, 0);
  assert.ok(won <= r.cards && won >= r.cards - 2);
  assert.ok(r.winners.length >= 1);
  games++;
}

// 서버 통합: 방 만들기 → 라운드 수 3 → 레디 → 끝까지
(async () => {
  const PORT = 3181, base = `http://127.0.0.1:${PORT}/api/`;
  const post = async (op, b) => (await fetch(base + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
  const server = spawn(process.execPath, ['server.js'], { cwd: __dirname + '/..', env: { ...process.env, PORT, SITE_INVITE_KEY: '' } });
  await new Promise(res => setTimeout(res, 500));
  try {
    const list = await (await fetch(base + 'games')).json();
    assert.ok(list.some(x => x.id === 'skull-king' && x.name === '스컬킹' && x.maxPlayers === 8));
    const a = await post('create', { name: 'A', game: 'skull-king' });
    const seats = [a, await post('join', { name: 'B', code: a.code }), await post('join', { name: 'C', code: a.code })].map(s => ({ ...s, code: a.code }));
    let s = await post('act', { ...seats[1], action: 'sk-rounds', n: 3 });
    assert.ok(!s.error, s.error); assert.equal(s.skRounds, 3);
    for (const x of seats) await post('ready', x);
    await new Promise(res => setTimeout(res, 3400));
    s = await post('state', seats[0]);
    assert.equal(s.phase, 'play'); assert.equal(s.stage, 'bid'); assert.equal(s.rounds, 3); assert.equal(s.hand.length, 1);
    for (let k = 0; k < 600; k++) {
      s = await post('state', seats[0]);
      if (s.phase !== 'play') break;
      if (s.stage === 'bid') {
        for (const me of seats) { const st = await post('state', me); if (!st.myDone) { const x = await post('act', { ...me, action: 'sk-bid', bid: 0 }); assert.ok(!x.error, x.error); } }
      } else if (s.stage === 'ability' || s.stage === 'harry') {
        const me = seats[s.turn]; const st = await post('state', me);
        const body = s.stage === 'harry' ? { action: 'sk-harry', d: 0 } : st.ability.kind === 'rosie' ? { action: 'sk-ability', target: s.turn } : st.ability.kind === 'bendt' ? { action: 'sk-ability', keys: st.drawn } : st.ability.kind === 'rascal' ? { action: 'sk-ability', bet: 10 } : { action: 'sk-ability' };
        const x = await post('act', { ...me, ...body, turnId: st.turnId }); assert.ok(!x.error, x.error);
      } else if (s.stage === 'trick') {
        const me = seats[s.turn]; const st = await post('state', me);
        const c = st.hand.find(h => h.k === st.legalKeys[0]);
        const x = await post('act', { ...me, action: 'sk-play', key: c.k, as: c.t === 'tigress' ? 'esc' : undefined, turnId: st.turnId });
        assert.ok(!x.error, x.error);
      } else await new Promise(res => setTimeout(res, 300));
    }
    assert.equal(s.phase, 'finished', '서버로 3라운드 끝까지');
    assert.ok(s.winners.length);
    console.log(`스컬킹 카드 구성·특수/확장 카드 판정·무늬 따르기·점수·보너스·해적 능력 5가지·라운드 수·자동 대전 ${games}판·서버 통합 통과`, abilityStages);
  } finally { server.kill(); }
})().catch(e => { console.error(e); process.exit(1); });
