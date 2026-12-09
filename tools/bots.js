/*
 * 模擬參賽者壓力測試
 *   node tools/bots.js [網址] [人數]
 *   例：node tools/bots.js https://你的網址.onrender.com 200
 * 機器人會自動登錄、玩椰子樹。測試完請到控制台「清除所有參賽資料」。
 */
const { io } = require('socket.io-client');
const URL = process.argv[2] || 'http://localhost:3000';
const N = Number(process.argv[3] || 200);
const SUR = '陳林黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周';
const GIV = '志明美玲家豪雅婷俊傑淑芬冠宇怡君建宏佩珊';

let connected = 0, registered = 0, sent = 0;
function bot(i) {
  const employeeId = 'BOT-' + String(i + 1).padStart(4, '0');
  const name = SUR[i % SUR.length] + GIV[(i * 7) % GIV.length] + GIV[(i * 3 + 1) % GIV.length];
  const speed = 0.6 + Math.random() * 0.8; // 每個人手速不同
  const s = io(URL, { transports: ['websocket'], forceNew: true });
  let pub = null, me = null, out = false;
  s.on('connect', () => {
    connected++;
    s.emit('register', { employeeId, name }, (r) => { if (r.ok) { registered++; me = r.me; } });
  });
  s.on('pub', (p) => { pub = p; });
  s.on('me', (m) => { me = m; });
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
    if (msg.t || msg.s) { sent++; s.emit('in', msg, (m) => { me = m; }); }
  }, 150);
}
for (let i = 0; i < N; i++) setTimeout(() => bot(i), i * 15);
setInterval(() => console.log(`連線 ${connected}｜已登錄 ${registered}｜送出 ${sent} 則`), 3000);
