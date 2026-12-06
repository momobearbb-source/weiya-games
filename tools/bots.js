/*
 * 模擬參賽者壓力測試
 *   node tools/bots.js [網址] [人數]
 *   例：node tools/bots.js https://你的網址.onrender.com 200
 * 機器人會自動登錄、玩椰子樹、加入並參加拔河。測試完請到控制台「清除所有參賽資料」。
 */
const { io } = require('socket.io-client');
const URL = process.argv[2] || 'http://localhost:3000';
const N = Number(process.argv[3] || 200);
const DEPT_WEIGHTS = { 業務一部: 40, 業務二部: 35, 車聯網: 15, 財務部: 12, 客服部: 30, 新商機: 8, 產發部: 10, 視覺設計部: 8, 策略開發: 8, 秘書: 4, 管理部: 15, 總經理室: 6, 董事長室: 4 };
const pool = Object.entries(DEPT_WEIGHTS).flatMap(([d, w]) => Array(w).fill(d));
const SUR = '陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周';
const GIV = '志明美玲家豪雅婷俊傑淑芬冠宇怡君建宏佩珊';

let connected = 0, registered = 0, outs = 0, sent = 0;
function bot(i) {
  const phone = '09' + String(10000000 + i).padStart(8, '0');
  const name = SUR[i % SUR.length] + GIV[(i * 7) % GIV.length] + GIV[(i * 3 + 1) % GIV.length];
  const dept = pool[(i * 37) % pool.length];
  const speed = 0.6 + Math.random() * 0.8; // 每個人手速不同
  const s = io(URL, { transports: ['websocket'], forceNew: true });
  let pub = null, me = null, joinedMatch = '', out = false;
  s.on('connect', () => {
    connected++;
    s.emit('register', { phone, name, dept }, (r) => { if (r.ok) { registered++; me = r.me; } });
  });
  s.on('pub', (p) => {
    pub = p;
    const matchKey = pub.tug.matchNo + (pub.tug.holder ? pub.tug.holder.name : '') + (pub.tug.challenger ? pub.tug.challenger.name : '');
    if (pub.mode === 'tug' && pub.tug.phase === 'joining' && joinedMatch !== matchKey && !out) {
      const groups = [pub.tug.holder && pub.tug.holder.name, pub.tug.challenger && pub.tug.challenger.name];
      if (me && groups.includes(me.tug.group)) {
        joinedMatch = matchKey;
        setTimeout(() => s.emit('tug:join', {}, (r) => { if (r.me) me = r.me; }), Math.random() * 8000);
      }
    }
  });
  s.on('me', (m) => { me = m; });
  s.on('tug:out', () => { out = true; outs++; });
  s.on('kicked', () => { out = true; });
  s.on('disconnect', () => { connected--; });
  setInterval(() => {
    if (!pub || !me) return;
    const msg = {};
    if (pub.mode === 'coconut' && pub.coconut.phase === 'playing') {
      const c = me.coconut || { climb: 0 };
      if (c.climb < pub.coconut.cfg.climbTaps) msg.t = Math.round(1.5 * speed + Math.random());
      else msg.s = Math.random() < 0.7 * speed ? 1 : 0;
    }
    if (pub.mode === 'tug' && pub.tug.phase === 'playing' && me.tug.team) msg.g = Math.round(1.6 * speed + Math.random());
    if (msg.t || msg.s || msg.g) { sent++; s.emit('in', msg, (m) => { me = m; }); }
  }, 150);
}
for (let i = 0; i < N; i++) setTimeout(() => bot(i), i * 15);
setInterval(() => console.log(`連線 ${connected}｜已登錄 ${registered}｜拔河淘汰 ${outs}｜送出 ${sent} 則`), 3000);
