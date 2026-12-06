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
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'state.json');

const DEFAULT_DEPTS = [
  '業務一部', '業務二部', '車聯網', '財務部', '客服部', '新商機', '產發部',
  '視覺設計部', '策略開發', '秘書', '管理部', '總經理室', '董事長室',
];

function defaultSettings() {
  return {
    title: '全鋒汽車 尾牙互動競賽',
    depts: [...DEFAULT_DEPTS],
    coconut: {
      climbTaps: 20,        // 爬到樹頂要點幾下
      shakesPerCoconut: 10, // 每顆椰子要搖幾下
      coconuts: 5,          // 每棵樹幾顆椰子
      winners: 3,           // 取前幾名
      shakeThreshold: 19,   // 搖晃靈敏度（m/s²，越小越容易）
      tapFallback: false,   // 測試模式：允許用點擊代替搖晃
    },
    tug: {
      teamCap: 10,       // 每隊上場人數上限
      matchSeconds: 30,  // 每戰秒數
      joinSeconds: 40,   // 掃碼加入時間
      resultSeconds: 6,  // 公布結果停留秒數
      groups: DEFAULT_DEPTS.map((d) => ({ name: d, depts: [d] })),
    },
  };
}

function freshCoconut() {
  return { phase: 'idle', phaseEnd: 0, startedAt: 0, prog: {}, winners: [], finished: 0, events: [] };
}
function freshTug() {
  return {
    phase: 'idle', phaseEnd: 0, holder: null, challenger: null, remaining: [],
    matchNo: 0, totalMatches: 0, teams: {}, taps: {}, eliminated: {}, outGroups: [],
    lastResult: null, champion: null, history: [], events: [],
  };
}

const S = {
  settings: defaultSettings(),
  players: {}, // phone -> { phone, name, dept, joinedAt }
  mode: 'lobby',
  coconut: freshCoconut(),
  tug: freshTug(),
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
    const j = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const d = defaultSettings();
    if (j.settings) {
      S.settings = Object.assign(d, j.settings);
      S.settings.coconut = Object.assign(d.coconut, j.settings.coconut || {});
      S.settings.tug = Object.assign(defaultSettings().tug, j.settings.tug || {});
    }
    if (j.players) {
      S.players = j.players;
      restoreScarves();
    }
    if (j.mode) S.mode = j.mode;
    if (j.coconut) S.coconut = Object.assign(freshCoconut(), j.coconut);
    if (j.tug) S.tug = Object.assign(freshTug(), j.tug);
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
load();
setInterval(save, 2000);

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
const deptOf = (ph) => (S.players[ph] ? S.players[ph].dept : '');
const clampInt = (v, lo, hi, def) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};
function msLeft(end) { return Math.max(0, end - Date.now()); }
function pushEvent(list, text) {
  list.push(text);
  if (list.length > 12) list.splice(0, list.length - 12);
}

/* ---------- 椰子樹 ---------- */
function cProg(ph) {
  let p = S.coconut.prog[ph];
  if (!p) { p = { climb: 0, shakes: 0, coconuts: 0, done: false, finishMs: 0, rank: 0 }; S.coconut.prog[ph] = p; }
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
    p.shakes += allow(ph + ':s', shakes, 6);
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
      if (C.winners.length >= cfg.winners) C.phase = 'finished';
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
  const cfg = S.settings.coconut;
  const arr = Object.entries(C.prog)
    .filter(([ph]) => S.players[ph])
    .map(([ph, p]) => ({
      ph, name: nameOf(ph), dept: deptOf(ph), scarf: S.players[ph].scarf, climb: p.climb, coconuts: p.coconuts,
      done: p.done, rank: p.rank, score: coconutScore(p),
    }));
  arr.sort((a, b) => {
    if (a.done !== b.done) return a.done ? -1 : 1;
    if (a.done) return a.rank - b.rank;
    return b.score - a.score;
  });
  const strip = (o) => { const { ph, ...rest } = o; return rest; };
  return {
    phase: C.phase,
    msLeft: msLeft(C.phaseEnd),
    elapsed: C.startedAt && C.phase !== 'idle' ? Date.now() - C.startedAt : 0,
    top: arr.slice(0, 10).map(strip),
    winners: C.winners.map((ph) => ({
      name: nameOf(ph), dept: deptOf(ph), scarf: S.players[ph]?.scarf,
      sec: +((C.prog[ph]?.finishMs || 0) / 1000).toFixed(1),
      ...(full ? { phone: ph } : {}),
    })),
    events: C.events.slice(-6),
    playing: arr.length,
    cfg: { climbTaps: cfg.climbTaps, coconuts: cfg.coconuts, winners: cfg.winners,
      shakesPerCoconut: cfg.shakesPerCoconut, shakeThreshold: cfg.shakeThreshold, tapFallback: cfg.tapFallback },
  };
}

