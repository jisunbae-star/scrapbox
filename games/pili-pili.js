// 필리필리 (Pili Pili) — 아스모디코리아 / ATM Gaming 공식 규칙 기준
// 숫자 카드 1~55 + 조커(0~56 중 원하는 값). 라운드마다 미션 카드가 받을 카드 수와 특별 규칙을 정함.
// 각자 가져갈 트릭 수를 예측(마지막 사람은 예측 합계가 카드 수와 같아지면 안 됨) → 가장 높은 숫자가 트릭 승리.
// 예측과 실제 차이만큼 필리(벌점). 누군가 필리 7개가 되면 끝, 필리가 가장 적은 사람이 승리.
//
// 미션 효과는 공식 규칙서(영문판) 기준. 미션별 받을 카드 수(cards)는 공개된 웹 구현(github.com/balaborde/pili-pili)의 값을 따름.
// 새로 넣은 4가지(3초 보고 예측, 안 보고 내기, 숫자 벌점, 트릭마다 교환)의 카드 수와 숫자 벌점의 숫자 묶음은 공식 확인이 안 된 추정값.
// 숫자 벌점: 카드마다 숫자 5개(3~7, 31~35, 41~45)는 사용자 기억 기준. 공식 카드 숫자는 공개 자료에서 확인 못 함.
const { randomInt } = require('node:crypto');

const END_PILIS = 6; // 한국판 규칙서 기준 (원판 일부 언어판은 7개)
const PAUSE_MS = 5000;
const JOKER_MAX = 56;

// 미션 목록 (공식 미션 중 구현 가능한 것)
const MISSIONS = [
  { id: 'pass', name: '카드 넘기기 (시계 방향)', expert: false, cards: 6, x: 2, dir: 1 },
  { id: 'pass', name: '카드 넘기기 (반시계 방향)', expert: false, cards: 6, x: 2, dir: -1 },
  { id: 'passall', name: '손패 통째로 넘기기', expert: false, cards: 3, dir: 1 },
  { id: 'simul', name: '동시에 내기', expert: false, cards: 6 },
  { id: 'forbid', name: '예측 금지 (1)', expert: false, cards: 5, forbid: 1 },
  { id: 'forbid', name: '예측 금지 (0)', expert: false, cards: 4, forbid: 0 },
  { id: 'draw', name: '카드 1장 더', expert: false, cards: 2 },
  { id: 'forehead', name: '이마 카드', expert: false, cards: 1 },
  { id: 'open', name: '카드 공개', expert: false, cards: 4 },
  { id: 'blindbid', name: '보기 전에 예측', expert: false, cards: 3 },
  { id: 'reward', name: '성공 보상', expert: false, cards: 6 },
  { id: 'reverse', name: '숫자 반전', expert: false, cards: 6 },
  { id: 'forehead', name: '이마 카드 (전문가)', expert: true, cards: 3 },
  { id: 'firstlast', name: '첫·마지막 트릭 벌점', expert: true, cards: 6 },
  { id: 'nocopy', name: '따라 하기 금지', expert: true, cards: 6 },
  { id: 'hilo', name: '가장 높거나 낮은 카드만', expert: true, cards: 5 },
  { id: 'victim', name: '지목하기', expert: true, cards: 5 },
  { id: 'peek', name: '3초 보고 예측', expert: true, cards: 4 },
  { id: 'blindplay', name: '안 보고 내기', expert: true, cards: 3 },
  { id: 'cursed', name: '숫자 벌점 (3~7)', expert: true, cards: 5, nums: [3, 4, 5, 6, 7] },
  { id: 'cursed', name: '숫자 벌점 (31~35)', expert: true, cards: 5, nums: [31, 32, 33, 34, 35] },
  { id: 'cursed', name: '숫자 벌점 (41~45)', expert: true, cards: 5, nums: [41, 42, 43, 44, 45] },
  { id: 'swap', name: '트릭마다 카드 교환', expert: true, cards: 5 },
];
const PEEK_MS = 3500; // 3초 + 화면 갱신 여유

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function newDeck() {
  const d = Array.from({ length: 55 }, (_, i) => ({ n: i + 1, k: 'c' + (i + 1) }));
  d.push({ j: true, k: 'joker' });
  return shuffle(d);
}
const sortHand = h => h.sort((a, b) => (a.j ? 99 : a.n) - (b.j ? 99 : b.n));

