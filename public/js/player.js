/* Amy｜全鋒尾牙互動競賽 */
const $ = (id) => document.getElementById(id);
const show = (id, visible) => $(id).classList.toggle('hidden', !visible);
const say = (id, value) => { if ($(id).textContent !== String(value)) $(id).textContent = value; };
const views = ['vConn', 'vLogin', 'vLobby', 'vCoco'];
const only = (id) => views.forEach((view) => show(view, view === id));
const socket = io({ transports: ['websocket', 'polling'] });
const registrationKey = 'weiya_employee_registration';
const tree = ArcadeArt.climb($('climbCanvas'));
const phoneEnding = createAnniversaryEnding($('cAnniversary'));
ArcadeArt.portrait($('loginMonkey'), '全鋒');

let pub = null, me = null, mine = null, identified = false;
let ccDeadline = 0, lobbyIdentity;
let gameKey = '', doneAt = 0, lastDropUntil = 0;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let pending = { t: 0, s: 0 }, flight = null;
let climb = 0, shakes = 0;

function syncProgress() {
  const c = mine?.coconut;
  climb = (c?.climb || 0) + pending.t + (flight?.t || 0);
  shakes = (c?.shakes || 0) + pending.s + (flight?.s || 0);
}

function clearInput() {
  pending = { t: 0, s: 0 };
  flight = null;
  lastDropUntil = 0;
  syncProgress();
}

socket.on('connect', () => {
  let registration = {};
  try { registration = JSON.parse(localStorage.getItem(registrationKey)) || {}; } catch {}
  socket.emit('hello', { role: 'player', ...registration }, (result) => {
    identified = true;
    me = result?.ok ? result.player : null;
    mine = result?.ok ? result.me : null;
    if (!me && registration.employeeId) localStorage.removeItem(registrationKey);
    clearInput();
    render();
  });
});
socket.on('disconnect', () => {
  phoneEnding.update(false);
  identified = false;
  clearInput();
  only('vConn');
  $('loginSubmit').disabled = false;
});
socket.on('pub', (state) => {
  const currentGame = state.mode;
  if (gameKey !== currentGame || state.mode === 'coconut' && state.coconut.phase === 'countdown' && pub?.coconut.phase !== 'countdown') {
    if (mine && state.mode === 'coconut' && state.coconut.phase === 'countdown') mine.coconut = null;
    clearInput();
    doneAt = 0;
    gameKey = currentGame;
  }
  pub = state;
  ccDeadline = Date.now() + state.coconut.msLeft;
  say('title', pub.title);
  render();
});
socket.on('me', (state) => {
  // 批次已送出時，以該批次的回覆更新計數，避免在畫面上重複加算。
  if (flight) return;
  mine = state;
  syncProgress();
  render();
});
socket.on('kicked', () => logout());

function logout() {
  phoneEnding.update(false);
  localStorage.removeItem(registrationKey);
  me = mine = null;
  clearInput();
  socket.emit('logout');
  render();
}

$('loginForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const employeeId = $('fEmployee').value.trim();
  const name = $('fName').value;
  const button = $('loginSubmit');
  button.disabled = true;
  function submitted(error, result) {
    button.disabled = false;
    if (error || !result?.ok) {
      say('loginErr', error ? '連線逾時，請再試一次。' : result?.msg || '登錄失敗，請再試一次。');
      show('loginErr', true);
      return;
    }
    show('loginErr', false);
    localStorage.setItem(registrationKey, JSON.stringify({ employeeId: result.player.employeeId, name: result.player.name }));
    me = result.player;
    mine = result.me;
    clearInput();
    render();
  }
  socket.timeout(4500).emit('register', { employeeId, name }, submitted);
});

setInterval(() => {
  if (!socket.connected || !identified || !me || flight || !(pending.t || pending.s)) return;
  const batch = pending;
  pending = { t: 0, s: 0 };
  flight = batch;
  socket.timeout(3000).emit('in', batch, (_error, result) => {
    if (flight !== batch) return;
    flight = null;
    if (result) mine = result;
    syncProgress();
    render();
  });
}, 150);

const secLeft = (end) => Math.max(0, Math.ceil((end - Date.now()) / 1000));
const feedback = (duration) => { if (navigator.vibrate) navigator.vibrate(duration); };
function withinShake() {
  return socket.connected && me && pub?.mode === 'coconut' && pub.coconut.phase === 'playing' &&
    climb >= pub.coconut.cfg.climbTaps && !mine?.coconut?.done;
}
function doShake() {
  if (!withinShake()) return;
  const cfg = pub.coconut.cfg;
  if (shakes >= cfg.coconuts * cfg.shakesPerCoconut) return;
  pending.s++;
  shakes++;
  if (!reduceMotion.matches && shakes >= cfg.coconuts * cfg.shakesPerCoconut) lastDropUntil = performance.now() + 660;
  feedback(15);
  tree.hit();
  render();
}

