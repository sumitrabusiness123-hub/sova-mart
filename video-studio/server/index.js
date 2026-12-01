// Entry point: `npm start`.
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { checkFfmpeg } from './ffmpeg.js';
import { aiConfigured } from './ai.js';

const cfg = loadConfig();
const ff = await checkFfmpeg(cfg);
if (!ff.ok) {
  console.error(`\n  FFmpeg is required but could not be started:\n  ${ff.error}\n`);
  console.error('  Windows:  winget install Gyan.FFmpeg   (then open a new terminal)');
  console.error('  macOS:    brew install ffmpeg');
  console.error('  Linux:    sudo apt install ffmpeg\n');
  process.exit(1);
}

const app = await createApp(cfg);
app.server.listen(cfg.port, cfg.host, () => {
  const shown = cfg.host === '0.0.0.0' ? 'localhost' : cfg.host;
  console.log(`Sova Video Studio running at http://${shown}:${cfg.port}`);
  console.log(`  FFmpeg ${ff.version}${ff.zscale ? '' : ' (no zscale: HDR phone videos will not be tone-mapped)'}`);
  console.log(`  Data folder: ${cfg.dataDir}`);
  console.log(`  AI assistant: ${aiConfigured() ? `on (${cfg.aiModel})` : 'off – set ANTHROPIC_API_KEY to enable'}`);
  if (cfg.host !== '127.0.0.1' && cfg.host !== 'localhost' && !cfg.password) {
    console.warn('  Warning: the studio is reachable from other computers without a password. Set STUDIO_PASSWORD.');
  }
});

let closing = false;
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    if (closing) process.exit(1);
    closing = true;
    console.log('\nStopping…');
    app.server.close();
    app.server.closeAllConnections?.();
    app.db.close();
    process.exit(0);
  });
}