function describe(m) {
  const dir = m.dir === 1 ? '다음 사람(시계 방향)' : '이전 사람(반시계 방향)';
  switch (m.id) {
    case 'pass': return `예측 후, 카드 ${m.x}장을 골라 ${dir}에게 넘겨요.`;
    case 'forbid': return `${m.forbid}을(를) 예측할 수 없어요.`;
    case 'passall': return `예측 후, 손패 전부를 ${dir}에게 넘겨요.`;
    case 'draw': return '예측 후, 카드를 1장씩 더 받아요.';
    case 'open': return '예측 후, 모든 사람의 카드를 공개해요.';
    case 'blindbid': return '카드를 보기 전에 예측해요. 예측이 끝나면 카드가 보여요.';
    case 'simul': return '트릭마다 모두 동시에 카드를 골라 한꺼번에 공개해요.';
    case 'reward': return '예측에 성공하면 예측한 수만큼 필리를 버려요.';
    case 'reverse': return '숫자가 반대예요. 1이 가장 강하고 55가 가장 약해요.';
    case 'firstlast': return '첫 번째·마지막 트릭을 가져간 사람은 필리 1개를 받아요.';
    case 'forehead': return '내 카드는 못 보고 다른 사람 카드만 보면서 예측해요. 예측이 끝나면 내 카드가 보여요.';
    case 'nocopy': return '바로 앞 사람과 같은 수를 예측할 수 없어요.';
    case 'hilo': return '항상 손에서 가장 높거나 가장 낮은 카드만 낼 수 있어요.';
    case 'victim': return '예측 후, 다른 한 사람을 지목해요. 라운드가 끝나면 그 사람이 받은 필리도 함께 받아요.';
    case 'peek': return '카드를 3초만 볼 수 있어요. 그다음 안 보고 예측하고, 예측이 끝나면 다시 보여요.';
    case 'blindplay': return '카드를 3초만 보고 덮어요. 예측도 카드 내기도 안 보고 해요. 카드는 작은 수부터 순서대로 놓여 있어요. 조커를 내면 56으로 쳐요.';
    case 'cursed': return `${m.nums.join(', ')} 중 하나라도 든 트릭을 가져가면 필리 1개를 더 받아요.`;
    case 'swap': return '트릭을 가져간 사람은 원하는 사람과 카드 1장을 바꿔요. 서로 줄 카드는 각자 골라요.';
    default: return '';
  }
}

function drawMission(room) {
  // 테스트용: 환경 변수 PILI_FORCE_MISSION으로 미션을 고정할 수 있음 (평소에는 무작위)
  const forced = MISSIONS.find(m => m.id === process.env.PILI_FORCE_MISSION);
  // 한 번 나온 미션은 17가지를 모두 쓸 때까지 다시 나오지 않음. 첫 라운드엔 필리를 버리는 '성공 보상' 제외
  if (!room.usedMissions || room.usedMissions.length >= MISSIONS.length) room.usedMissions = [];
  const ok = k => !(room.round === 1 && MISSIONS[k].id === 'reward');
  let pool = MISSIONS.map((_, k) => k).filter(k => !room.usedMissions.includes(k) && ok(k));
  if (!pool.length) { room.usedMissions = []; pool = MISSIONS.map((_, k) => k).filter(ok); }
  const pick = pool[randomInt(pool.length)];
  const base = forced || MISSIONS[pick];
  if (!forced) room.usedMissions.push(pick);
  const n = room.p.length;
  const extra = base.id === 'draw' ? 1 : 0;
  const cards = Math.min(base.cards, Math.floor(56 / n) - extra); // 8명이어도 최대 6장이라 실제로 줄어들 일은 없음
  const m = { dir: 1, ...base, cards };
  if (m.id === 'pass') m.x = Math.min(cards, m.x);
  m.desc = describe(m);
  return m;
}

