// 스컬킹 (Skull King) — Grandpa Beck's 공식 규칙 + 확장 카드(크라켄·흰 고래·전리품)
// 카드 74장: 숫자 1~14 × 4무늬(초록 앵무새·노랑 보물상자·보라 보물지도·검정 해적 깃발=으뜸) 56장,
// 탈출 5, 해적 5, 티그리스 1, 스컬킹 1, 인어 2, 크라켄 1, 흰 고래 1, 전리품 2.
// 라운드 n에 n장씩(인원이 많아 카드가 모자라면 74÷인원까지). 모두 동시에 예측 → 트릭 → 기본 점수.
// 해적 능력은 항상 사용: 그 해적으로 트릭을 이기면 능력을 씀 (티그리스는 능력 없음, 흰 고래·크라켄이 효과를 내면 능력 없음)
//   로지: 다음 트릭 선 지정 · 벤트: 남은 카드 2장 무작위로 받고 2장 골라 버림 · 래스컬: 0/10/20점 걸기
//   후아니타: 남은 카드 몰래 보기 · 해리: 라운드 끝에 예측 −1/그대로/+1
// 마지막 트릭에서는 로지·벤트·후아니타 능력은 쓸 일이 없어 넘어감 (래스컬·해리는 씀).
const { randomInt } = require('node:crypto');

const ROUND_CHOICES = [3, 5, 7, 10];
const DEFAULT_ROUNDS = 10;
const BID_MS = 30000;
const PAUSE_MS = 6000;
const SUITS = ['g', 'y', 'p', 'b']; // b = 검정(해적 깃발, 으뜸)
const SUIT_NAME = { g: '초록', y: '노랑', p: '보라', b: '검정' };
const PIRATES = ['rosie', 'bendt', 'rascal', 'juanita', 'harry'];
const PIRATE_NAME = { rosie: '로지', bendt: '벤트', rascal: '래스컬', juanita: '후아니타', harry: '해리' };
const RASCAL_BETS = [0, 10, 20];
const SPECIAL_NAME = { esc: '탈출', pirate: '해적', tigress: '티그리스', sk: '스컬킹', mermaid: '인어', kraken: '크라켄', whale: '흰 고래', loot: '전리품' };

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function newDeck() {
  const d = [];
  for (const s of SUITS) for (let n = 1; n <= 14; n++) d.push({ t: 'num', s, n, k: s + n });
  for (let i = 1; i <= 5; i++) d.push({ t: 'esc', k: 'e' + i });
  PIRATES.forEach((pn, i) => d.push({ t: 'pirate', k: 'pi' + (i + 1), pn }));
  d.push({ t: 'tigress', k: 'tg' }, { t: 'sk', k: 'sk' }, { t: 'mermaid', k: 'm1' }, { t: 'mermaid', k: 'm2' });
  d.push({ t: 'kraken', k: 'kr' }, { t: 'whale', k: 'wh' }, { t: 'loot', k: 'l1' }, { t: 'loot', k: 'l2' });
  return shuffle(d);
}
const DECK_SIZE = 74;
const ORDER = { sk: 0, pirate: 1, tigress: 2, mermaid: 3, kraken: 4, whale: 5, loot: 6, esc: 7 };
const sortHand = h => h.sort((a, b) => {
  const oa = a.t === 'num' ? 10 + SUITS.indexOf(a.s) : ORDER[a.t], ob = b.t === 'num' ? 10 + SUITS.indexOf(b.s) : ORDER[b.t];
  return oa - ob || (a.n || 0) - (b.n || 0);
});
const cardsFor = (round, n) => Math.min(round, Math.floor(DECK_SIZE / n));

// 낸 카드의 실제 역할: 티그리스는 고른 쪽, 전리품은 탈출처럼 짐
function role(c) {
  if (c.t === 'tigress') return c.as === 'pirate' ? 'pirate' : 'esc';
  if (c.t === 'loot') return 'esc';
  return c.t;
}
const isCharacter = c => ['pirate', 'sk', 'mermaid'].includes(role(c));

// 따라 내야 하는 무늬: 첫 숫자 카드의 무늬. 그 전에 인물 카드(해적·스컬킹·인어)가 나오면 이번 트릭은 무늬 없음
function leadSuit(trick) {
  for (const t of trick) {
    if (t.card.t === 'num') return t.card.s;
    if (isCharacter(t.card)) return null;
  }
  return null;
}

