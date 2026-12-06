/* Amy｜全鋒尾牙互動競賽 */
const $ = (id) => document.getElementById(id);
const show = (id, visible) => $(id).classList.toggle('hidden', !visible);
const say = (id, value) => { if ($(id).textContent !== String(value)) $(id).textContent = value; };
const views = ['vConn', 'vLogin', 'vLobby', 'vCoco', 'vTug', 'vOut'];
const only = (id) => views.forEach((view) => show(view, view === id));
const socket = io({ transports: ['websocket', 'polling'] });
const phoneKey = 'weiya_phone';
const tree = ArcadeArt.climb($('climbCanvas'));
const tugArt = ArcadeArt.arena($('tugCanvas'), true);
ArcadeArt.portrait($('loginMonkey'), '全鋒');

let pub = null, me = null, mine = null, identified = false, eliminated = false;
let ccDeadline = 0, tugDeadline = 0, deptKey, lobbyIdentity;
let gameKey = '', doneAt = 0, renderedWinners = '', joinedError = '';
let pending = { t: 0, s: 0, g: 0 }, flight = null;
let climb = 0, shakes = 0, taps = 0;

function syncProgress() {
  const c = mine?.coconut;
  climb = (c?.climb || 0) + pending.t + (flight?.t || 0);
  shakes = (c?.shakes || 0) + pending.s + (flight?.s || 0);
  taps = (mine?.tug?.taps || 0) + pending.g + (flight?.g || 0);
}

function clearInput() {
  pending = { t: 0, s: 0, g: 0 };
  flight = null;
  syncProgress();
}

socket.on('connect', () => {
  const phone = localStorage.getItem(phoneKey);
  socket.emit('hello', { role: 'player', phone }, (result) => {
    identified = true;
    me = result?.ok ? result.player : null;
    mine = result?.ok ? result.me : null;
    if (!me && phone) localStorage.removeItem(phoneKey);
    clearInput();
    render();
  });
});
socket.on('disconnect', () => {
  identified = false;
  clearInput();
  only('vConn');
  $('loginSubmit').disabled = false;
  $('btnJoin').disabled = false;
});
socket.on('pub', (state) => {
  const currentGame = state.mode === 'coconut' ? 'coconut' : state.mode === 'tug' ? 'tug:' + state.tug.matchNo : 'lobby';
  if (gameKey !== currentGame || state.mode === 'coconut' && state.coconut.phase === 'countdown' && pub?.coconut.phase !== 'countdown') {
    if (mine && state.mode === 'coconut' && state.coconut.phase === 'countdown') mine.coconut = null;
    clearInput();
    doneAt = 0;
    joinedError = '';
    gameKey = currentGame;
  }
  pub = state;
  ccDeadline = Date.now() + state.coconut.msLeft;
  tugDeadline = Date.now() + state.tug.msLeft;
  fillDepts();
  render();
});
socket.on('me', (state) => {
  // 批次已送出時，以該批次的回覆更新計數，避免在畫面上重複加算。
  if (flight) return;
  mine = state;
  syncProgress();
  render();
});
socket.on('tug:out', () => logout(true));
socket.on('kicked', () => logout(false));

function logout(out) {
  localStorage.removeItem(phoneKey);
  me = mine = null;
  eliminated = out;
  clearInput();
  socket.emit('logout');
  render();
}

function fillDepts() {
  say('title', pub.title);
  const key = JSON.stringify(pub.depts);
  if (key === deptKey) return;
  deptKey = key;
  const current = $('fDept').value;
  $('fDept').replaceChildren(new Option('請選擇部門', ''), ...pub.depts.map((name) => new Option(name, name)));
  if (pub.depts.includes(current)) $('fDept').value = current;
}

$('loginForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const phone = $('fPhone').value.replace(/\D/g, '');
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
    localStorage.setItem(phoneKey, phone);
    me = result.player;
    mine = result.me;
    eliminated = false;
    clearInput();
    render();
  }
  socket.timeout(4500).emit('register', { phone, name: $('fName').value, dept: $('fDept').value }, submitted);
});

setInterval(() => {
  if (!socket.connected || !identified || !me || flight || !(pending.t || pending.s || pending.g)) return;
  const batch = pending;
  pending = { t: 0, s: 0, g: 0 };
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
onActionPress('tugPad', () => {
  if (!socket.connected || pub?.mode !== 'tug' || pub.tug.phase !== 'playing' || !mine?.tug.team) return;
  pending.g++;
  say('tMyTaps', '我的點擊 ' + ++taps);
  tugArt.hit(mine.tug.team === pub.tug.challenger?.name ? 1 : 0);
  feedback(8);
});
document.addEventListener('keydown', (event) => {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || /INPUT|SELECT|TEXTAREA/.test(event.target.tagName)) return;
  if (pub?.mode !== 'coconut' || $('cClimb').classList.contains('hidden')) return;
  const side = { ArrowLeft: 'L', ArrowRight: 'R' }[event.key];
  if (side) { event.preventDefault(); tapSide(side); }
});

$('btnJoin').addEventListener('click', () => {
  const button = $('btnJoin');
  button.disabled = true;
  socket.timeout(4500).emit('tug:join', {}, (error, result) => {
    button.disabled = false;
    if (result?.me) mine = result.me;
    joinedError = result?.ok ? '' : error ? '連線逾時，請再試一次。' : result?.msg || '無法加入';
    render();
  });
});

function render() {
  if (!socket.connected || !pub || !identified) { only('vConn'); return; }
  say('who', me ? me.name + '｜' + me.dept : '');
  if (eliminated && !me || pub.mode === 'tug' && mine?.tug?.out) { only('vOut'); return; }
  if (!me) { only('vLogin'); return; }
  if (pub.mode === 'coconut') { only('vCoco'); renderCoco(); return; }
  if (pub.mode === 'tug') { only('vTug'); renderTug(); return; }
  only('vLobby');
  const identity = me.name + '|' + me.dept + '|' + me.scarf;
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
  const identity = me.name + '|' + me.dept;
  const color = ArcadeArt.scarfColor(me.scarf, identity);
  tree.update({ progress, side: progress > 0 && !current?.done ? (climb % 2 ? -1 : 1) : 0,
    total: cfg.coconuts, fallen, color, shown: true, done: !!current?.done }, { reset: awaiting });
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
    say('shakeTxt', fallen + ' / ' + cfg.coconuts);
    say('shakeTitle', fallen >= cfg.coconuts ? '正在確認成績' : '搖下所有椰子');
    say('shakeHelp', cfg.tapFallback ? '測試模式以點擊代替搖晃。' : motionMessage || '握穩手機，短促地來回搖。');
    show('btnPermShake', !motionOn && !cfg.tapFallback);
    show('btnFakeShake', cfg.tapFallback);
    $('btnFakeShake').disabled = fallen >= cfg.coconuts;
  }
}