const val = (c, room) => {
  const v = c.j ? c.value : c.n;
  return room.mission?.id === 'reverse' ? JOKER_MAX - v : v;
};

// ===== 예측 =====
function legalBids(room, i) {
  const m = room.mission, c = m.cards, n = room.p.length;
  const order = bidOrder(room);
  const pos = order.indexOf(i);
  const isLast = pos === n - 1;
  const sumOthers = room.bids.reduce((s, b) => s + (b ?? 0), 0);
  const prev = pos > 0 ? room.bids[order[pos - 1]] : null;
  const out = [];
  for (let b = 0; b <= c; b++) {
    if (m.id === 'forbid' && b === m.forbid) continue;
    if (m.id === 'nocopy' && prev !== null && b === prev) continue;
    if (isLast && sumOthers + b === c) continue;
    out.push(b);
  }
  return out;
}
const bidOrder = room => Array.from({ length: room.p.length }, (_, k) => (room.dealer + k) % room.p.length);

// ===== 라운드 =====
function deal(room) {
  room.round = (room.round || 0) + 1;
  room.dealer = room.round === 1 ? randomInt(room.p.length) : (room.dealer + 1) % room.p.length;
  room.mission = drawMission(room);
  room.deck = newDeck();
  for (const p of room.p) { p.hand = sortHand(room.deck.splice(-room.mission.cards)); p.pass = null; p.victim = null; p.sim = null; }
  room.bids = room.p.map(() => null);
  room.won = room.p.map(() => 0);
  room.trick = []; room.lastTrick = null; room.trickNo = 0;
  room.roundPilis = null; room.pauseUntil = null; room.cursedHits = []; room.swap = null;
  room.stage = 'bid';
  room.turn = room.dealer;
  if (['peek', 'blindplay'].includes(room.mission.id)) { room.stage = 'peek'; room.turn = null; room.peekUntil = Date.now() + PEEK_MS; }
  room.turnId = (room.turnId || 0) + 1;
  room.stageDeadline = null;
  return [`${room.round}라운드 · 미션 「${room.mission.name}」 · 카드 ${room.mission.cards}장 · ${room.p[room.dealer].name}님부터 예측`];
}

function afterBids(room) {
  const m = room.mission, n = room.p.length, notes = [];
  if (m.id === 'passall') {
    const hands = room.p.map(p => p.hand);
    room.p.forEach((p, i) => { p.hand = sortHand(hands[(i - m.dir + n) % n]); });
    notes.push('모두 손패를 통째로 넘겼어요');
  }
  if (m.id === 'draw') { for (const p of room.p) p.hand = sortHand([...p.hand, room.deck.pop()]); notes.push('모두 카드를 1장씩 더 받았어요'); }
  if (m.id === 'pass' || m.id === 'victim') return enterSimultaneous(room, m.id === 'pass' ? 'pass' : 'victim', notes);
  return startTricks(room, room.dealer, notes);
}

function enterSimultaneous(room, stage, notes) {
  room.stage = stage;
  room.turn = null;
  room.turnId++;
  room.stageDeadline = Date.now() + 30000;
  return notes;
}

function startTricks(room, leader, notes) {
  room.trick = [];
  room.leader = leader;
  if (room.mission.id === 'simul') { room.p.forEach(p => { p.sim = null; }); return enterSimultaneous(room, 'simul', notes); }
  room.stage = 'trick';
  room.turn = leader;
  room.turnId++;
  room.stageDeadline = null;
  return notes;
}

