const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const game = require('../games/no-thanks');

for (const count of [3, 4, 5, 6, 7]) {
  const players = Array.from({ length: count }, (_, i) => ({ name: String(i) }));
  const room = { p: players };
  game.start(room);
  assert.equal(room.deck.length, 23);
  assert.equal(new Set([...room.deck, room.card]).size, 24);
  for (const card of [...room.deck, room.card]) assert.ok(card >= 3 && card <= 35);
  assert.equal(players[0].chips, count <= 5 ? 11 : count === 6 ? 9 : 7);
}

const players = ['가', '나', '다'].map(name => ({ name, cards: [], chips: 0 }));
players[0].cards = [3, 5];
players[1].cards = [3];
const room = { p: players, phase: 'play', turn: 0, turnId: 1, deck: [], card: 4, pot: 0 };
assert.throws(() => game.act(room, players[0], { action: 'pass' }), /칩이 없어서/);
game.act(room, players[0], { action: 'take' });
const result = game.view(room, players[0]);
assert.equal(result.players[0].points, 3);
assert.deepEqual(result.winners, ['다']);
players[2].cards = [];
players[2].chips = 0;
Object.assign(room, { phase: 'play', turn: 2, card: 7, pot: 4, deck: [] });
game.act(room, players[2], { action: 'take' });
assert.deepEqual(room.winners, ['가', '나', '다']);

async function integration() {
  const port = 3124;
  const server = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: port }, stdio: 'inherit' });
  const exited = once(server, 'exit');
  const base = 'http://127.0.0.1:' + port;
  async function post(op, body) {
    return (await fetch(base + '/api/' + op, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })).json();
  }
  try {
    let games;
    for (let i = 0; i < 40 && !games; i++) {
      try { games = await (await fetch(base + '/api/games')).json(); }
      catch { await delay(50); }
    }
    assert.ok(games.some(g => g.id === 'no-thanks')); // 게임이 늘어나도 깨지지 않게 포함 여부만 확인
    const first = await post('create', { game: 'no-thanks', name: '하나' });
    const seats = [first];
    for (let i = 1; i < 7; i++) seats.push(await post('join', { code: first.code, name: '친구' + i }));
    assert.ok((await post('join', { code: first.code, name: '여덟' })).error);
    for (const seat of seats) await post('ready', seat);
    await delay(3300);
    let state = await post('state', first);
    assert.equal(state.phase, 'play');
    assert.equal(state.players[0].chips, 7);
    assert.ok(state.players.slice(1).every(p => p.chips === null));
    assert.equal(state.remaining, 23);
    assert.equal(state.deck, undefined);
    assert.ok((await post('act', { ...seats[(state.turn + 1) % 7], action: 'take', turnId: state.turnId })).error);
    const before = state;
    state = await post('act', { ...seats[state.turn], action: 'pass', turnId: state.turnId });
    assert.equal(state.turn, (before.turn + 1) % 7);
    assert.equal(state.card, before.card);
    assert.equal(state.pot, 1);
    assert.equal(state.players[before.turn].chips, 6);
    const take = { ...seats[state.turn], action: 'take', turnId: state.turnId };
    const taker = state.turn;
    state = await post('act', take);
    assert.equal(state.turn, taker);
    assert.equal(state.players[taker].chips, 8);
    assert.deepEqual(state.players[taker].cards, [before.card]);
    assert.equal(state.pot, 0);
    assert.ok((await post('act', take)).error);
    for (let i = 0; i < 23; i++) {
      state = await post('act', { ...seats[taker], action: 'take', turnId: state.turnId });
      assert.ok(!state.error, state.error);
    }
    assert.equal(state.phase, 'finished');
    assert.equal(state.players[taker].cards.length, 24);
    assert.equal(state.players.reduce((sum, p) => sum + p.chips, 0), 49);
    assert.ok(state.winners.length);
    for (const seat of seats) await post('ready', seat);
    await delay(3300);
    state = await post('state', first);
    assert.equal(state.phase, 'play');
    assert.equal(state.players[0].chips, 7);
    assert.ok(state.players.every(p => p.cards.length === 0));
    await post('leave', seats[6]);
    state = await post('state', first);
    // 게임 중에 나가면 판은 계속되고, 나간 사람은 '나감'으로 남아 차례가 자동으로 넘어감
    assert.equal(state.phase, 'play');
    assert.equal(state.players.length, 7);
    assert.equal(state.players[6].left, true);
    assert.notEqual(state.turn, 6);
    assert.ok(state.deadline > state.now);
    console.log('노 땡스 규칙 및 서버 통합 테스트 통과');
  } finally {
    server.kill();
    await exited;
  }
}

integration().catch(error => { console.error(error); process.exitCode = 1; });
