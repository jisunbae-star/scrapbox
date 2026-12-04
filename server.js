// 공통 서버: 방 만들기·입장·레디·채팅·나가기. 게임 규칙은 games/ 폴더의 모듈이 담당합니다.
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

const GAMES = {
  lexio: require('./games/lexio'),
  'no-thanks': require('./games/no-thanks'),
  'number-stack': require('./games/number-stack'),
  'ninety-nine': require('./games/ninety-nine'),
  'pili-pili': require('./games/pili-pili'),
  'six-nimmt': require('./games/six-nimmt'),
  'skull-king': require('./games/skull-king'),
};
const COUNTDOWN_MS = 3000;   // 모두 레디 후 시작까지
const CHAT_MAX = 50;         // 채팅 글자 수
const NAME_MAX = 5;          // 닉네임 글자 수 (좁은 플레이어 칸에서 잘리지 않게)
const CHAT_KEEP_MS = 15000;  // 전달용으로만 잠깐 보관 (기록 저장 안 함)
const CHAT_GAP_MS = 700;     // 연속 전송 제한
const ONLINE_MS = 15000;
const TURN_MS = 30000;       // 게임 파일에 turnMs가 없을 때 차례 제한 시간
const SITE_INVITE_KEY = process.env.SITE_INVITE_KEY?.trim();
const ACCESS_COOKIE = 'bodong_access';

const rooms = new Map();
const id = () => crypto.randomBytes(8).toString('hex');
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };

function matches(actual, expected) {
  if (typeof actual !== 'string') return false;
  const a = crypto.createHash('sha256').update(actual).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function signAccess(value) {
  return crypto.createHmac('sha256', SITE_INVITE_KEY).update(value).digest('base64url');
}

function hasSiteAccess(req) {
  if (!SITE_INVITE_KEY) return true;
  const cookie = (req.headers.cookie || '').split(';').map(item => item.trim())
    .find(item => item.startsWith(ACCESS_COOKIE + '='));
  return matches(cookie?.slice(ACCESS_COOKIE.length + 1), signAccess('session'));
}

async function grantSiteAccess(req, res) {
  const { invite, room } = await body(req);
  const roomInvite = typeof room === 'string' && /^[0-9a-f]{6}$/.test(room)
    && rooms.has(room) && matches(invite, signAccess('room:' + room));
  if (!matches(invite, SITE_INVITE_KEY) && !roomInvite) return send(res, 403, { error: '초대 링크를 확인해 주세요.' });

  const secure = process.env.RENDER === 'true' || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', ACCESS_COOKIE + '=' + signAccess('session') + '; Path=/; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : ''));
  return send(res, 200, { ok: true });
}

function note(r, text) {
  r.chatSeq = (r.chatSeq || 0) + 1;
  r.chat.push({ id: r.chatSeq, t: Date.now(), sys: true, text });
}
function notes(r, list) { (list || []).forEach(t => note(r, t)); }
function pruneChat(r) { const cut = Date.now() - CHAT_KEEP_MS; r.chat = r.chat.filter(m => m.t >= cut); r.emotes = (r.emotes || []).filter(m => Date.now() - m.t < EMOTE_MS); }
// 게임 중 이모지 (루미큐브처럼 짧게 떴다 사라짐)
const EMOTES = ['😁', '😭', '🥵', '😪', '❓', '🙏', '🐺', '🤕'], EMOTE_MS = 3000, EMOTE_GAP_MS = 700;

function canReady(r) { return ['lobby', 'end', 'finished'].includes(r.phase); }
function clearReady(r) { r.countdownUntil = null; r.p.forEach(q => { q.ready = false; }); }
function checkReady(r) {
  const g = GAMES[r.game];
  const all = canReady(r) && r.p.length >= g.minPlayers && r.p.every(q => q.ready);
  if (all && !r.countdownUntil) r.countdownUntil = Date.now() + COUNTDOWN_MS;
  if (!all) r.countdownUntil = null;
}

// 차례가 바뀔 때마다 제한 시간을 새로 잼 (ownTimer인 게임은 게임 파일이 직접 관리)
function syncTimer(r, g) {
  if (g.ownTimer) return;
  if (r.phase !== 'play') { r.deadline = null; r.timerTurn = null; return; }
  if (r.timerTurn !== r.turnId) { r.timerTurn = r.turnId; r.deadline = Date.now() + (g.turnMs || TURN_MS); }
}

// 나간 사람 차례는 바로, 시간 초과는 제한 시간이 지나면 게임 파일의 auto()로 자동 진행
function autoTurns(r, g) {
  for (let guard = 0; guard < 50 && r.phase === 'play'; guard++) {
    const cur = r.p[r.turn];
    if (!cur) return;
    if (cur.left) { notes(r, g.auto(r)); syncTimer(r, g); continue; }
    if (!g.ownTimer && r.deadline && Date.now() >= r.deadline) { notes(r, [`${cur.name}님 시간 초과`, ...g.auto(r)]); syncTimer(r, g); continue; }
    return;
  }
}