// 낼 수 있는 카드
function legalCards(room, p) {
  if (room.mission.id !== 'hilo') return p.hand;
  const nums = p.hand.filter(c => !c.j);
  if (nums.length <= 1) return p.hand;
  const lo = nums[0], hi = nums[nums.length - 1];
  return p.hand.filter(c => c.j || c === lo || c === hi);
}

function resolveTrick(room) {
  const order = room.trick; // 낸 순서
  let best = order[0];
  for (const t of order.slice(1)) if (val(t.card, room) > val(best.card, room)) best = t;
  const w = best.i;
  room.won[w]++;
  room.trickNo++;
  const m = room.mission;
  const cursed = m.id === 'cursed' && order.some(t => m.nums.includes(t.card.j ? t.card.value : t.card.n));
  if (cursed) room.cursedHits.push(w);
  room.lastTrick = { cards: order.map(t => ({ i: t.i, card: t.card })), winner: w, no: room.trickNo, at: Date.now(), cursed };
  if (room.mission.id === 'firstlast') {
    room.firstlast = room.firstlast || [];
    if (room.trickNo === 1) room.firstlast.push(w);
  }
  const notes = [];
  if (room.p[0].hand.length === 0) {
    if (room.mission.id === 'firstlast') room.firstlast.push(w);
    return finishRound(room, notes);
  }
  if (cursed) notes.push(`${room.p[w].name}님 벌점 숫자가 든 트릭 · 필리 +1`);
  if (m.id === 'swap') {
    room.swap = { from: w, to: null, give: null };
    room.trick = [];
    room.stage = 'swap'; room.turn = w; room.turnId++; room.stageDeadline = null;
    return notes;
  }
  return startTricks(room, w, notes);
}

function finishRound(room, notes) {
  const m = room.mission;
  const base = room.p.map((p, i) => Math.abs(room.bids[i] - room.won[i]));
  const add = base.slice();
  if (m.id === 'victim') room.p.forEach((p, i) => { if (p.victim !== null) add[i] += base[p.victim]; });
  if (m.id === 'firstlast') for (const w of room.firstlast || []) add[w]++;
  if (m.id === 'cursed') for (const w of room.cursedHits || []) add[w]++;
  room.p.forEach((p, i) => {
    let delta = add[i];
    if (m.id === 'reward' && base[i] === 0) delta -= room.bids[i];
    const before = p.pilis;
    p.pilis = Math.max(0, p.pilis + delta);
    p.delta = p.pilis - before;
  });
  room.firstlast = null;
  room.trick = [];
  room.roundPilis = room.p.map(p => p.delta);
  room.stage = 'done';
  room.turn = null;
  room.turnId++;
  const ok = room.p.filter((p, i) => base[i] === 0).map(p => p.name);
  notes.push(`${room.round}라운드 끝 · 예측 성공: ${ok.length ? ok.join(', ') : '없음'}`);
  if (room.p.some(p => p.pilis >= END_PILIS)) {
    const low = Math.min(...room.p.map(p => p.pilis));
    room.winners = room.p.filter(p => p.pilis === low).map(p => p.name);
    room.phase = 'finished';
    notes.push((room.winners.length > 1 ? '공동 우승 · ' : '우승 · ') + room.winners.join(', '));
    return notes;
  }
  room.pauseUntil = Date.now() + PAUSE_MS;
  return notes;
}

// ===== 공통 진입점 =====
function reset(room) {
  Object.assign(room, { round: 0, usedMissions: [], turn: null, stage: null, mission: null, bids: [], won: [], trick: [], lastTrick: null, roundPilis: null, winners: [], pauseUntil: null, stageDeadline: null, dealer: 0 });
  for (const p of room.p) { p.hand = []; p.pilis = 0; p.delta = 0; p.pass = null; p.victim = null; p.sim = null; }
}

function start(room) {
  reset(room);
  room.phase = 'play';
  return deal(room).join(' · ');
}

