/* Amy｜全鋒尾牙互動競賽 */
const $ = (id) => document.getElementById(id);
const show = (id, visible) => $(id).classList.toggle('hidden', !visible);
const say = (id, value) => { if ($(id).textContent !== String(value)) $(id).textContent = value; };
const scenes = ['sConn', 'sLobby', 'sCoco', 'sTug'];
const only = (id) => scenes.forEach((scene) => show(scene, scene === id));
const socket = io({ transports: ['websocket', 'polling'] });
const sceneArt = ArcadeArt.arena($('arenaCanvas'));
const joinUrl = location.origin + '/';
document.querySelectorAll('.qrimg').forEach((img) => { img.src = '/qr?t=' + encodeURIComponent(joinUrl); });
document.querySelectorAll('.qrurl').forEach((label) => { label.textContent = joinUrl; });

let st = null, deadlineC = 0, deadlineT = 0, overlayKey = '';
const listKeys = new Map();
const seconds = (until) => Math.max(0, Math.ceil((until - Date.now()) / 1000));
const rankLabel = (i) => '第' + '一二三四五六七八九十'[i] + '名';
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function markup(id, key, build) {
  if (listKeys.get(id) === key) return;
  listKeys.set(id, key);
  $(id).innerHTML = build();
}

socket.on('connect', () => socket.emit('hello', { role: 'screen' }));
socket.on('disconnect', () => {
  st = null;
  only('sConn');
  hideOverlays();
  say('screenStatus', '正在重新連線');
});
socket.on('screen', (state) => {
  st = state;
  deadlineC = Date.now() + state.coconut.msLeft;
  deadlineT = Date.now() + state.tug.msLeft;
  render();
});

function hideOverlays() {
  show('oCount', false);
  show('oWin', false);
  overlayKey = '';
}
function render() {
  if (!st) return;
  say('hTitle', st.title);
  say('hCount', st.count);
  say('hOnline', st.online);
  if (st.mode === 'coconut') {
    only('sCoco');
    say('screenStatus', '個人賽｜即時賽況');
    renderCoco();
  } else if (st.mode === 'tug') {
    only('sTug');
    say('screenStatus', '團體賽｜即時賽況');
    renderTug();
  } else {
    only('sLobby');
    say('screenStatus', '大廳｜等待主持人開始');
    markup('chips', JSON.stringify(st.recent), () => st.recent
      .map((p) => `<span class="chip">${esc(p.name)}<small>${esc(p.dept)}</small></span>`).join(''));
    hideOverlays();
  }
}

function countOverlay(title, time) {
  show('oWin', false);
  show('oCount', true);
  say('oCountTitle', title);
  const value = String(Math.max(1, time));
  if ($('oCountNum').textContent !== value) {
    say('oCountNum', value);
    $('oCountNum').classList.remove('flash');
    void $('oCountNum').offsetWidth;
    $('oCountNum').classList.add('flash');
  }
  overlayKey = '';
}

const laneViews = Array.from({ length: 10 }, () => {
  const node = document.createElement('div');
  node.className = 'lane';
  node.innerHTML = '<div class="seed num"></div><div class="avatar-frame"><canvas aria-hidden="true"></canvas></div><div class="lane-info"><div class="lane-name"></div><div class="lane-progress"></div></div>';
  $('lanes').append(node);
  return { node, art: ArcadeArt.climb(node.querySelector('canvas'), true), identity: '',
    seed: node.querySelector('.seed'), name: node.querySelector('.lane-name'), progress: node.querySelector('.lane-progress') };
});

function renderLanes(C) {
  const { cfg, top } = C;
  const seen = new Map();
  const rows = Array.from({ length: 10 }, (_, i) => {
    const p = top[i];
    if (!p) return { identity: 'empty:' + i, p };
    const name = p.name + '|' + p.dept;
    const occurrence = (seen.get(name) || 0) + 1;
    seen.set(name, occurrence);
    const identity = Number.isInteger(p.scarf) ? 'scarf:' + p.scarf : name + '|' + occurrence;
    return { identity, name, p };
  });
  const retained = new Set(rows.map((row) => row.identity));
  const reusable = laneViews.filter((view) => !retained.has(view.identity));
  const current = new Map(laneViews.map((view) => [view.identity, view]));

  rows.forEach(({ identity, name, p }, index) => {
    const view = current.get(identity) || reusable.shift();
    const before = $('lanes').children[index];
    if (before !== view.node) $('lanes').insertBefore(view.node, before || null);
    const reset = view.identity !== identity;
    view.identity = identity;
    const climb = p?.climb || 0;
    const progress = Math.min(1, climb / cfg.climbTaps);
    const color = ArcadeArt.scarfColor(p?.scarf, name);
    view.art.update({ progress, side: climb && !p?.done ? (climb % 2 ? -1 : 1) : 0, total: cfg.coconuts,
      fallen: p?.coconuts || 0, color, shown: !!p, done: !!p?.done }, { reset });
    view.node.classList.toggle('waiting', !p);
    view.node.classList.toggle('rank-first', index === 0 && !!p);
    view.seed.textContent = String(index + 1).padStart(2, '0');
    view.name.textContent = p?.name || '—';
    view.progress.textContent = !p ? '　' : p.done ? '第 ' + p.rank + ' 名' : progress === 1 ? p.coconuts + '／' + cfg.coconuts + ' 顆' : Math.floor(progress * 100) + '%';
  });
}

