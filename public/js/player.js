/* Amy｜全鋒尾牙互動競賽 */
const $ = (id) => document.getElementById(id);
const show = (id, visible) => $(id).classList.toggle('hidden', !visible);
const say = (id, value) => { if ($(id).textContent !== String(value)) $(id).textContent = value; };
const views = ['vConn', 'vLogin', 'vLobby', 'vCoco'];
const only = (id) => views.forEach((view) => show(view, view === id));
const socket = io({ transports: ['websocket', 'polling'] });
const registrationKey = 'weiya_employee_registration';
const tree = ArcadeArt.climb($('climbCanvas'));
ArcadeArt.portrait($('loginMonkey'), '全鋒');

let pub = null, me = null, mine = null, identified = false;
let ccDeadline = 0, lobbyIdentity;
let gameKey = '', doneAt = 0, renderedWinners = '';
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

let motionOn = false, armed = true, lastShake = 0, testShakes = 0, motionMessage = '';
function onMotion(event) {
  const a = event.accelerationIncludingGravity || event.acceleration;
  if (!a || ![a.x, a.y, a.z].every(Number.isFinite)) return;
  if (!motionOn) {
    motionOn = true;
    motionMessage = '';
    render();
  }
  const magnitude = Math.hypot(a.x, a.y, a.z);
  const threshold = pub?.coconut.cfg.shakeThreshold || 19;
  const now = Date.now();
  if (!armed && magnitude < threshold - 6) armed = true;
  if (armed && magnitude > threshold && now - lastShake > 200) {
    armed = false;
    lastShake = now;
    if (!pub?.coconut.cfg.tapFallback || !withinShake()) doShake();
  }
}

const requiresPermission = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
if (!requiresPermission) window.addEventListener('devicemotion', onMotion);
async function enableMotion() {
  if (!window.isSecureContext || typeof DeviceMotionEvent === 'undefined') {
    motionMessage = '感應不可用。請確認使用安全連線，並用手機瀏覽器開啟。';
  } else {
    try {
      if (requiresPermission && await DeviceMotionEvent.requestPermission() !== 'granted') throw new Error();
      window.addEventListener('devicemotion', onMotion);
      motionMessage = '請握穩手機試搖一下，確認感應有反應。';
    } catch {
      motionMessage = '感應權限尚未開啟。請在瀏覽器允許動作與方向存取。';
    }
  }
  render();
}
['btnPermLobby', 'btnPermCoco', 'btnPermShake'].forEach((id) => $(id).addEventListener('click', enableMotion));
const secLeft = (end) => Math.max(0, Math.ceil((end - Date.now()) / 1000));
const feedback = (duration) => { if (navigator.vibrate) navigator.vibrate(duration); };
function withinShake() {
  return socket.connected && me && pub?.mode === 'coconut' && pub.coconut.phase === 'playing' &&
    climb >= pub.coconut.cfg.climbTaps && !mine?.coconut?.done;
}
function doShake() {
  if (withinShake()) {
    const cfg = pub.coconut.cfg;
    if (shakes >= cfg.coconuts * cfg.shakesPerCoconut) return;
    pending.s++;
    shakes++;
    feedback(15);
    tree.hit();
  } else if (pub?.mode === 'lobby' || pub?.mode === 'coconut' && pub.coconut.phase === 'idle') {
    testShakes++;
  }
  render();
}
$('btnFakeShake').addEventListener('click', () => { if (pub?.coconut.cfg.tapFallback && withinShake()) doShake(); });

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
  only('vLobby');
  const identity = me.name + '|' + me.scarf;
  if (identity !== lobbyIdentity) {
    lobbyIdentity = identity;
    ArcadeArt.portrait($('lobbyMonkey'), identity, me.scarf);
  }
  say('lobbyName', '嗨，' + me.name + '！');
  show('btnPermLobby', !motionOn && !pub.coconut.cfg.tapFallback);
  say('shakeTest', motionHint());
}

function motionHint() {
  if (pub.coconut.cfg.tapFallback) return '目前為點擊測試模式。';
  if (testShakes) return '感應正常｜已偵測 ' + testShakes + ' 次';
  if (motionOn) return '感應已開啟，試著搖一下手機。';
  return motionMessage || '賽前可以先試搖一下手機。';
}