/* ---------- 部門拔河擂台賽 ---------- */
function groupOfDept(dept) {
  return S.settings.tug.groups.find((g) => g.depts.includes(dept)) || null;
}
function groupByName(name) {
  return S.settings.tug.groups.find((g) => g.name === name) || null;
}
function tugStart() {
  const names = S.settings.tug.groups.map((g) => g.name);
  if (names.length < 2) return { ok: false, msg: '至少要兩個部門組別' };
  const T = freshTug();
  shuffle(names);
  T.holder = names.shift();
  T.challenger = names.shift();
  T.remaining = names;
  T.totalMatches = S.settings.tug.groups.length - 1;
  T.matchNo = 1;
  T.teams = { [T.holder]: [], [T.challenger]: [] };
  S.tug = T;
  S.mode = 'tug';
  tugEnterJoining();
  return { ok: true };
}
function tugEnterJoining() {
  const T = S.tug;
  T.phase = 'joining';
  T.phaseEnd = Date.now() + S.settings.tug.joinSeconds * 1000;
  T.taps = {};
  dirty = true;
}
function tugJoin(ph) {
  const T = S.tug;
  const pl = S.players[ph];
  if (!pl) return { ok: false, code: 'login' };
  if (S.mode !== 'tug') return { ok: false, code: 'notTug', msg: '拔河還沒開始' };
  if (T.eliminated[ph]) return { ok: false, code: 'out', msg: '你的部門已淘汰' };
  const g = groupOfDept(pl.dept);
  if (!g) return { ok: false, code: 'noGroup', msg: '你的部門沒有在拔河名單中' };
  if (T.outGroups.includes(g.name)) return { ok: false, code: 'out', msg: '你的部門已淘汰' };
  if (g.name !== T.holder && g.name !== T.challenger) return { ok: false, code: 'wait', msg: '還沒輪到你的部門' };
  const team = T.teams[g.name];
  if (team.includes(ph)) return { ok: true, team: g.name };
  if (T.phase !== 'joining') return { ok: false, code: 'closed', msg: '這一戰已經開始了' };
  if (team.length >= S.settings.tug.teamCap) return { ok: false, code: 'full', msg: '名額已滿，幫隊友加油！' };
  team.push(ph);
  pushEvent(T.events, `${pl.name} 加入 ${g.name}`);
  dirty = true;
  return { ok: true, team: g.name };
}
function tugBeginCountdown() {
  const T = S.tug;
  T.phase = 'countdown';
  T.phaseEnd = Date.now() + 3500;
  T.taps = {};
  dirty = true;
}
function tugBeginPlay() {
  const T = S.tug;
  const hs = T.teams[T.holder].length;
  const cs = T.teams[T.challenger].length;
  if (hs === 0 || cs === 0) {
    // 沒人上場就判棄權；兩邊都沒人時擂主守住
    tugFinish(cs === 0 ? T.holder : T.challenger, true);
    return;
  }
  T.phase = 'playing';
  T.phaseEnd = Date.now() + S.settings.tug.matchSeconds * 1000;
  for (const k of [...buckets.keys()]) if (k.endsWith(':g')) buckets.delete(k);
  dirty = true;
}
function tugInput(ph, n) {
  const T = S.tug;
  if (S.mode !== 'tug' || T.phase !== 'playing') return;
  if (!T.teams[T.holder]?.includes(ph) && !T.teams[T.challenger]?.includes(ph)) return;
  const k = allow(ph + ':g', n, 15);
  if (k > 0) T.taps[ph] = (T.taps[ph] || 0) + k;
}
function tugStats() {
  const T = S.tug;
  const side = (name) => {
    const team = T.teams[name] || [];
    const sum = team.reduce((s, ph) => s + (T.taps[ph] || 0), 0);
    return { size: team.length, sum, avg: team.length ? sum / team.length : 0 };
  };
  const h = side(T.holder);
  const c = side(T.challenger);
  // 繩子位置：放大差距讓畫面有張力，正數＝擂主佔上風（-1 ~ 1）
  const mean = (h.avg + c.avg) / 2;
  const pos = Math.tanh((h.avg - c.avg) / Math.max(3, mean * 0.12));
  return { h, c, pos };
}
function tugFinish(forcedWinner, forfeit) {
  const T = S.tug;
  const st = tugStats();
  const winner = forcedWinner || (st.h.avg >= st.c.avg ? T.holder : T.challenger);
  const loser = winner === T.holder ? T.challenger : T.holder;
  T.lastResult = {
    matchNo: T.matchNo, holder: T.holder, challenger: T.challenger, winner, loser,
    avgH: +st.h.avg.toFixed(1), avgC: +st.c.avg.toFixed(1), forfeit: !!forfeit,
  };
  T.history.push(T.lastResult);
  T.outGroups.push(loser);
  for (const ph of T.teams[loser] || []) {
    T.eliminated[ph] = true;
    emitToPhone(ph, 'tug:out', { group: loser });
  }
  // 沒上場但屬於淘汰組別的人也一起登出
  const lg = groupByName(loser);
  if (lg) {
    for (const ph of Object.keys(S.players)) {
      if (lg.depts.includes(S.players[ph].dept) && !T.eliminated[ph]) {
        T.eliminated[ph] = true;
        emitToPhone(ph, 'tug:out', { group: loser });
      }
    }
  }
  delete T.teams[loser];
  T.holder = winner;
  T.challenger = null;
  T.phase = 'result';
  T.phaseEnd = Date.now() + S.settings.tug.resultSeconds * 1000;
  pushEvent(T.events, `${winner} 擊敗 ${loser}${forfeit ? '（對手棄權）' : ''}`);
  dirty = true;
}
function tugNext() {
  const T = S.tug;
  if (T.remaining.length === 0) {
    T.phase = 'champion';
    T.champion = T.holder;
    dirty = true;
    return;
  }
  T.challenger = T.remaining.shift();
  T.teams[T.challenger] = [];
  T.matchNo += 1;
  tugEnterJoining();
}
function tugPublic() {
  const T = S.tug;
  const st = T.holder && T.challenger ? tugStats() : null;
  const team = (name) => name ? {
    name,
    depts: groupByName(name)?.depts || [],
    names: (T.teams[name] || []).map(nameOf),
    size: (T.teams[name] || []).length,
  } : null;
  return {
    phase: T.phase, msLeft: msLeft(T.phaseEnd), matchNo: T.matchNo, totalMatches: T.totalMatches,
    holder: team(T.holder), challenger: team(T.challenger),
    cap: S.settings.tug.teamCap, matchSeconds: S.settings.tug.matchSeconds,
    avgH: st ? +st.h.avg.toFixed(1) : 0, avgC: st ? +st.c.avg.toFixed(1) : 0, pos: st ? +st.pos.toFixed(3) : 0,
    lastResult: T.lastResult, champion: T.champion, history: T.history,
    remaining: T.remaining.length, outGroups: T.outGroups, events: T.events.slice(-5),
    groups: S.settings.tug.groups.map((g) => g.name),
  };
}

