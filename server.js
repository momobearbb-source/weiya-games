'use strict';
/*
 * 全鋒汽車 尾牙互動競賽伺服器
 *   /        手機玩家端
 *   /screen  大螢幕
 *   /admin   主持人控制台（需輸入 ADMIN_KEY）
 */
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const playPreview = require('./play-preview');

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || 'weiya2027';
const LEGACY_DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'state.json');
const DATA_FILE = process.env.EMPLOYEE_DATA_FILE || LEGACY_DATA_FILE + '.employees';
const EMPLOYEE_RE = /^[A-Z0-9][A-Z0-9_-]{0,23}$/;
const employeeCode = (value) => String(value ?? '').trim().toUpperCase();
const ROUND_TIMEOUT_MS = 4 * 60 * 1000;

function defaultSettings() {
  return {
    title: '全鋒40週年尾牙活動',
    coconut: {
      climbTaps: 30,        // 爬到樹頂要點幾下
      shakesPerCoconut: 10, // 每顆椰子要搖幾下
      coconuts: 5,          // 每棵樹幾顆椰子
      winners: 3,           // 取前幾名
      shakeThreshold: 19,   // 搖晃靈敏度（m/s²，越小越容易）
      tapFallback: false,   // 測試模式：允許用點擊代替搖晃
    },
  };
}

function freshCoconut() {
  return { phase: 'idle', phaseEnd: 0, startedAt: 0, entrants: [], prog: {}, winners: [], finished: 0, events: [] };
}
const S = {
  settings: defaultSettings(),
  players: {}, // 員編 → 參賽資料
  mode: 'lobby',
  coconut: freshCoconut(),
};

/* ---------- 存檔 ---------- */
let dirty = false;
let nextScarf = 0;
function restoreScarves() {
  const used = new Set();
  const unassigned = [];
  for (const player of Object.values(S.players)) {
    if (!Number.isSafeInteger(player.scarf) || player.scarf < 0 || used.has(player.scarf)) {
      unassigned.push(player);
      continue;
    }
    used.add(player.scarf);
    nextScarf = Math.max(nextScarf, player.scarf + 1);
  }
  for (const player of unassigned) player.scarf = nextScarf++;
  if (unassigned.length) dirty = true;
}
function load() {
  try {
    const legacy = !fs.existsSync(DATA_FILE);
    const j = JSON.parse(fs.readFileSync(legacy ? LEGACY_DATA_FILE : DATA_FILE, 'utf8'));
    const d = defaultSettings();
    S.settings.title = j.settings?.title || d.title;
    S.settings.coconut = { ...d.coconut, ...j.settings?.coconut };
    S.settings.coconut.climbTaps = clampInt(S.settings.coconut.climbTaps, 30, 200, d.coconut.climbTaps);
    S.settings.coconut.shakesPerCoconut = clampInt(S.settings.coconut.shakesPerCoconut, 1, 50, d.coconut.shakesPerCoconut);
    if (!legacy) {
      S.players = j.players || {};
      restoreScarves();
      S.mode = j.mode === 'coconut' ? 'coconut' : 'lobby';
      if (j.coconut) S.coconut = Object.assign(freshCoconut(), j.coconut);
    }
    console.log(`已載入存檔：${Object.keys(S.players).length} 位參賽者`);
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('讀取存檔失敗', e.message);
  }
}
function save() {
  if (!dirty) return;
  dirty = false;
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(S));
    fs.renameSync(tmp, DATA_FILE);
  } catch (e) {
    console.error('存檔失敗', e.message);
  }
}
/* ---------- 工具 ---------- */
const buckets = new Map();
// 速率限制：每人每秒最多 rate 次，可短暫累積 1.5 倍
function allow(key, n, rate) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b) { b = { t: now, tokens: rate }; buckets.set(key, b); }
  b.tokens = Math.min(rate * 1.5, b.tokens + ((now - b.t) / 1000) * rate);
  b.t = now;
  const k = Math.max(0, Math.min(n, Math.floor(b.tokens)));
  b.tokens -= k;
  return k;
}
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const nameOf = (ph) => (S.players[ph] ? S.players[ph].name : '？');
const clampInt = (v, lo, hi, def) => {
  if (v === null || v === undefined || v === '') return def;
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};
load();
setInterval(save, 2000);
function msLeft(end) { return Math.max(0, end - Date.now()); }
function pushEvent(list, text) {
  list.push(text);
  if (list.length > 12) list.splice(0, list.length - 12);
}