function renderCoco() {
  const C = st.coconut;
  const phase = C.phase;
  say('cocoInfo', phase === 'idle' ? '參賽者請看手機' : C.playing + ' 人參賽');
  say('cocoTime', phase === 'playing' ? Math.floor(C.elapsed / 1000) + ' 秒' : '');
  say('trackRule', '爬上樹頂，搖下全部 ' + C.cfg.coconuts + ' 顆椰子');
  say('winHeading', C.cfg.winners === 3 ? '前三名' : '前 ' + C.cfg.winners + ' 名');
  show('cJoin', phase === 'idle');
  renderLanes(C);
  markup('winList', JSON.stringify([C.winners, C.cfg.winners]), () =>
    Array.from({ length: Math.min(5, C.cfg.winners) }, (_, index) => {
      const w = C.winners[index];
      return `<div class="win-row"><span class="rank-chip num" data-rank="${index + 1}">${index + 1}</span><strong>${w ? esc(w.name) : '待完成'}</strong><span>${w ? w.sec + ' 秒' : '—'}</span></div>`;
    }).join(''));
  markup('ticker', JSON.stringify(C.events), () => C.events.length ?
    C.events.slice().reverse().map((event) => `<p>${esc(event.replace(/^[🐒🥥🏆]\s*/u, ''))}</p>`).join('') :
    '<p class="muted">等待第一位攀上樹頂。</p>');

  if (phase === 'countdown') { countOverlay('猴子搖椰子｜準備開始', seconds(deadlineC)); return; }
  if (phase !== 'finished') { hideOverlays(); return; }

  const winners = C.winners.slice(0, C.cfg.winners);
  resultOverlay('c:' + JSON.stringify(winners), false, () => {
    if (!winners.length) {
      return '<div class="result-hint">猴子搖椰子</div><h2 class="result-title">比賽結束</h2><p class="result-hint">本場尚無完成者</p>';
    }
    const count = Math.min(5, winners.length);
    const order = count > 3 ? [3, 1, 0, 2, 4] : [1, 0, 2];
    const podium = order.filter((i) => i < count).map((i) => {
      const w = winners[i];
      return `<div class="podium-entry" data-rank="${i + 1}"><canvas class="podium-avatar" aria-hidden="true"></canvas>
        <strong class="podium-name">${esc(w.name)}</strong><span class="podium-info">${esc(w.dept)}｜${w.sec} 秒</span>
        <div class="podium-block">${rankLabel(i)}</div></div>`;
    }).join('');
    const extra = winners.slice(5).map((w, i) => `<span>${rankLabel(i + 5)}　${esc(w.name)}</span>`).join('');
    return `<div class="result-hint">猴子搖椰子</div><h2 class="result-title">得獎名單</h2>
      <div class="podium" data-count="${count}">${podium}</div>
      ${extra ? '<div class="extra-winners">' + extra + '</div>' : ''}${confetti()}`;
  }, () => {
    $('oWin').querySelectorAll('[data-rank] canvas').forEach((canvas) => {
      const w = winners[Number(canvas.parentElement.dataset.rank) - 1];
      ArcadeArt.portrait(canvas, w.name + '|' + w.dept, w.scarf, 'gorilla');
    });
  });
}

function confetti() {
  const colors = ['#ffe18c', '#87e0bb', '#ffa584', '#cab0fa'];
  return Array.from({ length: 27 }, (_, i) => `<i class="confetti" style="left:${i * 3.81}%;background:${colors[i % 4]};--fall-time:${3.8 + i % 4 * .46}s;--fall-delay:${i % 9 / 7}s" aria-hidden="true"></i>`).join('');
}

