// 젝스님트 (6 nimmt!) — 공식 규칙
// 카드 1~(인원×10+4) (택틱 규칙: 쓰이는 카드가 정확히 다 나와요), 소머리: 55=7, 11의 배수=5, 10의 배수=3, 5로 끝남=2, 나머지 1
// 각자 10장, 바닥 4줄. 모두 동시에 1장 고르고, 작은 숫자부터 가장 가까운 줄 뒤에 붙임.
// 6번째로 놓으면 그 줄 5장을 가져가고 내 카드가 새 줄의 첫 장. 모든 줄 끝보다 작으면 줄 하나를 골라 가져감.
// 누군가 벌점 66 이상이 된 라운드가 끝나면 게임 끝, 벌점이 가장 적은 사람이 우승.
const { randomInt } = require('node:crypto');

const HAND = 10, ROWS = 4, ROW_MAX = 5, END = 66;
const CHOOSE_MS = 30000, REVEAL_MS = 1600, PLACE_MS = 900, PAUSE_MS = 6000;

const bulls = n => n === 55 ? 7 : n % 11 === 0 ? 5 : n % 10 === 0 ? 3 : n % 5 === 0 ? 2 : 1;
const card = n => ({ n, b: bulls(n) });
const sum = cards => cards.reduce((a, c) => a + c.b, 0);

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function reset(room) {
  Object.assign(room, { round: 0, stage: null, rows: [], queue: [], placing: null, take: null, turn: null, winners: [], stageDeadline: null, pauseUntil: null, takeSeq: 0 });
  for (const p of room.p) Object.assign(p, { hand: [], pick: null, total: 0, roundBulls: 0, taken: [] });
}

function deal(room) {
  const deck = shuffle(Array.from({ length: room.p.length * HAND + ROWS }, (_, i) => card(i + 1)));
  room.round++;
  room.rows = Array.from({ length: ROWS }, () => [deck.pop()]);
  for (const p of room.p) {
    p.hand = deck.splice(-HAND).sort((a, b) => a.n - b.n);
    p.pick = null; p.roundBulls = 0; p.taken = [];
  }
  room.take = null;
  return startChoose(room, [`${room.round}라운드 · 카드 1~${room.p.length * HAND + ROWS}로 10장씩 받았어요`]);
}

function startChoose(room, notes = []) {
  room.stage = 'choose'; room.turn = null; room.queue = []; room.placing = null;
  for (const p of room.p) p.pick = null;
  room.stageDeadline = Date.now() + CHOOSE_MS;
  room.turnId++;
  return notes;
}

function start(room) {
  reset(room);
  room.phase = 'play';
  room.turnId = (room.turnId || 0) + 1;
  deal(room);
  return '젝스님트 시작 · 벌점 66 이상이 나오면 끝나요';
}

// 모두 골랐으면 공개
function maybeReveal(room) {
  if (room.stage !== 'choose' || room.p.some(p => !p.pick)) return [];
  room.queue = room.p.map((p, i) => ({ i, c: p.pick })).sort((a, b) => a.c.n - b.c.n);
  for (const p of room.p) p.hand = p.hand.filter(c => c.n !== p.pick.n);
  room.stage = 'reveal'; room.stageDeadline = null;
  room.pauseUntil = Date.now() + REVEAL_MS;
  room.turnId++;
  return ['카드 공개!'];
}

function takeRow(room, i, r, c, low) {
  const p = room.p[i];
  const got = room.rows[r];
  const b = sum(got);
  p.roundBulls += b; p.taken.push(...got);
  room.rows[r] = [c];
  room.takeSeq++;
  room.take = { id: room.takeSeq, i, row: r, cards: got, bulls: b, by: c.n, low, at: Date.now() };
  return `${p.name}님이 ${r + 1}번째 줄을 가져갔어요 (소머리 ${b})`;
}

// 공개된 카드 한 장 놓기
function placeNext(room) {
  const notes = [];
  const q = room.queue.shift();
  if (!q) return finishTurn(room);
  const { i, c } = q;
  room.placing = { i, c, at: Date.now() };
  // 끝 카드가 c보다 작은 줄 중 가장 큰 끝
  let best = -1;
  room.rows.forEach((row, r) => {
    const end = row[row.length - 1].n;
    if (end < c.n && (best < 0 || end > room.rows[best][room.rows[best].length - 1].n)) best = r;
  });
  if (best < 0) {
    // 모든 줄보다 작음 → 이 사람이 줄을 고름
    room.stage = 'pick'; room.turn = i; room.pickCard = c; room.turnId++;
    return [`${room.p[i].name}님 카드(${c.n})가 모든 줄보다 작아요 · 가져갈 줄을 골라요`];
  }
  if (room.rows[best].length >= ROW_MAX) notes.push(takeRow(room, i, best, c, false));
  else room.rows[best].push(c);
  room.pauseUntil = Date.now() + PLACE_MS;
  room.turnId++;
  return notes;
}