/* ---------- 椰子樹 ---------- */
function cProg(ph) {
  let p = S.coconut.prog[ph];
  if (!p) {
    p = { climb: 0, shakes: 0, coconuts: 0, done: false, finishMs: 0, rank: 0 };
    S.coconut.prog[ph] = p;
    if (!S.coconut.entrants.includes(ph)) S.coconut.entrants.push(ph);
  }
  return p;
}
function coconutStart() {
  S.mode = 'coconut';
  S.coconut = freshCoconut();
  S.coconut.phase = 'countdown';
  S.coconut.phaseEnd = Date.now() + 3500;
  for (const k of [...buckets.keys()]) if (k.endsWith(':t') || k.endsWith(':s')) buckets.delete(k);
  dirty = true;
}
function coconutInput(ph, taps, shakes) {
  const C = S.coconut;
  const cfg = S.settings.coconut;
  if (S.mode !== 'coconut' || C.phase !== 'playing' || !S.players[ph]) return;
  const p = cProg(ph);
  if (p.done) return;
  if (taps > 0 && p.climb < cfg.climbTaps) {
    p.climb = Math.min(cfg.climbTaps, p.climb + allow(ph + ':t', taps, 12));
    if (p.climb >= cfg.climbTaps) pushEvent(C.events, `🐒 ${nameOf(ph)} 爬上樹頂了！`);
    dirty = true;
  }
  if (shakes > 0 && p.climb >= cfg.climbTaps) {
    const before = p.coconuts;
    p.shakes = Math.min(cfg.coconuts * cfg.shakesPerCoconut, p.shakes + allow(ph + ':s', shakes, 6));
    p.coconuts = Math.min(cfg.coconuts, Math.floor(p.shakes / cfg.shakesPerCoconut));
    if (p.coconuts > before && p.coconuts < cfg.coconuts) {
      pushEvent(C.events, `🥥 ${nameOf(ph)} 搖下第 ${p.coconuts} 顆椰子！`);
    }
    if (p.coconuts >= cfg.coconuts) {
      p.done = true;
      p.finishMs = Date.now() - C.startedAt;
      C.finished += 1;
      p.rank = C.finished;
      if (C.winners.length < cfg.winners) {
        C.winners.push(ph);
        pushEvent(C.events, `🏆 ${nameOf(ph)} 第 ${C.winners.length} 名完成！`);
      }
      if (C.entrants.every((id) => !S.players[id] || C.prog[id]?.done)) C.phase = 'finished';
    }
    dirty = true;
  }
}
function coconutScore(p) {
  const cfg = S.settings.coconut;
  return 0.3 * Math.min(1, p.climb / cfg.climbTaps) +
    0.7 * Math.min(1, p.shakes / (cfg.shakesPerCoconut * cfg.coconuts));
}
function coconutPublic(full) {
  const C = S.coconut;
  const arr = Object.entries(C.prog)
    .filter(([ph]) => S.players[ph])
    .map(([ph, p]) => ({
      ph, name: nameOf(ph), scarf: S.players[ph].scarf, climb: p.climb, coconuts: p.coconuts,
      done: p.done, rank: p.rank, score: coconutScore(p),
    }));
  arr.sort((a, b) => {
    if (a.done !== b.done) return a.done ? -1 : 1;
    if (a.done) return a.rank - b.rank;
    return b.score - a.score;
  });
  const strip = (o) => { const { ph, ...rest } = o; return rest; };
  return {
    ...coconutRoundState(full),
    elapsed: C.startedAt && C.phase !== 'idle' ? Date.now() - C.startedAt : 0,
    top: arr.slice(0, 10).map(strip),
    events: C.events.slice(-6),
    playing: arr.length,
  };
}
function coconutRoundState(full = false) {
  const C = S.coconut;
  const cfg = S.settings.coconut;
  return {
    phase: C.phase,
    msLeft: C.phase === 'countdown' ? msLeft(C.phaseEnd) : 0,
    winners: C.winners.map((ph) => ({
      name: nameOf(ph), scarf: S.players[ph]?.scarf,
      sec: +((C.prog[ph]?.finishMs || 0) / 1000).toFixed(1),
      ...(full ? { employeeId: ph } : {}),
    })),
    cfg: { climbTaps: cfg.climbTaps, coconuts: cfg.coconuts, winners: cfg.winners,
      shakesPerCoconut: cfg.shakesPerCoconut, shakeThreshold: cfg.shakeThreshold, tapFallback: cfg.tapFallback },
  };
}