function act(room, p, body) {
  if (room.phase !== 'play') throw Error('게임 중이 아닙니다.');
  const i = room.p.indexOf(p);
  const a = body.action;
  if (a === 'pp-bid') {
    if (room.stage !== 'bid' || room.turn !== i) throw Error('내 예측 차례가 아닙니다.');
    const b = Number(body.bid);
    if (!legalBids(room, i).includes(b)) throw Error('그 수는 예측할 수 없어요.');
    room.bids[i] = b;
    const order = bidOrder(room);
    const pos = order.indexOf(i);
    room.turnId++;
    if (pos < order.length - 1) { room.turn = order[pos + 1]; return []; }
    return afterBids(room);
  }
  if (a === 'pp-pass') {
    if (room.stage !== 'pass' || p.pass) throw Error('지금은 넘길 수 없어요.');
    const keys = [...new Set(body.keys || [])];
    if (keys.length !== room.mission.x || !keys.every(k => p.hand.some(c => c.k === k))) throw Error(`카드 ${room.mission.x}장을 골라 주세요.`);
    p.pass = keys;
    return checkSimultaneous(room);
  }
  if (a === 'pp-victim') {
    if (room.stage !== 'victim' || p.victim !== null) throw Error('지금은 지목할 수 없어요.');
    const t = Number(body.target);
    if (!Number.isInteger(t) || t === i || !room.p[t]) throw Error('다른 사람을 골라 주세요.');
    p.victim = t;
    return checkSimultaneous(room);
  }
  if (a === 'pp-swap') {
    const sw = room.swap;
    if (room.stage !== 'swap' || room.turn !== i) throw Error('지금은 교환할 수 없어요.');
    const card = p.hand.find(c => c.k === body.key);
    if (!card) throw Error('줄 카드를 골라 주세요.');
    if (sw.to === null) {
      const t = Number(body.target);
      if (!Number.isInteger(t) || t === i || !room.p[t]) throw Error('바꿀 사람을 골라 주세요.');
      sw.to = t; sw.give = card.k; room.turn = t; room.turnId++;
      return [`${p.name}님이 ${room.p[t].name}님과 카드를 바꿔요`];
    }
    const from = room.p[sw.from];
    const a1 = from.hand.find(c => c.k === sw.give);
    from.hand = sortHand([...from.hand.filter(c => c !== a1), card]);
    p.hand = sortHand([...p.hand.filter(c => c !== card), a1]);
    room.swap = null;
    return startTricks(room, sw.from, [`${from.name}님과 ${p.name}님이 카드 1장씩 바꿨어요`]);
  }
  if (a === 'pp-play') {
    const blind = room.mission.id === 'blindplay' && /^b\d+$/.test(body.key || '');
    const card = blind ? p.hand[Number(body.key.slice(1))] : p.hand.find(c => c.k === body.key);
    if (!card) throw Error('카드를 골라 주세요.');
    if (!legalCards(room, p).includes(card)) throw Error('가장 높거나 가장 낮은 카드만 낼 수 있어요.');
    const value = card.j ? (room.mission.id === 'blindplay' ? JOKER_MAX : Number(body.value)) : null;
    if (card.j && (!Number.isInteger(value) || value < 0 || value > JOKER_MAX)) throw Error('조커 값은 0~56 중에서 골라 주세요.');
    if (room.stage === 'simul') {
      if (p.sim) throw Error('이미 골랐어요.');
      p.sim = { card, value };
      return checkSimultaneous(room);
    }
    if (room.stage !== 'trick' || room.turn !== i) throw Error('내 차례가 아닙니다.');
    p.hand = p.hand.filter(c => c !== card);
    room.trick.push({ i, card: card.j ? { ...card, value } : card });
    room.turnId++;
    if (room.trick.length < room.p.length) { room.turn = (i + 1) % room.p.length; return []; }
    return resolveTrick(room);
  }
  throw Error('잘못된 요청입니다.');
}

