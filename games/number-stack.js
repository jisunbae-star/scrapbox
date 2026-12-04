// 플립 — Flip 7 공식 규칙
// 덱 94장(인원과 상관없이 고정): 숫자 0~12(숫자 N은 N장, 0은 1장) 79장
// + 점수 카드 +2 +4 +6 +8 +10 ×2 각 1장 + 액션 카드 얼음·3장 연속 받기·한 번 더 각 3장
const { randomInt } = require('node:crypto');
const GOAL = 200, FLIP7 = 7, BONUS = 15, PAUSE_MS = 6000;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function makeDeck() {
  const d = [{ t: 'n', v: 0 }];
  for (let v = 1; v <= 12; v++) for (let k = 0; k < v; k++) d.push({ t: 'n', v });
  for (const v of [2, 4, 6, 8, 10]) d.push({ t: 'add', v });
  d.push({ t: 'x2' });
  for (const t of ['freeze', 'flip3', 'chance']) for (let k = 0; k < 3; k++) d.push({ t });
  return shuffle(d);
}
const NAME = { freeze: '얼음', flip3: '3장 연속 받기', chance: '한 번 더', x2: '×2' };
const label = c => c.t === 'n' ? String(c.v) : c.t === 'add' ? '+' + c.v : NAME[c.t];

function roundScore(p) {
  if (p.status === 'bust') return 0;
  let s = p.cards.reduce((a, c) => a + c.v, 0);
  if (p.mods.some(c => c.t === 'x2')) s *= 2;
  s += p.mods.filter(c => c.t === 'add').reduce((a, c) => a + c.v, 0);
  if (p.status === 'flip7') s += BONUS;
  return s;
}
const active = p => p.status === 'active';

function clearRound(room) {
  for (const p of room.p) Object.assign(p, { cards: [], mods: [], sc: null, dupe: null, status: 'active', points: 0 });
}

function reset(room) {
  Object.assign(room, { round: 0, turn: null, owner: null, dealer: -1, deck: [], discard: [], queue: [], deferred: {}, stage: null, pending: null, winners: [], log: [], pauseUntil: null });
  for (const p of room.p) Object.assign(p, { cards: [], mods: [], sc: null, dupe: null, status: 'waiting', total: 0, points: 0 });
}

function say(room, text) { room.log.push(text); if (room.log.length > 4) room.log.shift(); }
// 화면 가운데에 크게 띄울 행동 (얼음·3장 연속 받기·한 번 더·중복·플립 7·덱 섞기·멈춤)
function event(room, kind, text, who = null) { room.eventSeq = (room.eventSeq || 0) + 1; room.event = { id: room.eventSeq, kind, text, who, at: Date.now() }; }

function take(room) {
  if (!room.deck.length) {
    // 덱이 비면 버린 카드를 섞어 새 덱으로(테이블 위 카드는 그대로)
    room.deck = shuffle(room.discard); room.discard = [];
    if (room.deck.length) { say(room, '버린 카드를 섞어 덱을 다시 채웠어요'); event(room, 'shuffle', '덱이 다 떨어져서 버린 카드 ' + room.deck.length + '장을 섞었어요'); }
  }
  return room.deck.pop();
}

function startRound(room) {
  for (const p of room.p) room.discard.push(...p.cards, ...p.mods, ...(p.sc ? [p.sc] : []), ...(p.dupe ? [p.dupe] : []));
  clearRound(room);
  room.round++;
  room.dealer = (room.dealer + 1) % room.p.length;
  room.stage = 'deal'; room.pending = null; room.deferred = {}; room.log = []; room.pauseUntil = null; room.event = null;
  const n = room.p.length;
  // 딜러 다음 사람부터 한 장씩 앞면으로
  room.queue = Array.from({ length: n }, (_, k) => ({ t: 'draw', i: (room.dealer + 1 + k) % n }));
  room.queue.push({ t: 'dealt' });
  room.owner = null;
  return run(room);
}

function start(room) {
  reset(room);
  room.deck = makeDeck();
  room.phase = 'play';
  room.turnId = (room.turnId || 0) + 1;
  startRound(room);
  return '플립 시작 · 먼저 ' + GOAL + '점을 넘기면 끝나요';
}

// 이번 라운드 끝
function finishRound(room) {
  // 아직 쓰지 않은 액션 카드도 버린 카드 더미로
  for (const q of room.queue) if (q.card) room.discard.push(q.card);
  for (const list of Object.values(room.deferred || {})) room.discard.push(...list);
  if (room.pending) room.discard.push(room.pending.card);
  room.deferred = {};
  room.queue = []; room.pending = null; room.turn = null; room.owner = null;
  for (const p of room.p) { p.points = roundScore(p); p.total += p.points; }
  room.turnId++;
  const high = Math.max(...room.p.map(p => p.total));
  if (high >= GOAL) {
    room.phase = 'finished'; room.stage = null;
    room.winners = room.p.filter(p => p.total === high).map(p => p.name);
    return ['게임 종료 · ' + room.winners.join(', ') + ' 우승'];
  }
  room.stage = 'done';
  room.pauseUntil = Date.now() + PAUSE_MS;
  return [room.round + '라운드 끝'];
}