// 판이 끝나면 나간 사람을 명단에서 정리
function dropLeft(r, g) {
  if (r.phase === 'play' || !r.p.some(q => q.left)) return;
  r.p = r.p.filter(q => !q.left);
  if (!r.p.length) { rooms.delete(r.code); return; }
  if (r.phase === 'end' && r.p.length < g.minPlayers) { r.phase = 'lobby'; g.reset(r); note(r, '인원이 부족해서 대기실로 돌아왔어요'); }
  clearReady(r);
}

function tick(r) {
  const g = GAMES[r.game];
  if (r.countdownUntil && Date.now() >= r.countdownUntil) {
    r.countdownUntil = null;
    if (r.p.length >= g.minPlayers && r.p.every(q => q.ready)) { clearReady(r); notes(r, [g.start(r)]); }
  }
  syncTimer(r, g);
  autoTurns(r, g);
  if (g.tick) notes(r, g.tick(r));
  syncTimer(r, g);
  dropLeft(r, g);
  pruneChat(r);
}
setInterval(() => { for (const r of rooms.values()) tick(r); }, 250);

function stateFor(r, p, since) {
  const g = GAMES[r.game];
  const gv = g.view(r, p);
  return {
    code: r.code, game: r.game, gameName: g.name, minPlayers: g.minPlayers, maxPlayers: g.maxPlayers,
    phase: r.phase, countdownUntil: r.countdownUntil, now: Date.now(), me: r.p.indexOf(p),
    deadline: r.deadline, turnMs: g.turnMs || TURN_MS, ...gv,
    players: r.p.map((x, i) => ({ name: x.name, ready: !!x.ready, left: !!x.left, online: !!x.left || Date.now() - (x.seen || 0) < ONLINE_MS, ...gv.players[i] })),
    chat: r.chat.filter(m => m.id > since && m.t >= p.joined).map(({ id, sys, name, text }) => ({ id, sys, name, text })),
    chatSeq: r.chatSeq || 0,
    emotes: (r.emotes || []).filter(m => Date.now() - m.t < EMOTE_MS).map(m => ({ id: m.id, i: r.p.findIndex(q => q.name === m.name), e: m.e, t: m.t })).filter(m => m.i >= 0),
  };
}