// 동시 진행 단계(넘기기·지목·동시 내기): 모두 고르면 한꺼번에 처리
function checkSimultaneous(room) {
  const n = room.p.length, m = room.mission;
  if (room.stage === 'pass') {
    if (room.p.some(p => !p.pass)) return [];
    const give = room.p.map(p => p.hand.filter(c => p.pass.includes(c.k)));
    room.p.forEach(p => { p.hand = p.hand.filter(c => !p.pass.includes(c.k)); });
    room.p.forEach((p, i) => { p.hand = sortHand([...p.hand, ...give[(i - m.dir + n) % n]]); p.pass = null; });
    return startTricks(room, room.dealer, [`모두 카드 ${m.x}장을 넘겼어요`]);
  }
  if (room.stage === 'victim') {
    if (room.p.some(p => p.victim === null)) return [];
    return startTricks(room, room.dealer, ['모두 지목을 마쳤어요']);
  }
  if (room.stage === 'simul') {
    if (room.p.some(p => !p.sim)) return [];
    const order = Array.from({ length: n }, (_, k) => (room.leader + k) % n);
    room.trick = order.map(i => { const s = room.p[i].sim; return { i, card: s.card.j ? { ...s.card, value: s.value } : s.card }; });
    room.p.forEach(p => { p.hand = p.hand.filter(c => c !== p.sim.card); p.sim = null; });
    return resolveTrick(room);
  }
  return [];
}

// 시간 초과·나간 사람 자동 진행 (차례가 있는 단계)
function autoBid(room, i) {
  const opts = legalBids(room, i);
  const guess = Math.round(room.p[i].hand.length / room.p.length);
  return opts.reduce((best, b) => Math.abs(b - guess) < Math.abs(best - guess) ? b : best, opts[0]);
}
function autoCard(room, p) {
  const opts = legalCards(room, p);
  const c = opts[randomInt(opts.length)];
  return { key: c.k, value: c.j ? randomInt(JOKER_MAX + 1) : undefined };
}
function auto(room) {
  const i = room.turn, p = room.p[i];
  if (room.stage === 'bid') return act(room, p, { action: 'pp-bid', bid: autoBid(room, i) });
  if (room.stage === 'trick') return act(room, p, { action: 'pp-play', ...autoCard(room, p) });
  if (room.stage === 'swap') {
    const sw = room.swap, key = p.hand[randomInt(p.hand.length)].k;
    if (sw.to === null) { const others = room.p.map((_, k) => k).filter(k => k !== i); return act(room, p, { action: 'pp-swap', target: others[randomInt(others.length)], key }); }
    return act(room, p, { action: 'pp-swap', key });
  }
  return [];
}
function autoSimultaneous(room, p) {
  const i = room.p.indexOf(p);
  if (room.stage === 'pass' && !p.pass) return act(room, p, { action: 'pp-pass', keys: shuffle(p.hand.map(c => c.k)).slice(0, room.mission.x) });
  if (room.stage === 'victim' && p.victim === null) { const others = room.p.map((_, k) => k).filter(k => k !== i); return act(room, p, { action: 'pp-victim', target: others[randomInt(others.length)] }); }
  if (room.stage === 'simul' && !p.sim) return act(room, p, { action: 'pp-play', ...autoCard(room, p) });
  return [];
}

// 동시 단계의 시간 초과·나간 사람 처리 + 라운드 사이 자동 진행
function tick(room) {
  if (room.phase !== 'play') return [];
  if (room.stage === 'done' && room.pauseUntil && Date.now() >= room.pauseUntil) return deal(room);
  if (room.stage === 'peek' && Date.now() >= room.peekUntil) {
    room.stage = 'bid'; room.turn = room.dealer; room.turnId++; room.peekUntil = null;
    return [room.mission.id === 'blindplay' ? '카드를 덮었어요 · 안 보고 예측해요' : '카드를 덮었어요 · 예측해요'];
  }
  if (['pass', 'victim', 'simul'].includes(room.stage)) {
    const late = room.stageDeadline && Date.now() >= room.stageDeadline;
    const notes = [];
    for (const p of room.p) {
      if (!['pass', 'victim', 'simul'].includes(room.stage)) break;
      const waiting = (room.stage === 'pass' && !p.pass) || (room.stage === 'victim' && p.victim === null) || (room.stage === 'simul' && !p.sim);
      if (waiting && (p.left || late)) { if (late && !p.left) notes.push(`${p.name}님 시간 초과`); notes.push(...autoSimultaneous(room, p)); }
    }
    return notes;
  }
  return [];
}