function renderTug() {
  const T = pub.tug, my = mine?.tug || {};
  const active = T.phase === 'playing', ready = T.phase === 'countdown';
  const joining = T.phase === 'joining';
  const onTeam = !!my.team;
  const eligible = !!my.group && (my.group === T.holder?.name || my.group === T.challenger?.name);
  const left = T.holder, right = T.challenger;
  const mySide = onTeam ? (my.team === right?.name ? 'challenger' : 'holder') : '';
  const seconds = secLeft(tugDeadline);
  const full = eligible && (my.group === T.holder?.name ? T.holder?.size : T.challenger?.size) >= T.cap;
  const victor = ['result', 'champion'].includes(T.phase) && T.lastResult
    ? Number(T.lastResult.winner === T.lastResult.challenger) : null;
  tugArt.update({ pos: T.pos, left: left?.size || 0, right: right?.size || 0, active, gripping: ready, victor });
  $('tDeck').dataset.team = mySide;
  $('tOverlay').dataset.phase = T.phase;
  say('tMatch', T.matchNo ? '拔河｜第 ' + T.matchNo + '／' + T.totalMatches + ' 戰' : '部門拔河擂台賽');
  show('tPlaySec', ready || active || joining);
  say('tPlaySec', seconds + ' 秒');
  show('tScore', active || ready);
  show('tOverlay', !active || !onTeam);
  show('tCountNum', ready && onTeam);
  show('btnJoin', joining && eligible && !onTeam && !full);
  show('joinErr', joining && eligible && !!joinedError && !onTeam && !full);
  if (joinedError) say('joinErr', joinedError);
  show('tugPad', active && onTeam);
  show('tMyTaps', active && onTeam);
  say('tPlayTeam', onTeam ? '我方｜' + my.team : my.group || '部門拔河');
  say('tHelp', active && onTeam ? '連續點擊拉繩，比較兩隊人均點擊數。' : '賽況同步顯示在大電視上。');

  if (active || ready) {
    const scores = [[left, T.avgH], [right, T.avgC]];
    ['tRopeL', 'tRopeR'].forEach((id, index) => {
      const [team, score] = scores[index];
      const box = $(id);
      const label = (onTeam && team?.name === my.team ? '我方｜' : '') + (team?.name || '等待隊伍');
      if (box.dataset.label !== label) {
        box.dataset.label = label;
        const value = document.createElement('b');
        value.className = 'num';
        box.replaceChildren(label, value);
      }
      if (box.lastElementChild.textContent !== String(score)) box.lastElementChild.textContent = score;
    });
    $('tMark').style.left = (50 - T.pos * 45) + '%';
  }

  if (active && onTeam) say('tMyTaps', '我的點擊 ' + taps);
  if (ready && onTeam) {
    say('tCountNum', Math.max(1, seconds));
    say('tInfoTitle', '準備拉繩！');
    say('tInfoTxt', '倒數結束後連續點擊');
  } else if (T.phase === 'champion') {
    say('tInfoTitle', T.champion ? T.champion + ' 奪冠！' : '擂台賽結束');
    say('tInfoTxt', '謝謝大家參與');
  } else if (T.phase === 'result' && T.lastResult) {
    say('tInfoTitle', T.lastResult.winner + ' 獲勝！');
    say('tInfoTxt', T.remaining ? '等待下一組挑戰者上場' : '最後一戰結束');
  } else if (joining && onTeam) {
    say('tInfoTitle', '已加入 ' + my.team);
    say('tInfoTxt', '隊伍已加入 ' + ((mySide === 'challenger' ? right?.size : left?.size) || 0) + '／' + T.cap + ' 人');
  } else if (joining && eligible) {
    say('tInfoTitle', full ? '本場名額已滿' : '輪到你的部門！');
    say('tInfoTxt', full ? '請看大電視幫隊友加油' : '每隊最多 ' + T.cap + ' 人，先按先上');
  } else {
    say('tInfoTitle', T.phase === 'idle' ? '部門拔河擂台賽' : active ? '比賽進行中' : '即將開賽');
    say('tInfoTxt', T.phase === 'idle' ? '等待主持人開始' : '請看大電視幫隊伍加油');
  }
}

setInterval(() => { if (pub?.mode !== 'lobby') render(); }, 150);