async function body(req) {
  if (req.method !== 'POST') return {};
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 16000) throw Error('요청이 너무 큽니다.'); }
  return JSON.parse(raw || '{}');
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://localhost');
    const allowed = hasSiteAccess(req);
    if (SITE_INVITE_KEY) {
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Cache-Control', 'no-store');
    }
    if (u.pathname === '/') {
      res.statusCode = allowed ? 200 : 403;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(fs.readFileSync(__dirname + (allowed ? '/index.html' : '/access.html')));
    }
    if (!u.pathname.startsWith('/api/')) { res.writeHead(404); return res.end(); }
    if (SITE_INVITE_KEY && u.pathname === '/api/site-access' && req.method === 'POST') return await grantSiteAccess(req, res);
    if (!allowed) return send(res, 403, { error: '친구에게 받은 초대 링크로 열어 주세요.' });
    const b = await body(req);
    const op = u.pathname.split('/').pop();

    if (op === 'games') return send(res, 200, Object.values(GAMES).map(g => ({ id: g.id, name: g.name, minPlayers: g.minPlayers, maxPlayers: g.maxPlayers })));

    if (op === 'create' || op === 'join') {
      const code = op === 'create' ? id().slice(0, 6) : String(b.code || '').trim().toLowerCase();
      let r = rooms.get(code);
      if (op === 'create') {
        const game = GAMES[b.game] ? b.game : 'lexio';
        r = { code, game, p: [], phase: 'lobby', round: 0, chat: [], chatSeq: 0 };
      }
      if (!r || r.phase !== 'lobby' || r.p.length >= GAMES[r.game].maxPlayers) throw Error('입장할 수 없는 방입니다.');
      const p = { token: id(), name: String(b.name || '').trim(), h: [], score: 0, seen: Date.now(), joined: Date.now(), ready: false };
      if (!p.name) throw Error('닉네임을 입력하세요.');
      if ([...p.name].length > NAME_MAX) throw Error(`닉네임은 ${NAME_MAX}자까지 쓸 수 있어요.`);
      if (r.p.some(q => q.name === p.name)) throw Error('이미 사용 중인 닉네임입니다.');
      if (op === 'create') rooms.set(code, r);
      r.p.push(p);
      note(r, `${p.name}님이 들어왔어요`);
      checkReady(r);
      return send(res, 200, { code, token: p.token });
    }

    const r = rooms.get(b.code || u.searchParams.get('code'));
    const p = r?.p.find(x => x.token === (b.token || u.searchParams.get('token')));
    if (!p) throw Error('방을 찾을 수 없습니다.');
    p.seen = Date.now();
    const g = GAMES[r.game];

    if (op === 'invite') {
      const path = '/?room=' + r.code + (SITE_INVITE_KEY ? '#invite=' + signAccess('room:' + r.code) : '');
      return send(res, 200, { path });
    }
    if (op === 'leave') {
      p.token = null; // 다시 이 자리로 들어올 수 없음
      note(r, `${p.name}님이 나갔어요`);
      if (r.phase === 'play') {
        // 게임 중: 자리는 남겨 두고 차례만 자동으로 넘김
        p.left = true; p.ready = false;
        const stay = r.p.filter(q => !q.left);
        if (!stay.length) { rooms.delete(r.code); return send(res, 200, { ok: true }); }
        if (stay.length < 2) { r.phase = 'lobby'; g.reset(r); r.p = stay; clearReady(r); note(r, '혼자 남아서 대기실로 돌아왔어요'); }
        else { note(r, `${p.name}님 차례는 자동으로 넘어가요`); autoTurns(r, g); syncTimer(r, g); }
        return send(res, 200, { ok: true });
      }
      r.p.splice(r.p.indexOf(p), 1);
      if (r.phase === 'end' && r.p.length < g.minPlayers) { r.phase = 'lobby'; g.reset(r); note(r, '인원이 부족해서 대기실로 돌아왔어요'); }
      clearReady(r);
      if (!r.p.length) rooms.delete(r.code);
      return send(res, 200, { ok: true });
    }
    if (op === 'ready') {
      if (!canReady(r)) throw Error('지금은 레디할 수 없습니다.');
      p.ready = !p.ready;
      checkReady(r);
    }
    if (op === 'chat') {
      const text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
      if (!text) throw Error('메시지를 입력하세요.');
      if (Date.now() - (p.lastChat || 0) < CHAT_GAP_MS) throw Error('조금 천천히 보내 주세요.');
      p.lastChat = Date.now();
      r.chatSeq++;
      r.chat.push({ id: r.chatSeq, t: Date.now(), name: p.name, text });
    }
    if (op === 'set-game') {
      // 같은 방·같은 멤버로 다른 게임 고르기 (대기실이나 게임이 끝난 뒤에만)
      const id2 = String(b.game || '');
      const ng = GAMES[id2];
      if (!ng) throw Error('없는 게임입니다.');
      if (!['lobby', 'finished'].includes(r.phase) || r.countdownUntil) throw Error('대기실에서만 게임을 바꿀 수 있어요.');
      if (r.p.length > ng.maxPlayers) throw Error(`${ng.name}은(는) 최대 ${ng.maxPlayers}명까지 할 수 있어요.`);
      if (id2 !== r.game) {
        // 방은 새로 만든 것처럼 비우고, 채팅·이모지·멤버만 남김
        const keep = { code: r.code, p: r.p, chat: r.chat, chatSeq: r.chatSeq, emotes: r.emotes, emoteSeq: r.emoteSeq };
        for (const k of Object.keys(r)) delete r[k];
        Object.assign(r, keep, { game: id2, phase: 'lobby', round: 0 });
        r.p = r.p.filter(q => !q.left);
        const KEEP_P = ['token', 'name', 'seen', 'joined', 'lastChat', 'lastEmote'];
        for (const q of r.p) { for (const k of Object.keys(q)) if (!KEEP_P.includes(k)) delete q[k]; Object.assign(q, { h: [], score: 0, ready: false }); }
        clearReady(r);
        note(r, `${p.name}님이 게임을 ${ng.name}(으)로 바꿨어요`);
      }
    }
    if (op === 'emote') {
      const e = String(b.e || '');
      if (!EMOTES.includes(e)) throw Error('보낼 수 없는 이모지예요.');
      if (Date.now() - (p.lastEmote || 0) < EMOTE_GAP_MS) throw Error('조금 천천히 눌러 주세요.');
      p.lastEmote = Date.now();
      r.emoteSeq = (r.emoteSeq || 0) + 1;
      r.emotes = (r.emotes || []).filter(m => m.name !== p.name);
      r.emotes.push({ id: r.emoteSeq, t: Date.now(), name: p.name, e });
    }
    if (op === 'act') {
      if (req.method !== 'POST') throw Error('잘못된 요청');
      tick(r);
      if (r.phase === 'play' && Date.now() < r.introUntil) throw Error('선공 안내 중입니다.');
      if ((g.turnActions || []).includes(b.action) && b.turnId !== r.turnId) throw Error('차례가 변경되었습니다.');
      notes(r, g.act(r, p, b));
      syncTimer(r, g);
      autoTurns(r, g);
    }
    const since = Number(b.since ?? u.searchParams.get('since') ?? 0) || 0;
    send(res, 200, stateFor(r, p, since));
  } catch (e) {
    send(res, 400, { error: e.message });
  }
});
server.listen(process.env.PORT || 3000, '0.0.0.0');
