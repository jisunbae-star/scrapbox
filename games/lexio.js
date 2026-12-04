// 렉시오 규칙 모듈 — 공통 서버(server.js)가 이 파일을 불러서 사용합니다.
// 새 게임을 추가할 때는 같은 모양(id, name, minPlayers, maxPlayers, start, act, tick, view)의 파일을 games/ 폴더에 만들면 됩니다.
const crypto = require('crypto');

const TURN_MS = 30000;
const INTRO_MS = 3000;
const ROUNDS = 5;
const SUITS = ['구름', '별', '달', '해'];

// 숫자 서열: 3 → … → 최대 숫자 → 1 → 2
function rank(a) { return a.n === 1 ? 16 : a.n === 2 ? 17 : a.n; }
function val(a) { return rank(a) * 4 + a.s; }

// 조합 판정: [족보 등급, 비교값...] 또는 null
function hand(a, max = 15) {
  const n = a.length;
  const v = a.map(val).sort((x, y) => x - y);
  const r = a.map(rank).sort((x, y) => x - y);
  const c = [...new Set(r)].map(x => r.filter(y => x === y).length).sort((x, y) => y - x);
  const flush = a.every(x => x.s === a[0].s);
  const sr = a.map(x => x.n === 1 ? max + 1 : x.n).sort((x, y) => x - y);
  const straight = !a.some(x => x.n === 2) && sr.every((x, i) => !i || x === sr[i - 1] + 1);
  if (n <= 3 && n && c[0] === n) return [0, v.at(-1)];
  if (n !== 5) return null;
  if (straight && flush) return [5, v.at(-1)];
  if (c[0] === 4) return [4, r.find(x => r.filter(y => y === x).length === 4)];
  if (c[0] === 3 && c[1] === 2) return [3, r.find(x => r.filter(y => y === x).length === 3)];
  if (flush) return [2, ...v.reverse()];
  if (straight) return [1, v.at(-1)];
  return null;
}

