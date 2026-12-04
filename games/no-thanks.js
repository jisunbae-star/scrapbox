const { randomInt } = require('node:crypto');

function cardPoints(cards) {
  const sorted = [...cards].sort((a, b) => a - b);
  return sorted.reduce((points, card, i) => points + (card === sorted[i - 1] + 1 ? 0 : card), 0);
}

function reset(room) {
  Object.assign(room, { round: 0, turn: null, deck: [], card: null, pot: 0, winners: [] });
  for (const player of room.p) {
    player.cards = [];
    player.chips = 0;
  }
}

function start(room) {
  reset(room);
  const deck = Array.from({ length: 33 }, (_, i) => i + 3);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  room.deck = deck.slice(9);
  room.card = room.deck.pop();
  room.turn = randomInt(room.p.length);
  room.turnId = (room.turnId || 0) + 1;
  room.round = 1;
  room.phase = 'play';
  const chips = room.p.length <= 5 ? 11 : room.p.length === 6 ? 9 : 7;
  for (const player of room.p) player.chips = chips;
  return '게임 시작 · ' + room.p[room.turn].name + '님이 먼저 시작해요';
}

function act(room, player, { action }) {
  if (room.phase !== 'play' || room.p[room.turn] !== player) throw Error('내 차례가 아닙니다.');
  if (action === 'pass') {
    if (!player.chips) throw Error('칩이 없어서 카드를 가져가야 합니다.');
    player.chips--;
    room.pot++;
    room.turn = (room.turn + 1) % room.p.length;
    room.turnId++;
    return [];
  }
  if (action !== 'take') throw Error('잘못된 요청입니다.');
  player.cards.push(room.card);
  player.chips += room.pot;
  room.pot = 0;
  room.card = room.deck.pop() ?? null;
  room.turnId++;
  if (room.card !== null) return [];

  room.phase = 'finished';
  room.turn = null;
  const scores = room.p.map(p => cardPoints(p.cards) - p.chips);
  const best = Math.min(...scores);
  room.winners = room.p.filter((_, i) => scores[i] === best).map(p => p.name);
  return [(room.winners.length > 1 ? '공동 우승 · ' : '우승 · ') + room.winners.join(', ')];
}

function view(room, viewer) {
  const finished = room.phase === 'finished';
  return {
    round: room.round, rounds: 1, turn: room.turn, turnId: room.turnId,
    card: room.card ?? null, pot: room.pot ?? 0, remaining: room.deck?.length ?? 0,
    winners: room.winners ?? [],
    players: room.p.map(player => {
      const cards = [...(player.cards || [])].sort((a, b) => a - b);
      const points = cardPoints(cards);
      return {
        cards,
        points,
        chips: finished || player === viewer ? (player.chips ?? 0) : null,
        score: finished ? points - player.chips : null,
      };
    }),
  };
}

// 시간 초과·나간 사람 차례: 칩이 있으면 노 땡스, 없으면 가져가기
function auto(room) {
  const player = room.p[room.turn];
  return act(room, player, { action: player.chips ? 'pass' : 'take' });
}

module.exports = {
  id: 'no-thanks', name: '노 땡스', minPlayers: 3, maxPlayers: 7,
  turnActions: ['take', 'pass'],
  start, act, auto, view, reset,
};
