// 구십구 — 코리아보드게임즈 한국판 규칙 기준
// 카드를 1장씩 내며 합계를 더해 가고, 99를 넘기지 않는 카드를 낼 수 없으면 바로 탈락. 마지막 1명이 승리.
//
// 구성 (총 100장):
//  - 확인: 1~8 각 7장 · 10 21장 · 조커 2장 (코리아보드게임즈 소개글), 전체 100장 (판매처 카드 정보)
//  - 추정: ±9 · ±10 · 0 은 남은 21장을 7장씩 (숫자 카드가 모두 7의 배수라 같은 규칙으로 판단)
//  - 추정: 시작 손패 5장 (게임 소개 글 기준)
//  상자 설명서와 다르면 아래 HAND · DECK 숫자만 바꾸면 됩니다.
const { randomInt } = require('node:crypto');

const HAND = 5;
const DECK = { pm9: 7, pm10: 7, zero: 7, joker: 2 };
const JOKER_MIN = 60;

function shuffle(cards) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}
function newDeck() {
  const d = [];
  const add = (t, v, n) => { for (let i = 0; i < n; i++) d.push({ t, v, k: `${t}${v ?? ''}-${i}` }); };
  for (let v = 1; v <= 8; v++) add('n', v, 7);
  add('n', 10, 21);
  add('pm', 9, DECK.pm9);
  add('pm', 10, DECK.pm10);
  add('zero', 0, DECK.zero);
  add('joker', null, DECK.joker);
  return shuffle(d);
}

// 카드를 냈을 때의 새 합계. 낼 수 없으면 null
//  n: +v / pm: '+' 또는 '-'로 ±v / zero: 그대로(방향 전환) / joker: 60~99 중 원하는 수
function apply(card, total, opt = {}) {
  let next;
  if (card.t === 'n') next = total + card.v;
  else if (card.t === 'pm') next = opt.mode === '-' ? total - card.v : total + card.v;
  else if (card.t === 'zero') next = total;
  else if (card.t === 'joker') { const v = Number(opt.value); if (!Number.isInteger(v) || v < JOKER_MIN || v > 99) return null; next = v; }
  else return null;
  return next >= 0 && next <= 99 ? next : null;
}
function options(card, total) {
  if (card.t === 'pm') return ['+', '-'].filter(mode => apply(card, total, { mode }) !== null).map(mode => ({ mode }));
  if (card.t === 'joker') return Array.from({ length: 100 - JOKER_MIN }, (_, i) => ({ value: JOKER_MIN + i }));
  return apply(card, total) === null ? [] : [{}];
}
function legal(card, total) { return options(card, total).length > 0; }
const alive = p => !p.out;

function nextIndex(room, from) {
  const n = room.p.length;
  for (let step = 1; step <= n; step++) {
    const i = ((from + room.dir * step) % n + n) % n;
    if (alive(room.p[i])) return i;
  }
  return from;
}
function draw(room) {
  if (!room.deck.length) { room.deck = shuffle(room.discard); room.discard = []; }
  return room.deck.pop();
}

// 차례가 온 사람이 낼 카드가 없으면 탈락시키고 다음 사람으로. 한 명 남으면 우승
function beginTurn(room, notes) {
  for (let guard = 0; guard <= room.p.length; guard++) {
    const p = room.p[room.turn];
    if (p.hand.some(c => legal(c, room.total))) return notes;
    p.out = true;
    room.discard.push(...p.hand);
    p.hand = [];
    room.outOrder.push(p.name);
    room.lastMove = `${p.name}님은 낼 카드가 없어 탈락했어요 (합계 ${room.total})`;
    notes.push(room.lastMove);
    const left = room.p.filter(alive);
    if (left.length <= 1) {
      room.phase = 'finished';
      room.turn = null;
      room.winner = left[0]?.name ?? null;
      room.turnId++;
      notes.push('우승 · ' + room.winner);
      return notes;
    }
    room.turn = nextIndex(room, room.turn);
    room.turnId++;
  }
  return notes;
}

function reset(room) {
  Object.assign(room, { round: 0, turn: null, deck: [], discard: [], total: 0, dir: 1, lastCard: null, lastMove: null, winner: null, outOrder: [] });
  for (const p of room.p) { p.hand = []; p.out = false; }
}

function start(room) {
  reset(room);
  room.deck = newDeck();
  for (const p of room.p) p.hand = room.deck.splice(-HAND);
  room.phase = 'play';
  room.round = 1;
  room.turn = randomInt(room.p.length);
  room.turnId = (room.turnId || 0) + 1;
  return ['구십구 시작 · ' + room.p[room.turn].name + '님부터', ...beginTurn(room, [])].join(' · ');
}

function label(card, opt) {
  if (card.t === 'n') return String(card.v);
  if (card.t === 'pm') return (opt.mode === '-' ? '−' : '+') + card.v;
  if (card.t === 'zero') return '0';
  return '조커(' + opt.value + ')';
}

function act(room, player, body) {
  if (room.phase !== 'play' || room.p[room.turn] !== player) throw Error('내 차례가 아닙니다.');
  if (body.action !== 'nn-play') throw Error('잘못된 요청입니다.');
  const slot = player.hand.findIndex(c => c.k === body.key);
  if (slot < 0) throw Error('카드를 골라 주세요.');
  const card = player.hand[slot];
  const opt = { mode: body.mode === '-' ? '-' : '+', value: body.value };
  const total = apply(card, room.total, opt);
  if (total === null) throw Error(card.t === 'joker' ? '조커는 60~99 중에서 골라 주세요.' : '99를 넘거나 0 아래로 가는 카드는 낼 수 없어요.');
  player.hand.splice(slot, 1);
  room.discard.push(card);
  room.total = total;
  if (card.t === 'zero') room.dir = -room.dir;
  room.lastCard = { t: card.t, v: card.v, by: player.name, label: label(card, opt) };
  room.lastMove = `${player.name}님이 ${label(card, opt)}을 내서 합계 ${total}` + (card.t === 'zero' ? ' · 방향 전환' : '');
  const drawn = draw(room);
  if (drawn) player.hand.push(drawn);
  room.turn = nextIndex(room, room.turn);
  room.turnId++;
  return beginTurn(room, []);
}

// 시간 초과·나간 사람 차례: 낼 수 있는 카드와 방법 중 하나를 무작위로
function auto(room) {
  const p = room.p[room.turn];
  const choices = p.hand.flatMap(c => options(c, room.total).map(o => ({ c, o })));
  const { c, o } = choices[randomInt(choices.length)];
  return act(room, p, { action: 'nn-play', key: c.k, ...o });
}

function view(room, viewer) {
  return {
    round: room.round || 0, rounds: 1, turn: room.turn, turnId: room.turnId,
    total: room.total ?? 0, dir: room.dir ?? 1, remaining: room.deck?.length ?? 0,
    lastCard: room.lastCard ?? null, lastMove: room.lastMove ?? null, winner: room.winner ?? null,
    jokerMin: JOKER_MIN, outOrder: room.outOrder ?? [],
    hand: viewer.hand ?? [],
    players: room.p.map(p => ({ out: !!p.out, handCount: p.hand?.length ?? 0 })),
  };
}

module.exports = {
  id: 'ninety-nine', name: '구십구', minPlayers: 2, maxPlayers: 10,
  turnActions: ['nn-play'],
  start, act, auto, view, reset,
  _test: { apply, legal, options, newDeck, HAND, DECK },
};
