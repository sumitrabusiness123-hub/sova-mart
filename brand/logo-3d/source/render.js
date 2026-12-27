const { chromium } = require('playwright');
(async () => {
  const br = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const jobs = JSON.parse(process.argv[2]);
  for (const [name, q, w, h] of jobs) {
    const pg = await br.newPage({ viewport: { width: w, height: h } });
    const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await pg.goto(`http://127.0.0.1:8901/logo.html?${q}&w=${w}&h=${h}`);
    await pg.waitForFunction(() => window.__ready, null, { timeout: 120000 }).catch(() => {});
    await pg.waitForTimeout(300);
    await pg.locator('canvas').screenshot({ path: `out/${name}.png`, omitBackground: true });
    console.log(name, errs.length ? errs : 'ok');
    await pg.close();
  }
  await br.close();
})();