/* ---------- 對外狀態 ---------- */
function basePublic() {
  return {
    mode: S.mode,
    title: S.settings.title,
    count: Object.keys(S.players).length,
    online: playerSockets.size,
  };
}
function screenState() {
  const names = Object.values(S.players).sort((a, b) => b.joinedAt - a.joinedAt).slice(0, 60)
    .map((p) => ({ name: p.name }));
  return { ...basePublic(), recent: names, coconut: coconutPublic(false) };
}
function playerState() {
  return {
    ...basePublic(),
    coconut: coconutRoundState(),
  };
}
function meState(ph) {
  const p = S.coconut.prog[ph];
  return {
    coconut: p ? { climb: p.climb, shakes: p.shakes, coconuts: p.coconuts, done: p.done, rank: p.rank } : null,
  };
}
function adminState() {
  const players = Object.values(S.players).sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({ ...p, online: playerSockets.has(p.employeeId) }));
  return {
    ...basePublic(), settings: S.settings, players,
    coconut: coconutPublic(true),
  };
}

/* ---------- 伺服器 ---------- */
const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000, maxHttpBufferSize: 1e5 });

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/healthz', (req, res) => res.send('ok'));
app.get('/play', playPreview);
app.get('/qr', async (req, res) => {
  const text = String(req.query.t || '').slice(0, 300);
  if (!text) return res.status(400).end();
  try {
    const png = await QRCode.toBuffer(text, { width: 640, margin: 1, errorCorrectionLevel: 'M',
      color: { dark: '#2a0000', light: '#ffffff' } });
    res.set('Cache-Control', 'public, max-age=3600').type('png').send(png);
  } catch (e) { res.status(500).end(); }
});

const playerSockets = new Map(); // employeeId -> Set(socket.id)
function bind(socket, ph) {
  unbind(socket);
  socket.data.employeeId = ph;
  socket.join('players');
  if (!playerSockets.has(ph)) playerSockets.set(ph, new Set());
  playerSockets.get(ph).add(socket.id);
  socket.emit('pub', playerState());
}
function unbind(socket) {
  const ph = socket.data.employeeId;
  if (!ph) return;
  const set = playerSockets.get(ph);
  if (set) { set.delete(socket.id); if (!set.size) playerSockets.delete(ph); }
  socket.leave('players');
  socket.data.employeeId = null;
}
function emitToPlayer(ph, ev, data) {
  const set = playerSockets.get(ph);
  if (set) for (const id of set) io.to(id).emit(ev, data);
}

io.on('connection', (socket) => {
  socket.emit('pub', playerState());

  socket.on('hello', (msg, cb) => {
    msg = msg || {};
    if (typeof cb !== 'function') cb = () => {};
    if (msg.role === 'screen') { socket.join('screen'); socket.emit('screen', screenState()); return cb({ ok: true }); }
    if (msg.role === 'admin') {
      if (msg.key !== ADMIN_KEY) return cb({ ok: false, msg: '密碼錯誤' });
      socket.data.admin = true;
      socket.join('admin');
      socket.emit('admin', adminState());
      return cb({ ok: true });
    }
    const ph = employeeCode(msg.employeeId);
    if (EMPLOYEE_RE.test(ph) && Object.hasOwn(S.players, ph) && S.players[ph].name === msg.name) { bind(socket, ph); return cb({ ok: true, player: S.players[ph], me: meState(ph) }); }
    return cb({ ok: false });
  });

  socket.on('register', (msg, cb) => {
    if (typeof cb !== 'function') return;
    msg = msg || {};
    const id = employeeCode(msg.employeeId);
    const name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 12);
    if (!EMPLOYEE_RE.test(id)) return cb({ ok: false, msg: '請輸入 1 至 24 碼員編，可使用英數、連字號及底線' });
    if (!name) return cb({ ok: false, msg: '請輸入暱稱' });
    const existing = S.players[id];
    if (existing && existing.name !== name) return cb({ ok: false, msg: '此員編已登錄，請使用原暱稱或聯絡主持人' });
    if (!existing) S.players[id] = { employeeId: id, name, joinedAt: Date.now(), scarf: nextScarf++ };
    dirty = true;
    bind(socket, id);
    cb({ ok: true, player: S.players[id], me: meState(id) });
  });

  socket.on('logout', () => unbind(socket));

  // 手機回報：t=爬樹點擊 s=搖晃（每 150ms 批次送一次）
  socket.on('in', (msg, cb) => {
    const ph = socket.data.employeeId;
    if (!ph || !msg) return;
    const t = clampInt(msg.t, 0, 40, 0);
    const s = clampInt(msg.s, 0, 40, 0);
    if (t || s) coconutInput(ph, t, s);
    const state = meState(ph);
    if (typeof cb === 'function') cb(state);
    const connections = playerSockets.get(ph);
    if (connections?.size > 1) {
      for (const id of connections) if (id !== socket.id) io.to(id).emit('me', state);
    }
  });

  socket.on('admin:cmd', (msg, cb) => {
    if (typeof cb !== 'function') cb = () => {};
    if (!socket.data.admin) return cb({ ok: false, msg: '未登入' });
    try {
      cb(adminCmd(msg || {}) || { ok: true });
    } catch (e) {
      console.error(e);
      cb({ ok: false, msg: e.message });
    }
    io.to('admin').emit('admin', adminState());
  });

  socket.on('disconnect', () => unbind(socket));
});