function beats(a, b, max) {
  if (!b) return true;
  if (a.length !== b.length) return false;
  const x = hand(a, max), y = hand(b, max);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

function combo(a, max) {
  return a.length < 5 ? ['', '싱글', '더블', '트리플'][a.length]
    : ['', '스트레이트', '플러시', '풀하우스', '포카드', '스트레이트 플러시'][hand(a, max)[0]];
}

// 싱글로 낸 해 2는 아무도 이길 수 없음
function unbeatable(a) { return a.length === 1 && a[0].n === 2 && a[0].s === 3; }

function canPlay(r, p) {
  if (!r.last) return p.h.length > 0;
  const n = r.last.cards.length, a = p.h;
  function walk(i, b) {
    if (b.length === n) return !!hand(b, r.max) && beats(b, r.last.cards, r.max);
    for (let j = i; j <= a.length - (n - b.length); j++) if (walk(j + 1, [...b, a[j]])) return true;
    return false;
  }
  return walk(0, []);
}

function tileName(a) { return SUITS[a.s] + ' ' + a.n; }

function nextTurn(r, i) {
  r.turn = (i + 1) % r.p.length;
  r.deadline = Date.now() + TURN_MS;
  r.turnId = (r.turnId || 0) + 1;
}

// 라운드 시작 (공통 서버가 레디 카운트다운이 끝나면 호출)
function start(r) {
  if (r.phase === 'finished') { r.round = 0; r.p.forEach(q => { q.score = 0; }); }
  const max = { 3: 9, 4: 13, 5: 15 }[r.p.length];
  const d = [];
  for (let s = 0; s < 4; s++) for (let n = 1; n <= max; n++) d.push({ s, n, k: s + '-' + n });
  for (let i = d.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  r.max = max;
  r.p.forEach((p, i) => { p.h = d.filter((_, j) => j % r.p.length === i).sort((a, b) => val(a) - val(b)); });
  r.turn = r.p.findIndex(p => p.h.some(a => a.k === '0-3'));
  r.p.forEach(q => { q.delta = 0; q.recent = null; });
  r.leader = r.p[r.turn].name;
  r.introUntil = Date.now() + INTRO_MS;
  r.deadline = r.introUntil + TURN_MS;
  r.first = true; r.last = null; r.passes = 0; r.phase = 'play'; r.winner = null;
  r.round = (r.round || 0) + 1;
  r.turnId = (r.turnId || 0) + 1;
  return `라운드 ${r.round} 시작 · ${r.leader}님이 구름 3으로 선공해요`;
}

// 패 내기 / 패스. 채팅에 남길 알림 문구 배열을 돌려줌
function act(r, p, b) {
  const i = r.p.indexOf(p);
  const notes = [];
  if (r.phase !== 'play' || r.turn !== i) throw Error('내 차례가 아닙니다.');
  if (b.action === 'pass') {
    if (!r.last) throw Error('새 판에서는 패를 내야 합니다.');
    p.recent = { pass: true };
    r.passes++;
    nextTurn(r, i);
    if (r.passes === r.p.length - 1) { r.last = null; r.passes = 0; }
    return notes;
  }
  if (b.action !== 'play') throw Error('잘못된 요청');
  const keys = [...new Set(b.keys || [])];
  const a = p.h.filter(x => keys.includes(x.k));
  if (a.length !== keys.length || !hand(a, r.max) || !beats(a, r.last?.cards, r.max)) throw Error('낼 수 없는 조합입니다.');
  r.first = false;
  p.recent = { cards: a, combo: combo(a, r.max) };
  p.h = p.h.filter(x => !keys.includes(x.k));
  r.last = { cards: a, name: p.name };
  r.passes = 0;
  if (!p.h.length) {
    r.phase = r.round >= ROUNDS ? 'finished' : 'end';
    r.winner = p.name;
    // 원래 렉시오 점수: 남은 패 수 × (2를 가진 개수만큼 2배), 서로 차이만큼 주고받음
    const weights = r.p.map(q => q.h.length * 2 ** q.h.filter(x => x.n === 2).length);
    const total = weights.reduce((x, y) => x + y, 0);
    r.p.forEach((q, j) => { q.delta = total - r.p.length * weights[j]; q.score += q.delta; });
    r.deadline = null;
    notes.push(`라운드 ${r.round} 승리 · ${p.name}님`);
    if (r.phase === 'finished') {
      const best = Math.max(...r.p.map(q => q.score));
      notes.push('최종 우승 · ' + r.p.filter(q => q.score === best).map(q => q.name).join(', '));
    }
    return notes;
  }
  if (unbeatable(a)) {
    // 해 2 싱글: 나머지 플레이어 자동 패스, 낸 사람이 새 판을 시작
    r.p.forEach(q => { if (q !== p) q.recent = { pass: true, auto: true }; });
    r.last = null; r.passes = 0;
    r.deadline = Date.now() + TURN_MS;
    r.turnId = (r.turnId || 0) + 1;
    notes.push(`${p.name}님이 해 2로 판을 정리했어요`);
    return notes;
  }
  nextTurn(r, i);
  return notes;
}

// 시간 초과 처리 (공통 서버가 주기적으로 호출)
// 시간 초과·나간 사람 차례: 패스, 새 판이면 가장 낮은 패 1장
function auto(r) {
  const p = r.p[r.turn];
  return act(r, p, r.last ? { action: 'pass' } : { action: 'play', keys: [p.h[0].k] });
}

function tick(r) {
  if (r.phase === 'play' && r.deadline && Date.now() >= r.deadline) {
    const p = r.p[r.turn];
    return [`${p.name}님 시간 초과`, ...auto(r)];
  }
  return [];
}

// 플레이어 한 명에게 보여줄 게임 상태
function view(r, p) {
  return {
    round: r.round || 0, rounds: ROUNDS, turn: r.turn, turnId: r.turnId, last: r.last, winner: r.winner,
    first: r.first, leader: r.leader, introUntil: r.introUntil, deadline: r.deadline, turnMs: TURN_MS,
    canPlay: r.phase === 'play' && r.p[r.turn] === p ? canPlay(r, p) : null,
    cards: p.h || [],
    players: r.p.map(x => ({ recent: x.recent, count: (x.h || []).length, score: x.score || 0, delta: x.delta || 0 })),
  };
}

// 방이 대기실로 돌아갈 때 게임 기록 초기화
function reset(r) {
  Object.assign(r, { round: 0, last: null, turn: null, winner: null, leader: null, first: false, passes: 0, deadline: null, introUntil: null });
  r.p.forEach(q => { q.h = []; q.score = 0; q.delta = 0; q.recent = null; });
}

module.exports = {
  id: 'lexio', name: '렉시오', minPlayers: 3, maxPlayers: 5,
  turnActions: ['play', 'pass'],
  ownTimer: true, // 선공 안내(3초) 때문에 시간 제한을 직접 관리
  start, act, auto, tick, view, reset,
  _test: { hand, beats, canPlay, combo, rank, val, unbeatable },
};