// 액션 카드 대상 후보
function targets(room, kind, by) {
  if (kind === 'chance') return room.p.map((p, i) => i).filter(i => i !== by && active(room.p[i]) && !room.p[i].sc);
  return room.p.map((p, i) => i).filter(i => active(room.p[i]));
}

function apply(room, kind, by, target, card) {
  const p = room.p[target], who = room.p[by].name;
  if (kind === 'freeze') {
    p.status = 'frozen';
    room.discard.push(card);
    say(room, `${who}님이 ${by === target ? '자신' : p.name + '님'}에게 얼음 → ${roundScore(p)}점으로 멈춤`);
    event(room, 'freeze', `${who}님이 ${by === target ? '자신' : p.name + '님'}에게 얼음! ${p.name}님은 ${roundScore(p)}점으로 멈춰요`, target);
  } else if (kind === 'flip3') {
    room.discard.push(card);
    const id = (room.f3seq = (room.f3seq || 0) + 1);
    say(room, `${who}님이 ${by === target ? '자신' : p.name + '님'}에게 3장 연속 받기`);
    event(room, 'flip3', `${who}님이 ${by === target ? '자신' : p.name + '님'}에게 3장 연속 받기! ${p.name}님이 3장을 뒤집어요`, target);
    room.queue.unshift({ t: 'draw', i: target, f3: id }, { t: 'draw', i: target, f3: id }, { t: 'draw', i: target, f3: id }, { t: 'f3end', i: target, f3: id });
  } else if (kind === 'chance') {
    p.sc = card;
    say(room, `${who}님이 ${p.name}님에게 한 번 더를 줬어요`);
    event(room, 'chance', `${who}님이 ${p.name}님에게 한 번 더 카드를 줬어요`, target);
  }
}

// 대기열을 사람의 선택이 필요할 때까지 처리
function run(room) {
  const notes = [];
  for (let guard = 0; guard < 500; guard++) {
    if (room.phase !== 'play' || room.stage === 'done') return notes;
    const task = room.queue.shift();
    if (!task) return notes.concat(nextTurn(room));
    if (task.t === 'dealt') { room.stage = 'turn'; continue; }
    if (task.t === 'f3end') {
      const list = (room.deferred[task.f3] || []); delete room.deferred[task.f3];
      if (active(room.p[task.i])) room.queue.unshift(...list.map(card => ({ t: 'choose', by: task.i, card })));
      else room.discard.push(...list);
      continue;
    }
    if (task.t === 'choose') {
      const kind = task.card.t, c = targets(room, kind, task.by);
      if (!c.length) { room.discard.push(task.card); if (kind === 'chance') say(room, '한 번 더를 줄 사람이 없어 버렸어요'); continue; }
      if (c.length === 1) { apply(room, kind, task.by, c[0], task.card); if (endIfDone(room, notes)) return notes; continue; }
      room.pending = { kind, by: task.by, card: task.card, options: c };
      room.turn = task.by; room.turnId++;
      return notes;
    }
    // draw
    const p = room.p[task.i];
    if (!active(p)) continue;
    const card = take(room);
    if (!card) { notes.push(...finishRound(room)); return notes; }
    if (card.t === 'n') {
      if (p.cards.some(c => c.v === card.v)) {
        if (p.sc) {
          room.discard.push(card, p.sc); p.sc = null;
          say(room, `${p.name}님 ${card.v} 중복! 한 번 더로 살아남았어요`);
          event(room, 'chance', `${p.name}님 ${card.v} 중복! 한 번 더 카드로 살아남았어요`, task.i);
        } else {
          p.status = 'bust'; p.dupe = card;
          say(room, `${p.name}님 ${card.v} 중복으로 탈락 (0점)`);
          event(room, 'bust', `${p.name}님 ${card.v} 중복! 이번 라운드 0점`, task.i);
          if (task.f3) { room.queue = room.queue.filter(q => !(q.t === 'draw' && q.f3 === task.f3)); }
        }
      } else {
        p.cards.push(card);
        say(room, `${p.name}님 ${card.v}`);
        if (p.cards.length >= FLIP7) {
          p.status = 'flip7';
          say(room, `${p.name}님 플립 7! +${BONUS}점`);
          event(room, 'flip7', `${p.name}님 플립 7! 보너스 ${BONUS}점`, task.i);
          notes.push(`${p.name}님 플립 7!`);
          notes.push(...finishRound(room)); return notes;
        }
      }
    } else if (card.t === 'add' || card.t === 'x2') {
      p.mods.push(card); say(room, `${p.name}님 ${label(card)}`);
    } else if (card.t === 'chance') {
      if (!p.sc) { p.sc = card; say(room, `${p.name}님 한 번 더 획득`); event(room, 'chance', `${p.name}님이 한 번 더 카드를 얻었어요`, task.i); }
      else room.queue.unshift({ t: 'choose', by: task.i, card });
    } else if (task.f3) {
      // 3장 연속 받기 도중 나온 얼음·3장 연속 받기는 세 장을 다 뽑은 뒤 처리
      (room.deferred[task.f3] = room.deferred[task.f3] || []).push(card);
      say(room, `${p.name}님 ${label(card)} (3장 연속 받기 뒤에 사용)`);
    } else {
      say(room, `${p.name}님 ${label(card)}`);
      room.queue.unshift({ t: 'choose', by: task.i, card });
    }
    if (endIfDone(room, notes)) return notes;
  }
  return notes;
}