function legalCards(room, p) {
  const suit = leadSuit(room.trick);
  if (!suit || !p.hand.some(c => c.t === 'num' && c.s === suit)) return p.hand;
  return p.hand.filter(c => c.t !== 'num' || c.s === suit);
}

// 크라켄·흰 고래 효과를 빼고 이긴 사람 찾기 (둘 다 탈출처럼)
function normalWinner(trick) {
  const by = r => trick.filter(t => role(t.card) === r);
  const sk = by('sk'), pir = by('pirate'), mer = by('mermaid');
  if (sk.length && mer.length) return mer[0];
  if (sk.length) return sk[0];
  if (pir.length) return pir[0];
  if (mer.length) return mer[0];
  const nums = trick.filter(t => t.card.t === 'num');
  if (!nums.length) return trick[0]; // 모두 탈출이면 먼저 낸 사람
  const black = nums.filter(t => t.card.s === 'b');
  const pool = black.length ? black : nums.filter(t => t.card.s === leadSuit(trick));
  return pool.reduce((best, t) => t.card.n > best.card.n ? t : best, pool[0]);
}

// 트릭 결과: { winner(i 또는 null), leader(다음 선), effect, bonus }
function judge(trick) {
  const beasts = trick.filter(t => ['kraken', 'whale'].includes(t.card.t));
  const effect = beasts.length ? beasts[beasts.length - 1].card.t : null; // 둘 다 나오면 나중에 낸 것만 효과
  if (effect === 'kraken') {
    // 크라켄이 없었다면 이겼을 사람이 다음 선 (흰 고래는 효과 없이 탈출처럼)
    const rest = trick.filter(t => t.card.t !== 'kraken').map(t => t.card.t === 'whale' ? { ...t, card: { t: 'esc', k: t.card.k } } : t);
    const would = rest.length ? normalWinner(rest) : trick[0];
    return { winner: null, leader: would.i, effect, bonus: 0, captured: [] };
  }
  if (effect === 'whale') {
    const nums = trick.filter(t => t.card.t === 'num');
    const wl = beasts[beasts.length - 1];
    if (!nums.length) return { winner: null, leader: wl.i, effect, bonus: 0, captured: [] };
    const top = nums.reduce((best, t) => t.card.n > best.card.n ? t : best, nums[0]);
    return { winner: top.i, leader: top.i, effect, bonus: fourteenBonus(trick), captured: [] };
  }
  const w = normalWinner(trick);
  const r = role(w.card);
  let bonus = fourteenBonus(trick);
  const captured = [];
  if (r === 'mermaid' && trick.some(t => role(t.card) === 'sk')) { bonus += 40; captured.push('스컬킹 잡은 인어 +40'); }
  if (r === 'sk') { const n = trick.filter(t => role(t.card) === 'pirate').length; if (n) { bonus += 30 * n; captured.push(`해적 ${n}명 잡은 스컬킹 +${30 * n}`); } }
  if (r === 'pirate') { const n = trick.filter(t => role(t.card) === 'mermaid').length; if (n) { bonus += 20 * n; captured.push(`인어 ${n}명 잡은 해적 +${20 * n}`); } }
  return { winner: w.i, leader: w.i, effect: null, bonus, captured };
}
function fourteenBonus(trick) {
  return trick.reduce((s, t) => s + (t.card.t === 'num' && t.card.n === 14 ? (t.card.s === 'b' ? 20 : 10) : 0), 0);
}

// ===== 라운드 =====
function deal(room) {
  room.round = (room.round || 0) + 1;
  const n = room.p.length;
  room.dealer = room.round === 1 ? randomInt(n) : (room.dealer + 1) % n;
  room.cards = cardsFor(room.round, n);
  const deck = newDeck();
  for (const p of room.p) { p.hand = sortHand(deck.splice(-room.cards)); p.bid = null; p.won = 0; p.bonus = 0; p.loot = []; p.delta = 0; p.detail = ''; p.rascal = null; p.harry = false; p.harryDone = false; p.harryDelta = 0; p.drawn = []; }
  room.deck = deck; room.ability = null;
  room.trick = []; room.lastTrick = null; room.trickNo = 0;
  room.stage = 'bid'; room.turn = null; room.turnId = (room.turnId || 0) + 1;
  room.stageDeadline = Date.now() + BID_MS; room.pauseUntil = null;
  room.leader = (room.dealer + 1) % n;
  return [`${room.round}/${room.rounds}라운드 · 카드 ${room.cards}장 · 모두 동시에 예측해요`];
}

