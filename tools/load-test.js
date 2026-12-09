'use strict';

const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { setTimeout: pause } = require('node:timers/promises');
const { io } = require('socket.io-client');

const target = process.argv[2] || 'http://127.0.0.1:3180';
const adminKey = process.env.ADMIN_KEY;
const population = 200;
const rules = [
  { climbTaps: 30, shakesPerCoconut: 10, coconuts: 5, winners: 3 },
  { climbTaps: 36, shakesPerCoconut: 10, coconuts: 5, winners: 5 },
  { climbTaps: 32, shakesPerCoconut: 10, coconuts: 5, winners: 3 },
  { climbTaps: 40, shakesPerCoconut: 10, coconuts: 5, winners: 5 },
  { climbTaps: 34, shakesPerCoconut: 10, coconuts: 5, winners: 3 },
  { climbTaps: 30, shakesPerCoconut: 12, coconuts: 5, winners: 5 },
];
const sockets = [];
const drops = [];
const samples = [];
let closing = false;

function connect(label, polling = false) {
  const client = io(target, { forceNew: true, transports: polling ? ['polling'] : ['websocket'], timeout: 12000 });
  sockets.push(client);
  client.on('disconnect', (reason) => {
    if (!closing) drops.push({ label, reason });
  });
  return new Promise((resolve, reject) => {
    client.once('connect', () => resolve(client));
    client.once('connect_error', reject);
  });
}

async function until(check, label, timeout = 15000) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    if (check()) return;
    if (drops.length) throw new Error('斷線 ' + JSON.stringify(drops[0]));
    await pause(25);
  }
  throw new Error('等待逾時 ' + label);
}

async function send(client, event, data, times) {
  const start = performance.now();
  const result = await client.timeout(5000).emitWithAck(event, data).catch((error) => {
    const operation = data.cmd || (data.t ? '爬樹' : data.s ? '搖椰子' : event);
    throw new Error(operation + '：' + error.message, { cause: error });
  });
  if (times) times.push(performance.now() - start);
  return result;
}

const timeStats = (durations) => {
  const sorted = [...durations].sort((a, b) => a - b);
  return { p95: Math.round(sorted[Math.ceil(sorted.length * .95) - 1]), p99: Math.round(sorted[Math.ceil(sorted.length * .99) - 1]),
    max: Math.round(sorted.at(-1)) };
};

async function run() {
  assert.ok(adminKey, '需要設定 ADMIN_KEY');
  const [host, tv] = await Promise.all([connect('主持人'), connect('大螢幕')]);
  let publicScreen;
  tv.on('screen', (state) => { publicScreen = state; });
  assert.equal((await send(host, 'hello', { role: 'admin', key: adminKey })).ok, true);
  assert.equal((await send(tv, 'hello', { role: 'screen' })).ok, true);
  await until(() => publicScreen, '初始大螢幕');
  assert.equal(publicScreen.count, 0, '壓測需要空白測試環境，避免寫入正式名單');
  const startRegistration = performance.now();
  const players = await Promise.all(Array.from({ length: population }, async (_, i) => {
    const name = '測試猴' + String(i + 1).padStart(3, '0');
    const client = await connect(name, i >= population - 2);
    const player = { client, name, state: null };
    client.on('pub', (state) => { player.state = state; });
    const registered = await send(client, 'register', { employeeId: 'LOAD' + (i + 1), name });
    assert.equal(registered.ok, true, name + ' 登錄');
    return player;
  }));
  await until(() => publicScreen.online === population, '大螢幕顯示 200 人');
  console.log(JSON.stringify({ event: 'registered', players: players.length, websocket: 198, polling: 2,
    registrationMs: Math.round(performance.now() - startRegistration) }));

  for (const [index, config] of rules.entries()) {
    const round = index + 1;
    assert.equal((await send(host, 'admin:cmd', { cmd: 'settings', settings: { coconut: config } })).ok, true);
    assert.equal((await send(host, 'admin:cmd', { cmd: 'coconut:start' })).ok, true);
    await until(() => publicScreen.coconut.phase === 'countdown' &&
      players.every((p) => p.state?.coconut.phase === 'countdown'), '全員收到倒數');
    await until(() => publicScreen.coconut.phase === 'playing' &&
      players.every((p) => p.state?.coconut.phase === 'playing'), '全員收到開始');
    assert.equal(publicScreen.online, population);
    for (const [key, value] of Object.entries(config)) assert.equal(publicScreen.coconut.cfg[key], value);
    const durations = [];
    const startedAt = performance.now();
    let latestFinished = 0;
    let maxScreenGapMs = 0;
    let previousScreenAt = performance.now();
    function sampleScreen() {
      const now = performance.now();
      maxScreenGapMs = Math.max(maxScreenGapMs, now - previousScreenAt);
      previousScreenAt = now;
    }
    tv.on('screen', sampleScreen);
    const finished = await Promise.all(players.map(async (player, i) => {
      const { client, name } = player;
      await pause(i % 20 * 4);
      let progress = 0;
      while (progress < config.climbTaps) {
        const t = Math.min(2, config.climbTaps - progress);
        const result = (await send(client, 'in', { t }, durations)).coconut;
        assert.equal(result.climb, progress + t, name + ' 爬樹計數');
        assert.equal(result.coconuts, 0);
        progress = result.climb;
        if (progress < config.climbTaps) await pause(180 + i % 15);
      }
      let state;
      for (let count = 1; count <= config.coconuts * config.shakesPerCoconut; count++) {
        await pause(188 + i % 29);
        state = (await send(client, 'in', { s: 1 }, durations)).coconut;
        assert.equal(state.shakes, count, name + ' 搖晃計數');
        assert.equal(state.coconuts, Math.floor(count / config.shakesPerCoconut), name + ' 椰子落下門檻');
      }
      assert.equal(state.done, true, name + ' 完賽');
      latestFinished = Math.max(latestFinished, performance.now());
      return { name, rank: state.rank };
    }));
    await until(() => publicScreen.coconut.phase === 'finished' &&
      players.every((p) => p.state?.coconut.phase === 'finished'), '手機和大螢幕結算');
    tv.off('screen', sampleScreen);
    assert.equal(new Set(finished.map((p) => p.rank)).size, population);
    assert.equal(publicScreen.coconut.playing, population);
    assert.equal(publicScreen.online, population);
    assert.deepEqual(publicScreen.coconut.winners.map((w) => w.name),
      finished.sort((a,b) => a.rank-b.rank).slice(0, config.winners).map((w) => w.name));
    assert.equal(drops.length, 0);
    const result = { round, settings: config, online: publicScreen.online, completed: finished.length,
      disconnects: drops.length, actions: durations.length, acknowledgementMs: timeStats(durations),
      roundSeconds: +(latestFinished - startedAt).toFixed(0) / 1000,
      maxScreenGapMs: Math.round(maxScreenGapMs),
      allDisplaysFinishedMs: Math.round(performance.now() - latestFinished) };
    samples.push(result);
    console.log(JSON.stringify(result));
  }
  console.log(JSON.stringify({ result: 'PASS', target, rounds: samples.length, disconnects: drops.length,
    completed: samples.reduce((total, r) => total + r.completed, 0),
    acknowledgedBatches: samples.reduce((total, r) => total + r.actions, 0) }));
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  closing = true;
  for (const client of sockets) client.close();
});