function endIfDone(room, notes) {
  if (room.p.some(active)) return false;
  notes.push(...finishRound(room));
  return true;
}

function nextTurn(room) {
  if (!room.p.some(active)) return finishRound(room);
  const n = room.p.length;
  let i = room.owner === null ? room.dealer : room.owner;
  do { i = (i + 1) % n; } while (!active(room.p[i]));
  room.owner = i; room.turn = i; room.pending = null; room.turnId++;
  return [];
}

function act(room, p, body) {
  const i = room.p.indexOf(p);
  if (room.phase !== 'play' || room.turn !== i) throw Error('내 차례가 아닙니다.');
  const { action } = body;
  if (room.pending) {
    if (action !== 'flip-target') throw Error('먼저 카드를 줄 사람을 골라 주세요.');
    const t = Number(body.target);
    if (!room.pending.options.includes(t)) throw Error('고를 수 없는 사람입니다.');
    const { kind, by, card } = room.pending;
    room.pending = null;
    apply(room, kind, by, t, card);
    const notes = [];
    if (endIfDone(room, notes)) return notes;
    room.turnId++;
    return run(room);
  }
  if (action === 'flip-hit') {
    room.queue.push({ t: 'draw', i });
    room.turnId++;
    return run(room);
  }
  if (action === 'flip-stay') {
    if (!p.cards.length && !p.mods.length) throw Error('카드를 한 장 이상 뽑은 뒤에 멈출 수 있어요.');
    p.status = 'stayed';
    say(room, `${p.name}님 ${roundScore(p)}점으로 멈춤`);
    event(room, 'stay', `${p.name}님 ${roundScore(p)}점으로 멈췄어요`, i);
    room.turnId++;
    return run(room);
  }
  throw Error('잘못된 요청입니다.');
}

// 시간 초과·나간 사람: 대상 고르기는 무작위(가능하면 남에게), 차례면 멈추기(카드가 없으면 뽑기)
function auto(room) {
  const p = room.p[room.turn];
  if (room.pending) {
    const o = room.pending.options, others = o.filter(t => t !== room.turn);
    const pool = room.pending.kind === 'freeze' || room.pending.kind === 'flip3' ? (others.length ? others : o) : o;
    return act(room, p, { action: 'flip-target', target: pool[randomInt(pool.length)] });
  }
  return act(room, p, { action: p.cards.length || p.mods.length ? 'flip-stay' : 'flip-hit' });
}

function tick(room) {
  if (room.phase === 'play' && room.stage === 'done' && room.pauseUntil && Date.now() >= room.pauseUntil) {
    room.turnId++;
    return [room.round + 1 + '라운드 시작', ...startRound(room)];
  }
  return [];
}

function view(room) {
  const done = room.stage === 'done';
  return {
    round: room.round || 0, goal: GOAL, turn: room.turn, owner: room.owner, turnId: room.turnId, stage: room.stage,
    dealer: room.dealer, remaining: room.deck?.length ?? 0, discarded: room.discard?.length ?? 0,
    log: room.log || [], event: room.event || null, winners: room.winners || [], pauseUntil: room.pauseUntil,
    pending: room.pending ? { kind: room.pending.kind, by: room.pending.by, options: room.pending.options } : null,
    ...(done ? { deadline: null } : {}),
    players: room.p.map(p => ({
      cards: (p.cards || []).map(c => c.v), mods: (p.mods || []).map(label), sc: !!p.sc, dupe: p.dupe ? p.dupe.v : null,
      status: p.status ?? 'waiting', total: p.total ?? 0, points: p.points ?? 0, now: roundScore({ ...p, cards: p.cards || [], mods: p.mods || [] }),
    })),
  };
}

module.exports = {
  id: 'number-stack', name: '플립', minPlayers: 2, maxPlayers: 8,
  turnActions: ['flip-hit', 'flip-stay', 'flip-target'],
  start, act, auto, tick, view, reset,
  _internal: { makeDeck, roundScore, GOAL },
};