function revealBids(room) {
  room.stage = 'trick';
  room.turn = room.leader;
  room.turnId++;
  room.stageDeadline = null;
  return ['예측 공개 · ' + room.p.map(p => `${p.name} ${p.bid}`).join(', ') + ` · ${room.p[room.leader].name}님부터 내요`];
}

function resolveTrick(room) {
  const res = judge(room.trick);
  room.trickNo++;
  const notes = [];
  if (res.winner !== null) {
    const w = room.p[res.winner];
    w.won++; w.bonus += res.bonus;
    // 전리품: 낸 사람과 이긴 사람이 한 편. 둘 다 예측 성공하면 각자 +20
    for (const t of room.trick) if (t.card.t === 'loot' && t.i !== res.winner) { room.p[t.i].loot.push(res.winner); w.loot.push(t.i); }
  }
  let text;
  if (res.effect === 'kraken') text = `🐙 크라켄! 트릭이 사라졌어요 · ${room.p[res.leader].name}님이 다음 선`;
  else if (res.winner === null) text = `🐋 흰 고래! 숫자 카드가 없어 트릭이 사라졌어요 · ${room.p[res.leader].name}님이 다음 선`;
  else text = `${room.p[res.winner].name}님이 가져갔어요` + (res.effect === 'whale' ? ' (🐋 흰 고래: 가장 큰 숫자)' : '') + (res.captured.length ? ' · ' + res.captured.join(' · ') : '');
  room.lastTrick = { cards: room.trick.map(t => ({ i: t.i, card: t.card })), winner: res.winner, no: room.trickNo, at: Date.now(), text, effect: res.effect };
  const winCard = res.winner !== null && !res.effect ? room.trick.find(t => t.i === res.winner).card : null;
  room.trick = [];
  notes.push(text);
  room.leader = res.leader;
  const last = room.p[0].hand.length === 0;
  if (winCard?.t === 'pirate') {
    const kind = winCard.pn, w = room.p[res.winner];
    if (kind === 'harry') { w.harry = true; notes.push(`${w.name}님 해리 능력: 라운드 끝에 예측을 ±1 바꿀 수 있어요`); }
    else if (kind === 'rascal' || !last) return startAbility(room, res.winner, kind, notes);
  }
  return nextTrick(room, notes);
}

function nextTrick(room, notes) {
  room.ability = null;
  if (room.p[0].hand.length === 0) return endOfTricks(room, notes);
  room.stage = 'trick';
  room.turn = room.leader;
  room.turnId++;
  return notes;
}

// ===== 해적 능력 =====
function startAbility(room, i, kind, notes) {
  const p = room.p[i];
  room.ability = { i, kind };
  if (kind === 'bendt') {
    const n = Math.min(2, room.deck.length);
    if (!n) { notes.push(`${p.name}님 벤트 능력: 남은 카드가 없어서 넘어가요`); return nextTrick(room, notes); }
    p.drawn = room.deck.splice(-n).map(c => c.k);
    p.hand = sortHand([...p.hand, ...newDeckLookup(p.drawn)]);
    room.ability.n = n;
  }
  if (kind === 'juanita' && !room.deck.length) { notes.push(`${p.name}님 후아니타 능력: 남은 카드가 없어서 넘어가요`); return nextTrick(room, notes); }
  room.stage = 'ability';
  room.turn = i;
  room.turnId++;
  notes.push(`${p.name}님 ${PIRATE_NAME[kind]} 능력 사용 중`);
  return notes;
}
const ALL = Object.fromEntries(newDeckOrdered().map(c => [c.k, c]));
function newDeckOrdered() {
  const d = [];
  for (const s of SUITS) for (let n = 1; n <= 14; n++) d.push({ t: 'num', s, n, k: s + n });
  for (let i = 1; i <= 5; i++) d.push({ t: 'esc', k: 'e' + i });
  PIRATES.forEach((pn, i) => d.push({ t: 'pirate', k: 'pi' + (i + 1), pn }));
  d.push({ t: 'tigress', k: 'tg' }, { t: 'sk', k: 'sk' }, { t: 'mermaid', k: 'm1' }, { t: 'mermaid', k: 'm2' });
  d.push({ t: 'kraken', k: 'kr' }, { t: 'whale', k: 'wh' }, { t: 'loot', k: 'l1' }, { t: 'loot', k: 'l2' });
  return d;
}
function newDeckLookup(keys) { return keys.map(k => ({ ...ALL[k] })); }