function onActionPress(id, act) {
  const button = $(id);
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    act();
  });
  button.addEventListener('click', (event) => { if (event.detail === 0) act(); });
}
function tapSide(side) {
  if (!socket.connected || !me || pub?.mode !== 'coconut' || pub.coconut.phase !== 'playing') return;
  if (climb >= pub.coconut.cfg.climbTaps || side !== (climb % 2 ? 'R' : 'L')) return;
  pending.t++;
  climb++;
  feedback(8);
  renderCoco();
}
onActionPress('btnShake', doShake);
onActionPress('padL', () => tapSide('L'));
onActionPress('padR', () => tapSide('R'));
document.addEventListener('keydown', (event) => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
  if (pub?.mode !== 'coconut' || $('cClimb').classList.contains('hidden')) return;
  const side = { ArrowLeft: 'L', ArrowRight: 'R' }[event.key];
  if (side) { event.preventDefault(); tapSide(side); }
});

function render() {
  if (!socket.connected || !pub || !identified) { only('vConn'); return; }
  say('who', me ? me.name : '');
  if (!me) { only('vLogin'); return; }
  if (pub.mode === 'coconut') { only('vCoco'); renderCoco(); return; }
  phoneEnding.update(false);
  only('vLobby');
  const identity = me.name + '|' + me.scarf;
  if (identity !== lobbyIdentity) {
    lobbyIdentity = identity;
    ArcadeArt.portrait($('lobbyMonkey'), identity, me.scarf);
  }
  say('lobbyName', '嗨，' + me.name + '！');
}

function renderCoco() {
  const { phase, cfg, winners } = pub.coconut;
  const current = mine?.coconut;
  const dropping = performance.now() < lastDropUntil && shakes >= cfg.coconuts * cfg.shakesPerCoconut;
  const finished = phase === 'finished' && !dropping;
  show('phoneGameStage', !finished);
  if (finished) {
    // Use the shared standings even when the last personal input receipt is still in transit.
    const rank = winners.findIndex((winner) => Number.isInteger(me.scarf)
      ? winner.scarf === me.scarf
      : winner.name === me.name) + 1;
    phoneEnding.update(rank === 0);
    $('cTrophy').hidden = rank === 0;
    if (rank) say('cTrophyRank', '第 ' + rank + ' 名');
    for (const id of ['cReady', 'cClimb', 'cShake']) show(id, false);
    return;
  }
  phoneEnding.update(false);
  $('cTrophy').hidden = true;
  const active = phase === 'playing' || dropping;
  const done = !!current?.done && !dropping;
  $('phoneGameStage').classList.toggle('pov-stage', active && !done);
  const progress = active ? Math.min(1, climb / cfg.climbTaps) : 0;
  const fallen = active ? Math.min(cfg.coconuts, Math.floor(shakes / cfg.shakesPerCoconut)) : 0;
  if (done && active) {
    if (!doneAt) doneAt = performance.now();
  } else doneAt = 0;
  const celebrating = doneAt && performance.now() - doneAt < 1250;
  const awaiting = phase === 'idle' || phase === 'countdown';
  let stage = '第 2 關｜搖椰子';
  if (awaiting) stage = '猴子摘椰子';
  else if (progress < 1) stage = progress >= .78 ? '接近樹冠' : '第 1 關｜爬樹';
  const identity = me.name;
  const color = ArcadeArt.scarfColor(me.scarf, identity);
  tree.update({ progress, side: progress > 0 && !done ? (climb % 2 ? -1 : 1) : 0,
    total: cfg.coconuts, fallen, color, shown: true, done, firstPerson: active,
    atCrown: active && progress === 1 }, { reset: awaiting });
  $('cOverlay').dataset.phase = done && active ? 'won' : phase;
  say('cStage', stage);
  say('cRemain', '樹上椰子 ' + (cfg.coconuts - fallen) + ' 顆');
  show('cStage', phase !== 'idle');
  show('cRemain', phase !== 'idle');
  $('heightFill').style.height = progress * 100 + '%';
  show('cReady', awaiting);
  show('cClimb', phase === 'playing' && progress < 1);
  show('cShake', active && progress === 1 && !done);
  show('cOverlay', !celebrating && (awaiting || done));
  show('cCountNum', phase === 'countdown');
  show('cMedal', done && active && !celebrating);

  if (awaiting) {
    say('cWinTotal', '取前 ' + cfg.winners + ' 名');
    say('cOverlayTitle', phase === 'idle' ? '猴子摘椰子' : '準備開爬');
    say('cOverlayMsg', phase === 'idle' ? '等待主持人開始' : '先點左鍵，再點右鍵');
    if (phase === 'countdown') say('cCountNum', Math.max(1, secLeft(ccDeadline)));
  } else if (done) {
    say('cMedal', '第 ' + current.rank + ' 名');
    say('cOverlayTitle', '椰子全掉了！');
    say('cOverlayMsg', current.rank <= cfg.winners ? '恭喜得獎，請等主持人唱名。' : '挑戰完成！');
  } else if (progress < 1) {
    $('padL').classList.toggle('next', climb % 2 === 0);
    $('padR').classList.toggle('next', climb % 2 === 1);
  } else {
    const next = fallen >= cfg.coconuts ? 100 : (shakes % cfg.shakesPerCoconut) / cfg.shakesPerCoconut * 100;
    $('nutMeter').style.width = next + '%';
    $('nextNut').setAttribute('aria-valuenow', Math.round(next));
    const allFallen = fallen >= cfg.coconuts;
    say('shakeTitle', allFallen ? '正在確認成績' : '搖下所有椰子');
    $('btnShake').disabled = allFallen;
  }
}

setInterval(() => { if (pub?.mode !== 'lobby') render(); }, 150);