function adminCmd(m) {
  switch (m.cmd) {
    case 'mode':
      if (!['lobby', 'coconut'].includes(m.mode)) return { ok: false };
      S.mode = m.mode; dirty = true; return;
    case 'coconut:start':
      if (['countdown', 'playing'].includes(S.coconut.phase)) return { ok: false, msg: '請先結束本輪' };
      coconutStart(); return;
    case 'coconut:end':
      if (S.coconut.phase !== 'idle') { S.coconut.phase = 'finished'; dirty = true; }
      return;
    case 'coconut:reset': S.coconut = freshCoconut(); dirty = true; return;
    case 'settings': return saveSettings(m.settings || {});
    case 'player:delete':
      delete S.players[m.employeeId];
      delete S.coconut.prog[m.employeeId];
      emitToPlayer(m.employeeId, 'kicked', {});
      dirty = true; return;
    case 'clearAll':
      for (const ph of Object.keys(S.players)) emitToPlayer(ph, 'kicked', {});
      S.players = {}; nextScarf = 0; S.coconut = freshCoconut(); S.mode = 'lobby';
      dirty = true; return;
    default:
      return { ok: false, msg: '未知指令' };
  }
}

function saveSettings(n) {
  const s = S.settings;
  if (n.coconut && ['countdown', 'playing'].includes(S.coconut.phase)) {
    return { ok: false, msg: '請在開賽前或本輪結束後調整遊戲規則' };
  }
  if (typeof n.title === 'string' && n.title.trim()) s.title = n.title.trim().slice(0, 40);
  if (n.coconut) {
    const c = n.coconut;
    s.coconut.climbTaps = clampInt(c.climbTaps, 30, 200, s.coconut.climbTaps);
    s.coconut.shakesPerCoconut = clampInt(c.shakesPerCoconut, 1, 50, s.coconut.shakesPerCoconut);
    s.coconut.coconuts = clampInt(c.coconuts, 1, 10, s.coconut.coconuts);
    s.coconut.winners = clampInt(c.winners, 1, 10, s.coconut.winners);
    s.coconut.shakeThreshold = clampInt(c.shakeThreshold, 11, 40, s.coconut.shakeThreshold);
    if (typeof c.tapFallback === 'boolean') s.coconut.tapFallback = c.tapFallback;
  }
  dirty = true;
  return { ok: true };
}

/* ---------- 主迴圈 ---------- */
let tickNo = 0;
let lastPlayerUpdate = '';
setInterval(() => {
  const now = Date.now();
  const C = S.coconut;
  if (C.phase === 'countdown' && now >= C.phaseEnd) {
    C.phase = 'playing';
    C.startedAt = now;
    C.entrants = [...playerSockets.keys()];
    dirty = true;
  }
  if (C.phase === 'playing' && now - C.startedAt >= ROUND_TIMEOUT_MS) {
    C.phase = 'finished';
    dirty = true;
  }

  tickNo += 1;
  if (tickNo % 2 === 0 && io.sockets.adapter.rooms.has('screen')) io.to('screen').emit('screen', screenState());
  if (tickNo % 2 === 0 && playerSockets.size) {
    const state = playerState();
    // The countdown continues locally using the deadline from the first update.
    const key = JSON.stringify({ ...state, coconut: { ...state.coconut, msLeft: C.phaseEnd } });
    if (key !== lastPlayerUpdate) {
      lastPlayerUpdate = key;
      io.to('players').emit('pub', state);
    }
  }
  if (tickNo % 50 === 0) {
    for (const ph of playerSockets.keys()) emitToPlayer(ph, 'me', meState(ph));
  }
  if (tickNo % 10 === 0 && io.sockets.adapter.rooms.has('admin')) io.to('admin').emit('admin', adminState());
}, 100);

server.listen(PORT, () => {
  console.log(`尾牙互動競賽伺服器啟動：http://localhost:${PORT}`);
  console.log(`  手機：/    大螢幕：/screen    主持人：/admin`);
});