function useAbility(room, p, body) {
  const ab = room.ability, i = room.p.indexOf(p);
  if (room.stage !== 'ability' || ab.i !== i) throw Error('지금은 능력을 쓸 수 없어요.');
  if (ab.kind === 'rosie') {
    const t = Number(body.target);
    if (!Number.isInteger(t) || !room.p[t]) throw Error('다음 트릭을 시작할 사람을 골라 주세요.');
    room.leader = t;
    return nextTrick(room, [`${p.name}님 로지 능력: ${room.p[t].name}님이 다음 트릭을 시작해요`]);
  }
  if (ab.kind === 'bendt') {
    const keys = [...new Set(body.keys || [])];
    if (keys.length !== ab.n || !keys.every(k => p.hand.some(c => c.k === k))) throw Error(`버릴 카드 ${ab.n}장을 골라 주세요.`);
    p.hand = p.hand.filter(c => !keys.includes(c.k));
    p.drawn = [];
    return nextTrick(room, [`${p.name}님 벤트 능력: 카드 ${ab.n}장을 받고 ${ab.n}장을 버렸어요`]);
  }
  if (ab.kind === 'rascal') {
    const b = Number(body.bet);
    if (!RASCAL_BETS.includes(b)) throw Error('0, 10, 20점 중에서 골라 주세요.');
    p.rascal = b;
    return nextTrick(room, [`${p.name}님 래스컬 능력: ${b}점을 걸었어요`]);
  }
  if (ab.kind === 'juanita') return nextTrick(room, [`${p.name}님 후아니타 능력: 남은 카드를 몰래 봤어요`]);
  throw Error('잘못된 요청입니다.');
}

// 모든 트릭이 끝나면: 해리가 있으면 예측 바꾸기 → 점수
function endOfTricks(room, notes) {
  const h = room.p.findIndex(p => p.harry && !p.harryDone);
  if (h >= 0) { room.stage = 'harry'; room.turn = h; room.turnId++; return notes; }
  return finishRound(room, notes);
}
function useHarry(room, p, body) {
  const i = room.p.indexOf(p);
  if (room.stage !== 'harry' || room.turn !== i) throw Error('지금은 예측을 바꿀 수 없어요.');
  const d = Number(body.d);
  if (![-1, 0, 1].includes(d) || p.bid + d < 0 || p.bid + d > room.cards) throw Error('바꿀 수 없는 값이에요.');
  p.bid += d; p.harryDelta = d; p.harryDone = true;
  return endOfTricks(room, [d ? `${p.name}님 해리 능력: 예측 ${p.bid - d} → ${p.bid}` : `${p.name}님 해리 능력: 예측을 그대로 둬요`]);
}

function scoreOf(p, cards) {
  if (p.bid === 0) return p.won === 0 ? 10 * cards : -10 * cards;
  if (p.won === p.bid) return 20 * p.bid;
  return -10 * Math.abs(p.won - p.bid);
}
function finishRound(room, notes) {
  const ok = room.p.map(p => p.bid === p.won);
  room.p.forEach((p, i) => {
    const base = scoreOf(p, room.cards);
    let extra = 0;
    if (ok[i]) {
      extra += p.bonus;
      extra += 20 * p.loot.filter(j => ok[j]).length;
    }
    const bet = p.rascal ? (ok[i] ? p.rascal : -p.rascal) : 0;
    p.delta = base + extra + bet;
    p.score = (p.score || 0) + p.delta;
    p.detail = (ok[i] ? (extra ? `기본 ${base} + 보너스 ${extra}` : `기본 ${base}`) : `${Math.abs(p.won - p.bid)}개 차이`)
      + (p.rascal ? ` · 래스컬 ${bet > 0 ? '+' : ''}${bet}` : '') + (p.harryDelta ? ` · 해리 ${p.harryDelta > 0 ? '+1' : '−1'}` : '');
  });
  room.stage = 'done'; room.turn = null; room.turnId++;
  const names = room.p.filter((p, i) => ok[i]).map(p => p.name);
  notes.push(`${room.round}라운드 끝 · 예측 성공: ${names.length ? names.join(', ') : '없음'}`);
  if (room.round >= room.rounds) {
    const best = Math.max(...room.p.map(p => p.score));
    room.winners = room.p.filter(p => p.score === best).map(p => p.name);
    room.phase = 'finished';
    notes.push((room.winners.length > 1 ? '공동 우승 · ' : '우승 · ') + room.winners.join(', ') + ` (${best}점)`);
    return notes;
  }
  room.pauseUntil = Date.now() + PAUSE_MS;
  return notes;
}