function resultOverlay(key, isTug, html, after) {
  show('oCount', false);
  show('oWin', true);
  if (overlayKey === key) return;
  overlayKey = key;
  $('oWin').classList.toggle('tug-result', isTug);
  $('oWin').innerHTML = html();
  if (after) after();
}

function fillTeam(prefix, team, cap) {
  if (!team) return;
  say(prefix + 'Name', team.name);
  say(prefix + 'Depts', team.depts.length > 1 || team.depts[0] !== team.name ? team.depts.join('、') : '');
  say(prefix + 'Size', team.size + '／' + cap + ' 人');
  markup(prefix + 'Members', JSON.stringify(team.names), () => team.names.map((n) => `<span class="chip">${esc(n)}</span>`).join(''));
}

function renderTug() {
  const T = st.tug;
  const phase = T.phase;
  const names = [T.holder?.name, T.challenger?.name];
  const joining = phase === 'joining';
  const idle = phase === 'idle';
  say('tugMatch', T.matchNo ? '第 ' + T.matchNo + '／' + T.totalMatches + ' 戰' : '團體賽');
  markup('groups', JSON.stringify([T.groups, T.outGroups, names]), () => T.groups.map((name) =>
    `<span class="chip ${T.outGroups.includes(name) ? 'out' : names.includes(name) ? 'now' : ''}">${esc(name)}</span>`).join(''));
  show('tugJoin', joining);
  show('tugArena', !joining);
  show('tIdle', idle);
  show('aBoard', !idle);
  show('aHistory', !!T.history.length);
  if (joining) {
    hideOverlays();
    fillTeam('jh', T.holder, T.cap);
    fillTeam('jc', T.challenger, T.cap);
    say('jCall', T.matchNo === 1 ? '兩隊請用手機加入' : '請挑戰隊伍加入');
    say('jSec', seconds(deadlineT));
    return;
  }
  sceneArt.update({ pos: T.pos, left: T.holder?.size || 0, right: T.challenger?.size || 0, active: phase === 'playing', gripping: phase === 'countdown' });
  say('aH', T.holder?.name || '');
  say('aC', T.challenger?.name || '');
  say('aAvgH', T.avgH);
  say('aAvgC', T.avgC);
  say('aTime', seconds(deadlineT));
  say('aTimeLabel', phase === 'playing' ? '剩餘秒數' : '開賽倒數');
  say('aHistory', T.history.map((r) => '第 ' + r.matchNo + ' 戰　' + r.winner + ' 勝').join('　｜　'));

  const trophy = '<canvas class="trophy-avatar" aria-hidden="true"></canvas>';
  const paintTrophy = () => ArcadeArt.trophy($('oWin').querySelector('.trophy-avatar'), T.lastResult && T.lastResult.winner === T.lastResult.challenger ? 1 : 0);
  if (phase === 'countdown') {
    countOverlay((names[0] || '') + '　對　' + (names[1] || ''), seconds(deadlineT));
  } else if (phase === 'result' && T.lastResult) {
    const r = T.lastResult;
    resultOverlay('t:' + JSON.stringify(r), true, () => `<div class="result-hint">第 ${r.matchNo} 戰結果</div>
      <h2 class="result-title">${esc(r.winner)} 獲勝</h2>${trophy}
      <p class="result-hint">${r.forfeit ? esc(r.loser) + ' 棄權' : '人均點擊｜' + esc(r.holder) + ' ' + r.avgH + ' 下　／　' + esc(r.challenger) + ' ' + r.avgC + ' 下'}</p>
      <p>${T.remaining ? '下一隊即將挑戰' : '最後一戰結束'}</p>`, paintTrophy);
  } else if (phase === 'champion') {
    resultOverlay('champion:' + T.champion, true, () => `<div class="result-hint">部門拔河擂台賽｜總冠軍</div>
      <h2 class="result-title">${esc(T.champion || '擂台賽結束')}</h2>${trophy}${confetti()}`, paintTrophy);
  } else {
    hideOverlays();
  }
}

setInterval(() => {
  if (!st) return;
  if (st.coconut.phase === 'countdown' && st.mode === 'coconut') countOverlay('猴子搖椰子｜準備開始', seconds(deadlineC));
  if (st.mode !== 'tug') return;
  if (st.tug.phase === 'joining') say('jSec', seconds(deadlineT));
  if (st.tug.phase === 'playing') say('aTime', seconds(deadlineT));
  if (st.tug.phase === 'countdown') countOverlay((st.tug.holder?.name || '') + '　對　' + (st.tug.challenger?.name || ''), seconds(deadlineT));
}, 150);
