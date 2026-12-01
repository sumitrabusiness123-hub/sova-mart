// `npm run build` / `npm run check`: verifies the app is ready to run.
// The studio has no compile step, so this syntax-checks every file, imports every server
// module, and confirms FFmpeg and the bundled font are available.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadConfig } from '../server/config.js';

let failed = 0;
const ok = (msg) => console.log(`  ✓ ${msg}`);
const bad = (msg) => { failed++; console.error(`  ✗ ${msg}`); };

const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(m?js)$/.test(e.name)) files.push(p);
  }
};
for (const d of ['server', 'public', 'scripts', 'test']) if (fs.existsSync(path.join(ROOT, d))) walk(path.join(ROOT, d));

console.log('Syntax');
for (const f of files) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status === 0) ok(path.relative(ROOT, f));
  else bad(`${path.relative(ROOT, f)}\n${r.stderr}`);
}

console.log('Modules');
for (const f of ['server/app.js', 'server/render.js', 'server/ai.js', 'public/lib/spec.js']) {
  try { await import(path.join(ROOT, f)); ok(f); } catch (err) { bad(`${f}: ${err.message}`); }
}

console.log('Assets');
const font = path.join(ROOT, 'assets/fonts/SovaStudioSans-Bold.ttf');
if (fs.existsSync(font)) ok('bundled font'); else bad('assets/fonts/SovaStudioSans-Bold.ttf is missing');
for (const f of ['index.html', 'app.css', 'app.js', 'icon.svg']) {
  if (fs.existsSync(path.join(ROOT, 'public', f))) ok(`public/${f}`); else bad(`public/${f} is missing`);
}

console.log('FFmpeg');
const cfg = loadConfig();
for (const bin of [cfg.ffmpeg, cfg.ffprobe]) {
  const r = spawnSync(bin, ['-hide_banner', '-version'], { encoding: 'utf8' });
  if (r.status === 0) ok(r.stdout.split('\n')[0]);
  else bad(`${bin} not found – install FFmpeg 6 or newer (see README)`);
}
const filters = spawnSync(cfg.ffmpeg, ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout || '';
for (const f of ['drawtext', 'loudnorm', 'sidechaincompress', 'silencedetect', 'zscale', 'tonemap']) {
  if (new RegExp(`\\s${f}\\s`).test(filters)) ok(`filter ${f}`);
  else (f === 'zscale' || f === 'tonemap' ? console.warn(`  ! filter ${f} missing – HDR phone videos will not be tone-mapped`) : bad(`filter ${f} missing from this FFmpeg build`));
}

if (failed) { console.error(`\n${failed} problem(s) found.`); process.exit(1); }
console.log('\nAll checks passed.');
