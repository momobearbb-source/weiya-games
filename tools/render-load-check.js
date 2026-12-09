'use strict';
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { setTimeout: pause } = require('node:timers/promises');

const target = process.env.RENDER_EXTERNAL_URL;
if (!target || !/^https:\/\/weiya-load-[a-z0-9-]+\.onrender\.com$/.test(target)) {
  throw new Error('此指令只允許在專用 weiya-load 測試站執行');
}

const folder = mkdtempSync(path.join(tmpdir(), 'weiya-load-'));
const env = { ...process.env, ADMIN_KEY: randomBytes(24).toString('base64url'),
  EMPLOYEE_DATA_FILE: path.join(folder, 'isolated-test.json') };
const service = spawn(process.execPath, ['server.js'], { env, stdio: 'inherit' });
let runner;
function stop() {
  runner?.kill();
  service.kill();
}
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
service.on('exit', () => { runner?.kill(); });

(async () => {
  for (let i = 0; i < 45; i++) {
    await pause(3500);
    try {
      const reply = await fetch(target + '/healthz', { signal: AbortSignal.timeout(3000) });
      if (!reply.ok || (await reply.text()).trim() !== 'ok') continue;
      console.log('WEIYA_CLOUD_TEST_TARGET ' + target);
      runner = spawn(process.execPath, ['tools/load-test.js', target], { env, stdio: 'inherit' });
      runner.on('exit', (code) => console.log('WEIYA_CLOUD_TEST_EXIT ' + code));
      return;
    } catch (error) {
      if (i % 8 === 0) console.log('WEIYA_CLOUD_TEST_WAIT ' + (error.cause?.code || error.name));
    }
  }
  console.error('WEIYA_CLOUD_TEST_EXIT edge URL not ready');
})();