function finishTurn(room) {
  room.placing = null;
  if (room.p[0].hand.length) return startChoose(room);
  // 라운드 끝
  for (const p of room.p) p.total += p.roundBulls;
  room.stage = 'done'; room.turn = null; room.turnId++;
  const worst = Math.max(...room.p.map(p => p.total));
  if (worst >= END) {
    const best = Math.min(...room.p.map(p => p.total));
    room.winners = room.p.filter(p => p.total === best).map(p => p.name);
    room.phase = 'finished'; room.stage = null; room.pauseUntil = null;
    return [`게임 종료 · ${room.winners.join(', ')} 우승`];
  }
  room.pauseUntil = Date.now() + PAUSE_MS;
  return [`${room.round}라운드 끝`];
}

function act(room, p, body) {
  const i = room.p.indexOf(p);
  if (room.phase !== 'play') throw Error('게임 중이 아닙니다.');
  if (body.action === 'six-pick') {
    if (room.stage !== 'choose') throw Error('지금은 카드를 고를 수 없어요.');
    const c = p.hand.find(x => x.n === Number(body.n));
    if (!c) throw Error('손에 없는 카드예요.');
    p.pick = c;
    return maybeReveal(room);
  }
  if (body.action === 'six-unpick') {
    if (room.stage !== 'choose') throw Error('이미 공개됐어요.');
    p.pick = null; return [];
  }
  if (body.action === 'six-row') {
    if (room.stage !== 'pick' || room.turn !== i) throw Error('내 차례가 아니에요.');
    const r = Number(body.row);
    if (!Number.isInteger(r) || r < 0 || r >= ROWS) throw Error('줄을 골라 주세요.');
    const notes = [takeRow(room, i, r, room.pickCard, true)];
    room.pickCard = null; room.stage = 'place'; room.turn = null;
    room.pauseUntil = Date.now() + PLACE_MS; room.turnId++;
    return notes;
  }
  throw Error('잘못된 요청입니다.');
}

// 시간 초과·나간 사람: 줄 고르기는 소머리가 가장 적은 줄
function auto(room) {
  if (room.stage !== 'pick') return [];
  const p = room.p[room.turn];
  let r = 0;
  room.rows.forEach((row, k) => { if (sum(row) < sum(room.rows[r])) r = k; });
  return act(room, p, { action: 'six-row', row: r });
}

function tick(room) {
  if (room.phase !== 'play') return [];
  const now = Date.now();
  if (room.stage === 'choose') {
    const late = room.stageDeadline && now >= room.stageDeadline;
    for (const p of room.p) if (!p.pick && (late || p.left)) p.pick = p.hand[randomInt(p.hand.length)];
    return maybeReveal(room);
  }
  if ((room.stage === 'reveal' || room.stage === 'place') && now >= room.pauseUntil) {
    room.stage = 'place';
    return placeNext(room);
  }
  if (room.stage === 'done' && room.pauseUntil && now >= room.pauseUntil) return deal(room);
  return [];
}

function view(room, viewer) {
  const me = room.p.indexOf(viewer);
  const choosing = room.stage === 'choose';
  return {
    round: room.round || 0, stage: room.stage, turn: room.turn, turnId: room.turnId, endScore: END,
    rows: (room.rows || []).map(r => r.map(c => ({ ...c }))),
    hand: (viewer.hand || []).map(c => ({ ...c })),
    myPick: viewer.pick ? viewer.pick.n : null,
    queue: (room.queue || []).map(q => ({ i: q.i, n: q.c.n, b: q.c.b })),
    placing: room.placing ? { i: room.placing.i, n: room.placing.c.n } : null,
    pickCard: room.stage === 'pick' && room.pickCard ? room.pickCard.n : null,
    take: room.take, winners: room.winners || [], pauseUntil: room.pauseUntil,
    ...(choosing ? { deadline: room.stageDeadline } : room.stage === 'pick' ? {} : { deadline: null }),
    players: room.p.map(p => ({
      total: p.total ?? 0, roundBulls: p.roundBulls ?? 0, picked: !!p.pick, handCount: (p.hand || []).length,
      takenCount: (p.taken || []).length,
    })),
  };
}

module.exports = {
  id: 'six-nimmt', name: '젝스님트', minPlayers: 2, maxPlayers: 10, turnMs: 20000,
  turnActions: ['six-row'],
  start, act, auto, tick, view, reset,
  _internal: { bulls, END, HAND, ROWS },
};