// ===== 공통 진입점 =====
function reset(room) {
  Object.assign(room, { round: 0, turn: null, stage: null, trick: [], lastTrick: null, winners: [], pauseUntil: null, stageDeadline: null, dealer: 0, cards: 0 });
  if (!ROUND_CHOICES.includes(room.skRounds)) room.skRounds = DEFAULT_ROUNDS;
  room.deck = []; room.ability = null;
  for (const p of room.p) { p.hand = []; p.score = 0; p.bid = null; p.won = 0; p.bonus = 0; p.loot = []; p.delta = 0; p.detail = ''; p.rascal = null; p.harry = false; p.harryDone = false; p.harryDelta = 0; p.drawn = []; }
}

function start(room) {
  reset(room);
  room.rounds = room.skRounds;
  room.phase = 'play';
  return deal(room).join(' · ');
}

function act(room, p, body) {
  const i = room.p.indexOf(p);
  const a = body.action;
  if (a === 'sk-rounds') {
    if (!['lobby', 'finished'].includes(room.phase) || room.countdownUntil) throw Error('대기실에서만 라운드 수를 바꿀 수 있어요.');
    const n = Number(body.n);
    if (!ROUND_CHOICES.includes(n)) throw Error('고를 수 없는 라운드 수예요.');
    if (room.skRounds === n) return [];
    room.skRounds = n;
    room.p.forEach(q => { q.ready = false; });
    return [`${p.name}님이 라운드 수를 ${n}라운드로 바꿨어요`];
  }
  if (room.phase !== 'play') throw Error('게임 중이 아닙니다.');
  if (a === 'sk-bid') {
    if (room.stage !== 'bid') throw Error('지금은 예측할 수 없어요.');
    const b = Number(body.bid);
    if (!Number.isInteger(b) || b < 0 || b > room.cards) throw Error(`0~${room.cards} 중에서 골라 주세요.`);
    p.bid = b;
    return checkBids(room);
  }
  if (a === 'sk-ability') return useAbility(room, p, body);
  if (a === 'sk-harry') return useHarry(room, p, body);
  if (a === 'sk-play') {
    if (room.stage !== 'trick' || room.turn !== i) throw Error('내 차례가 아닙니다.');
    const card = p.hand.find(c => c.k === body.key);
    if (!card) throw Error('카드를 골라 주세요.');
    if (!legalCards(room, p).includes(card)) throw Error(`${SUIT_NAME[leadSuit(room.trick)]} 카드가 있으면 ${SUIT_NAME[leadSuit(room.trick)]}이나 특수 카드를 내야 해요.`);
    let played = card;
    if (card.t === 'tigress') {
      if (!['pirate', 'esc'].includes(body.as)) throw Error('티그리스를 해적으로 낼지 탈출로 낼지 골라 주세요.');
      played = { ...card, as: body.as };
    }
    p.hand = p.hand.filter(c => c !== card);
    room.trick.push({ i, card: played });
    room.turnId++;
    if (room.trick.length < room.p.length) { room.turn = (i + 1) % room.p.length; return []; }
    return resolveTrick(room);
  }
  throw Error('잘못된 요청입니다.');
}

function checkBids(room) {
  if (room.p.some(q => q.bid === null)) return [];
  return revealBids(room);
}