function renderCoco() {
  const { phase, cfg, winners } = pub.coconut;
  const current = mine?.coconut;
  const active = phase === 'playing' || phase === 'finished';
  const progress = active ? Math.min(1, climb / cfg.climbTaps) : 0;
  const fallen = active ? Math.min(cfg.coconuts, Math.floor(shakes / cfg.shakesPerCoconut)) : 0;
  if (current?.done && active) {
    if (!doneAt) doneAt = performance.now();
  } else doneAt = 0;
  const celebrating = doneAt && performance.now() - doneAt < 1250;
  const awaiting = phase === 'idle' || phase === 'countdown';
  const stage = awaiting ? '猴子搖椰子' : progress < 1 ? '第 1 關｜爬樹' : '第 2 關｜搖椰子';
  const identity = me.name;
  const color = ArcadeArt.scarfColor(me.scarf, identity);
  tree.update({ progress, side: progress > 0 && !current?.done ? (climb % 2 ? -1 : 1) : 0,
    total: cfg.coconuts, fallen, color, shown: true, done: !!current?.done, firstPerson: active,
    steps: climb, shakeCount: shakes }, { reset: awaiting });
  $('cOverlay').dataset.phase = current?.done && active ? 'won' : phase;
  say('cStage', stage);
  say('cRemain', '樹上椰子 ' + (cfg.coconuts - fallen) + ' 顆');
  show('cStage', phase !== 'idle');
  show('cRemain', phase !== 'idle');
  $('heightFill').style.height = progress * 100 + '%';
  show('cReady', awaiting);
  show('cClimb', phase === 'playing' && progress < 1);
  show('cShake', phase === 'playing' && progress === 1 && !current?.done);
  show('cOverlay', !celebrating && (awaiting || phase === 'finished' || !!current?.done));
  show('cCountNum', phase === 'countdown');
  show('cMedal', !!current?.done && active && !celebrating);
  show('cOverList', phase === 'finished' && !current?.done && !!winners.length);

  if (awaiting) {
    say('cWinTotal', '取前 ' + cfg.winners + ' 名');
    say('cOverlayTitle', phase === 'idle' ? '猴子搖椰子' : '準備開爬');
    say('cOverlayMsg', phase === 'idle' ? '等待主持人開始' : '先點左鍵，再點右鍵');
    if (phase === 'countdown') say('cCountNum', Math.max(1, secLeft(ccDeadline)));
    show('btnPermCoco', !motionOn && !cfg.tapFallback && phase === 'idle');
    show('cReadyHint', !!motionMessage || motionOn);
    say('cReadyHint', motionHint());
  } else if (current?.done) {
    say('cMedal', '第 ' + current.rank + ' 名');
    say('cOverlayTitle', '椰子全掉了！');
    say('cOverlayMsg', current.rank <= cfg.winners ? '恭喜得獎，請等主持人唱名。' : '挑戰完成！');
  } else if (phase === 'finished') {
    say('cOverlayTitle', '比賽結束');
    say('cOverlayMsg', winners.length ? '本場得獎名單' : '本場尚無完成者');
    const key = JSON.stringify(winners);
    if (key !== renderedWinners) {
      renderedWinners = key;
      $('cOverList').replaceChildren(...winners.map((winner, index) => {
        const row = document.createElement('div');
        row.className = 'hud-box';
        const name = document.createElement('strong');
        name.textContent = '第 ' + (index + 1) + ' 名　' + winner.name;
        const time = document.createElement('span');
        time.textContent = winner.sec + ' 秒';
        row.append(name, time);
        return row;
      }));
    }
  } else if (progress < 1) {
    say('climbTxt', climb + ' / ' + cfg.climbTaps);
    $('padL').classList.toggle('next', climb % 2 === 0);
    $('padR').classList.toggle('next', climb % 2 === 1);
  } else {
    const next = fallen >= cfg.coconuts ? 100 : (shakes % cfg.shakesPerCoconut) / cfg.shakesPerCoconut * 100;
    $('nutMeter').style.width = next + '%';
    $('nextNut').setAttribute('aria-valuenow', Math.round(next));
    say('shakeTxt', '已落下 ' + fallen + '／' + cfg.coconuts + ' 顆');
    say('nutStep', fallen >= cfg.coconuts ? '全部落下' : '本顆進度 ' + (shakes % cfg.shakesPerCoconut) + '／' + cfg.shakesPerCoconut);
    say('shakeTitle', fallen >= cfg.coconuts ? '正在確認成績' : '搖下所有椰子');
    const shakesRule = '每顆椰子搖 ' + cfg.shakesPerCoconut + ' 下。';
    say('shakeHelp', shakesRule + (cfg.tapFallback ? '試玩可用點擊。' : motionMessage || '握穩手機，短促地來回搖。'));
    show('btnPermShake', !motionOn && !cfg.tapFallback);
    show('btnFakeShake', cfg.tapFallback);
    $('btnFakeShake').disabled = fallen >= cfg.coconuts;
  }
}

setInterval(() => { if (pub?.mode !== 'lobby') render(); }, 150);