/* ---------- 對外狀態 ---------- */
function basePublic() {
  return {
    mode: S.mode,
    title: S.settings.title,
    depts: S.settings.depts,
    count: Object.keys(S.players).length,
    online: phoneSockets.size,
  };
}
function screenState() {
  const names = Object.values(S.players).sort((a, b) => b.joinedAt - a.joinedAt).slice(0, 60)
    .map((p) => ({ name: p.name, dept: p.dept }));
  return { ...basePublic(), recent: names, coconut: coconutPublic(false), tug: tugPublic() };
}
function playerState() {
  const c = coconutPublic(false);
  return {
    ...basePublic(),
    coconut: { phase: c.phase, msLeft: c.msLeft, winners: c.winners, cfg: c.cfg },
    tug: tugPublic(),
  };
}
function meState(ph) {
  const p = S.coconut.prog[ph];
  const T = S.tug;
  const pl = S.players[ph];
  const g = pl ? groupOfDept(pl.dept) : null;
  let team = null;
  if (T.holder && T.teams[T.holder]?.includes(ph)) team = T.holder;
  if (T.challenger && T.teams[T.challenger]?.includes(ph)) team = T.challenger;
  return {
    coconut: p ? { climb: p.climb, shakes: p.shakes, coconuts: p.coconuts, done: p.done, rank: p.rank } : null,
    tug: {
      group: g ? g.name : null,
      team,
      out: !!T.eliminated[ph] || (g ? T.outGroups.includes(g.name) : false),
      taps: T.taps[ph] || 0,
    },
  };
}
function adminState() {
  const players = Object.values(S.players).sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({ ...p, online: phoneSockets.has(p.phone), out: !!S.tug.eliminated[p.phone] }));
  return {
    ...basePublic(), settings: S.settings, players,
    coconut: coconutPublic(true), tug: tugPublic(),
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

const phoneSockets = new Map(); // phone -> Set(socket.id)
function bind(socket, ph) {
  unbind(socket);
  socket.data.phone = ph;
  socket.join('players');
  if (!phoneSockets.has(ph)) phoneSockets.set(ph, new Set());
  phoneSockets.get(ph).add(socket.id);
}
function unbind(socket) {
  const ph = socket.data.phone;
  if (!ph) return;
  const set = phoneSockets.get(ph);
  if (set) { set.delete(socket.id); if (!set.size) phoneSockets.delete(ph); }
  socket.leave('players');
  socket.data.phone = null;
}
function emitToPhone(ph, ev, data) {
  const set = phoneSockets.get(ph);
  if (set) for (const id of set) io.to(id).emit(ev, data);
}

const PHONE_RE = /^09\d{8}$/;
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
    const ph = String(msg.phone || '');
    if (S.players[ph]) { bind(socket, ph); return cb({ ok: true, player: S.players[ph], me: meState(ph) }); }
    return cb({ ok: false });
  });

  socket.on('register', (msg, cb) => {
    if (typeof cb !== 'function') return;
    msg = msg || {};
    const phone = String(msg.phone || '').replace(/[^\d]/g, '');
    const name = String(msg.name || '').trim().replace(/\s+/g, ' ').slice(0, 12);
    const dept = String(msg.dept || '');
    if (!PHONE_RE.test(phone)) return cb({ ok: false, msg: '請輸入正確的手機號碼（09 開頭共 10 碼）' });
    if (!name) return cb({ ok: false, msg: '請輸入名字' });
    if (!S.settings.depts.includes(dept)) return cb({ ok: false, msg: '請選擇部門' });
    const ex = S.players[phone];
    if (ex) {
      ex.name = name;
      // 拔河進行中不能換部門，避免淘汰後換部門再上場
      if (S.mode !== 'tug' || S.tug.phase === 'idle') ex.dept = dept;
    } else {
      S.players[phone] = { phone, name, dept, joinedAt: Date.now(), scarf: nextScarf++ };
    }
    dirty = true;
    bind(socket, phone);
    cb({ ok: true, player: S.players[phone], me: meState(phone) });
  });

  socket.on('logout', () => unbind(socket));

  // 手機回報：t=爬樹點擊 s=搖晃 g=拔河點擊（每 150ms 批次送一次）
  socket.on('in', (msg, cb) => {
    const ph = socket.data.phone;
    if (!ph || !msg) return;
    const t = clampInt(msg.t, 0, 40, 0);
    const s = clampInt(msg.s, 0, 40, 0);
    const g = clampInt(msg.g, 0, 60, 0);
    if (t || s) coconutInput(ph, t, s);
    if (g) tugInput(ph, g);
    if (typeof cb === 'function') cb(meState(ph));
  });

  socket.on('tug:join', (_m, cb) => {
    const ph = socket.data.phone;
    if (typeof cb !== 'function') return;
    if (!ph) return cb({ ok: false, code: 'login' });
    cb({ ...tugJoin(ph), me: meState(ph) });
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
  const T = S.tug;
  switch (m.cmd) {
    case 'mode':
      if (!['lobby', 'coconut', 'tug'].includes(m.mode)) return { ok: false };
      S.mode = m.mode; dirty = true; return;
    case 'coconut:start': coconutStart(); return;
    case 'coconut:end':
      if (S.coconut.phase !== 'idle') { S.coconut.phase = 'finished'; dirty = true; }
      return;
    case 'coconut:reset': S.coconut = freshCoconut(); dirty = true; return;
    case 'tug:start': return tugStart();
    case 'tug:go':
      if (T.phase === 'joining') tugBeginCountdown();
      return;
    case 'tug:next':
      if (T.phase === 'result') tugNext();
      return;
    case 'tug:skip': // 挑戰者棄權
      if (T.phase === 'joining' || T.phase === 'countdown') tugFinish(T.holder, true);
      return;
    case 'tug:end':
      if (T.phase === 'playing') tugFinish();
      return;
    case 'tug:reset': S.tug = freshTug(); dirty = true; return;
    case 'settings': return saveSettings(m.settings || {});
    case 'player:delete':
      delete S.players[m.phone];
      delete S.coconut.prog[m.phone];
      emitToPhone(m.phone, 'kicked', {});
      dirty = true; return;
    case 'clearAll':
      for (const ph of Object.keys(S.players)) emitToPhone(ph, 'kicked', {});
      S.players = {}; nextScarf = 0; S.coconut = freshCoconut(); S.tug = freshTug(); S.mode = 'lobby';
      dirty = true; return;
    default:
      return { ok: false, msg: '未知指令' };
  }
}

function saveSettings(n) {
  const s = S.settings;
  if (typeof n.title === 'string' && n.title.trim()) s.title = n.title.trim().slice(0, 40);
  if (Array.isArray(n.depts)) {
    const d = [...new Set(n.depts.map((x) => String(x).trim()).filter(Boolean))].slice(0, 60);
    if (d.length) s.depts = d;
  }
  if (n.coconut) {
    const c = n.coconut;
    s.coconut.climbTaps = clampInt(c.climbTaps, 4, 200, s.coconut.climbTaps);
    s.coconut.shakesPerCoconut = clampInt(c.shakesPerCoconut, 1, 100, s.coconut.shakesPerCoconut);
    s.coconut.coconuts = clampInt(c.coconuts, 1, 10, s.coconut.coconuts);
    s.coconut.winners = clampInt(c.winners, 1, 10, s.coconut.winners);
    s.coconut.shakeThreshold = clampInt(c.shakeThreshold, 11, 40, s.coconut.shakeThreshold);
    s.coconut.tapFallback = !!c.tapFallback;
  }
  if (n.tug) {
    const t = n.tug;
    s.tug.teamCap = clampInt(t.teamCap, 1, 100, s.tug.teamCap);
    s.tug.matchSeconds = clampInt(t.matchSeconds, 5, 120, s.tug.matchSeconds);
    s.tug.joinSeconds = clampInt(t.joinSeconds, 5, 180, s.tug.joinSeconds);
    s.tug.resultSeconds = clampInt(t.resultSeconds, 2, 60, s.tug.resultSeconds);
    if (Array.isArray(t.groups)) {
      if (S.tug.phase !== 'idle' && S.tug.phase !== 'champion') {
        dirty = true;
        return { ok: false, msg: '拔河進行中不能修改部門組別（其他設定已儲存）' };
      }
      const seen = new Set();
      const groups = [];
      for (const g of t.groups) {
        const name = String(g.name || '').trim().slice(0, 20);
        const depts = (g.depts || []).map((x) => String(x).trim()).filter((x) => x && !seen.has(x));
        if (!name || !depts.length) continue;
        depts.forEach((x) => seen.add(x));
        groups.push({ name, depts });
      }
      if (groups.length >= 2) s.tug.groups = groups;
      else { dirty = true; return { ok: false, msg: '部門組別至少要兩組（其他設定已儲存）' }; }
    }
  }
  dirty = true;
  return { ok: true };
}

/* ---------- 主迴圈 ---------- */
let tickNo = 0;
setInterval(() => {
  const now = Date.now();
  const C = S.coconut;
  if (C.phase === 'countdown' && now >= C.phaseEnd) { C.phase = 'playing'; C.startedAt = now; dirty = true; }

  const T = S.tug;
  if (S.mode === 'tug' || T.phase !== 'idle') {
    if (T.phase === 'joining' && now >= T.phaseEnd) tugBeginCountdown();
    else if (T.phase === 'countdown' && now >= T.phaseEnd) tugBeginPlay();
    else if (T.phase === 'playing' && now >= T.phaseEnd) tugFinish();
    else if (T.phase === 'result' && now >= T.phaseEnd) tugNext();
  }

  tickNo += 1;
  if (tickNo % 2 === 0) io.to('screen').emit('screen', screenState());
  if (tickNo % 3 === 0) {
    io.to('players').emit('pub', playerState());
  }
  if (tickNo % 5 === 0) {
    for (const ph of phoneSockets.keys()) emitToPhone(ph, 'me', meState(ph));
  }
  if (tickNo % 10 === 0) io.to('admin').emit('admin', adminState());
}, 100);

server.listen(PORT, () => {
  console.log(`尾牙互動競賽伺服器啟動：http://localhost:${PORT}`);
  console.log(`  手機：/    大螢幕：/screen    主持人：/admin`);
});