// 시간 초과·나간 사람: 예측은 강한 카드 수로 어림, 카드는 낼 수 있는 것 중 무작위
function autoBid(room, p) {
  const strong = p.hand.filter(c => ['sk', 'pirate', 'tigress', 'mermaid'].includes(c.t) || (c.t === 'num' && (c.s === 'b' ? c.n >= 10 : c.n >= 13))).length;
  return Math.min(room.cards, strong);
}
function autoPlay(room, p) {
  const opts = legalCards(room, p);
  const c = opts[randomInt(opts.length)];
  return { action: 'sk-play', key: c.k, as: c.t === 'tigress' ? (randomInt(2) ? 'pirate' : 'esc') : undefined };
}
function auto(room) {
  if (room.turn == null) return [];
  const p = room.p[room.turn];
  if (room.stage === 'trick') return act(room, p, autoPlay(room, p));
  // 능력 시간 초과: 로지는 자기가 선, 벤트는 받은 카드를 그대로 버림, 래스컬은 0점, 후아니타는 넘어감
  if (room.stage === 'ability') {
    const k = room.ability.kind;
    if (k === 'rosie') return act(room, p, { action: 'sk-ability', target: room.turn });
    if (k === 'bendt') return act(room, p, { action: 'sk-ability', keys: p.drawn.length === room.ability.n ? p.drawn : p.hand.slice(0, room.ability.n).map(c => c.k) });
    if (k === 'rascal') return act(room, p, { action: 'sk-ability', bet: 0 });
    return act(room, p, { action: 'sk-ability' });
  }
  if (room.stage === 'harry') return act(room, p, { action: 'sk-harry', d: 0 });
  return [];
}

function tick(room) {
  if (room.phase !== 'play') return [];
  if (room.stage === 'done' && room.pauseUntil && Date.now() >= room.pauseUntil) return deal(room);
  if (room.stage === 'bid') {
    const late = room.stageDeadline && Date.now() >= room.stageDeadline;
    const notes = [];
    for (const p of room.p) {
      if (room.stage !== 'bid') break;
      if (p.bid === null && (p.left || late)) {
        if (late && !p.left) notes.push(`${p.name}님 시간 초과 · 자동 예측`);
        p.bid = autoBid(room, p);
      }
    }
    if (room.stage === 'bid') notes.push(...checkBids(room));
    return notes;
  }
  return [];
}

function view(room, viewer) {
  const me = room.p.indexOf(viewer);
  const bidding = room.stage === 'bid';
  const myTurn = room.stage === 'trick' && room.turn === me;
  return {
    round: room.round || 0, rounds: room.rounds || room.skRounds || DEFAULT_ROUNDS, skRounds: room.skRounds || DEFAULT_ROUNDS, roundChoices: ROUND_CHOICES,
    turn: room.turn, turnId: room.turnId, stage: room.stage, cards: room.cards || 0, dealer: room.dealer, leader: room.leader,
    trick: room.trick || [], lastTrick: room.lastTrick, leadSuit: room.stage === 'trick' ? leadSuit(room.trick || []) : null,
    winners: room.winners || [], pauseUntil: room.pauseUntil,
    hand: viewer.hand || [],
    myBid: viewer.bid ?? null, myDone: bidding ? viewer.bid !== null : false,
    ability: room.stage === 'ability' && room.ability ? { i: room.ability.i, kind: room.ability.kind, n: room.ability.n || 0 } : null,
    deckCount: (room.deck || []).length,
    peek: room.stage === 'ability' && room.ability?.kind === 'juanita' && room.ability.i === me ? sortHand(room.deck.map(c => ({ ...c }))) : null,
    drawn: room.stage === 'ability' && room.ability?.i === me ? viewer.drawn || [] : [],
    rascalBets: RASCAL_BETS,
    legalKeys: myTurn ? legalCards(room, viewer).map(c => c.k) : [],
    ...(bidding ? { deadline: room.stageDeadline } : {}),
    players: room.p.map((p, i) => ({
      score: p.score ?? 0, delta: p.delta ?? 0, detail: p.detail || '', handCount: p.hand?.length ?? 0,
      bid: bidding ? (i === me ? p.bid : null) : p.bid ?? null, done: bidding ? p.bid !== null : null,
      won: p.won ?? 0, bonus: p.bonus ?? 0, loot: (p.loot || []).length,
      rascal: p.rascal ?? null, harry: !!p.harry, harryDelta: p.harryDelta || 0,
    })),
  };
}

module.exports = {
  id: 'skull-king', name: '스컬킹', minPlayers: 2, maxPlayers: 8,
  turnActions: ['sk-play', 'sk-ability', 'sk-harry'],
  start, act, auto, tick, view, reset,
  _test: { PIRATE_NAME, judge, legalCards, leadSuit, newDeck, scoreOf, cardsFor, finishRound, ROUND_CHOICES },
};