function view(room, viewer) {
  const me = room.p.indexOf(viewer);
  const m = room.mission;
  const biddingDone = room.stage && !['bid', 'peek'].includes(room.stage);
  const finished = room.phase === 'finished';
  const showAll = finished || room.stage === 'done' || (m?.id === 'open' && biddingDone) || (m?.id === 'forehead' && !biddingDone);
  const peeking = room.stage === 'peek';
  const biddingOver = room.stage && !['bid', 'peek'].includes(room.stage);
  const blind = m?.id === 'blindplay' && !peeking && !finished && room.stage !== 'done';
  const hideOwn = !peeking && ((!biddingOver && ['blindbid', 'forehead', 'peek'].includes(m?.id)) || blind);
  const simul = ['pass', 'victim', 'simul'].includes(room.stage);
  return {
    round: room.round || 0, rounds: null, turn: room.turn, turnId: room.turnId, stage: room.stage,
    mission: m ? { id: m.id, name: m.name, desc: m.desc, cards: m.cards, expert: m.expert, x: m.x, dir: m.dir, forbid: m.forbid, nums: m.nums } : null,
    peekUntil: room.peekUntil || null, swap: room.swap ? { from: room.swap.from, to: room.swap.to } : null,
    dealer: room.dealer, endPilis: END_PILIS, jokerMax: JOKER_MAX,
    bids: room.bids || [], won: room.won || [], trick: room.trick || [], lastTrick: room.lastTrick,
    roundPilis: room.roundPilis, winners: room.winners || [], pauseUntil: room.pauseUntil,
    hand: hideOwn ? (viewer.hand || []).map((c, k) => blind ? { hidden: true, k: 'b' + k } : { hidden: true }) : (viewer.hand || []),
    legalBids: room.stage === 'bid' && room.turn === me ? legalBids(room, me) : [],
    legalKeys: (room.stage === 'trick' && room.turn === me) || (room.stage === 'simul' && !viewer.sim) ? (blind ? (viewer.hand || []).map((c, k) => 'b' + k) : legalCards(room, viewer).map(c => c.k))
      : room.stage === 'swap' && room.turn === me ? (viewer.hand || []).map(c => c.k) : [],
    myDone: room.stage === 'pass' ? !!viewer.pass : room.stage === 'victim' ? viewer.victim !== null : room.stage === 'simul' ? !!viewer.sim : false,
    ...(simul ? { deadline: room.stageDeadline } : peeking ? { deadline: null } : {}),
    players: room.p.map((p, i) => ({
      pilis: p.pilis ?? 0, delta: p.delta ?? 0, handCount: p.hand?.length ?? 0,
      hand: i !== me && showAll ? p.hand : null,
      done: room.stage === 'pass' ? !!p.pass : room.stage === 'victim' ? p.victim !== null : room.stage === 'simul' ? !!p.sim : null,
      victim: room.stage === 'done' || finished ? p.victim : null,
      cursed: (room.cursedHits || []).filter(w => w === i).length,
    })),
  };
}

module.exports = {
  id: 'pili-pili', name: '필리필리', minPlayers: 2, maxPlayers: 8,
  turnActions: ['pp-bid', 'pp-play', 'pp-swap'],
  start, act, auto, tick, view, reset,
  _test: { legalBids, legalCards, val, newDeck, deal, MISSIONS, END_PILIS, finishRound, autoSimultaneous },
};
