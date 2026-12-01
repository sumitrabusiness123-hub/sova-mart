// End-to-end HTTP tests: upload → process → edit → AI/auto → render → download.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { tmpDir, makeVideo, makeLogo, makeTone, probe } from './helpers.js';

let app;
let base;
let dir;
let videoId;
let projectId;

const req = async (method, url, body, headers = {}) => {
  const opts = { method, headers: { ...headers } };
  if (body !== undefined && !(body instanceof Uint8Array)) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  } else if (body) opts.body = body;
  const res = await fetch(base + url, opts);
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, headers: res.headers };
};

const upload = (file, name = path.basename(file)) => req('POST', '/api/media', new Uint8Array(fs.readFileSync(file)), {
  'X-Filename': encodeURIComponent(name),
  'Content-Type': 'application/octet-stream',
});

async function waitFor(fn, timeout = 60000) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 200));
  }
}

before(async () => {
  dir = tmpDir();
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_AUTH_TOKEN;
  delete process.env.ANTHROPIC_PROFILE;
  const cfg = loadConfig({ STUDIO_DATA_DIR: path.join(dir, 'data'), MAX_UPLOAD_MB: '5' });
  app = await createApp(cfg);
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});

after(async () => {
  await app?.close();
});

test('health reports FFmpeg and that AI is off without a key', async () => {
  const { status, data } = await req('GET', '/api/health');
  assert.equal(status, 200);
  assert.equal(data.ffmpeg.ok, true);
  assert.equal(data.ai, false);
});

test('serves the editor page with security headers', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /Sova Video Studio/);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  const lib = await fetch(base + '/lib/spec.js');
  assert.equal(lib.status, 200);
  assert.equal((await fetch(base + '/%2e%2e/server/app.js')).status, 404);
});

test('upload a video with a Bengali file name and wait for processing', async () => {
  const file = makeVideo(path.join(dir, 'clip.mp4'), { d: 6 });
  const { status, data } = await upload(file, 'দোকান ভিডিও.mp4');
  assert.equal(status, 201);
  assert.equal(data.media.kind, 'video');
  assert.equal(data.media.name, 'দোকান ভিডিও.mp4');
  videoId = data.media.id;
  const m = await waitFor(async () => {
    const r = await req('GET', `/api/media/${videoId}`);
    return r.data.media.status !== 'processing' && r.data.media;
  });
  assert.equal(m.status, 'ready', m.error);
  assert.equal(m.hasProxy, true);
  assert.equal(m.hasThumbs, true);
  assert.equal(m.hasWaveform, true);
  assert.ok(m.analysis.silences.length >= 1, 'silence detected');
  const proxy = await req('GET', `/api/media/${videoId}/file/proxy`, undefined, { Range: 'bytes=0-1023' });
  assert.equal(proxy.status, 206);
  assert.equal(proxy.data.length, 1024);
  assert.equal((await req('GET', `/api/media/${videoId}/file/thumbs`)).status, 200);
  assert.equal((await req('GET', `/api/media/${videoId}/file/nope`)).status, 404);
});

test('rejects files that are not media, empty files and files over the limit', async () => {
  const txt = path.join(dir, 'notes.txt');
  fs.writeFileSync(txt, 'hello, this is not a video');
  assert.equal((await upload(txt)).status, 415);
  const empty = path.join(dir, 'empty.mp4');
  fs.writeFileSync(empty, '');
  assert.equal((await upload(empty)).status, 400);
  const big = path.join(dir, 'big.bin');
  fs.writeFileSync(big, Buffer.alloc(6 * 1024 * 1024));
  const r = await upload(big);
  assert.equal(r.status, 413);
  assert.equal(fs.readdirSync(path.join(dir, 'data/media')).length, 1, 'rejected uploads leave no files');
});

test('create a project, auto-edit and save', async () => {
  const created = await req('POST', '/api/projects', { mediaId: videoId });
  assert.equal(created.status, 201);
  projectId = created.data.project.id;
  assert.equal(created.data.project.name, 'দোকান ভিডিও');

  const auto = await req('POST', `/api/projects/${projectId}/auto`, { action: 'silence' });
  assert.equal(auto.status, 200);
  assert.equal(auto.data.spec.segments.length, 2);
  assert.match(auto.data.summary, /Removed 1 pause/);

  const short = await req('POST', `/api/projects/${projectId}/auto`, { action: 'short', maxSeconds: 3 });
  assert.equal(short.data.spec.aspect, '9:16');

  const saved = await req('PUT', `/api/projects/${projectId}`, { name: 'Promo', spec: { ...auto.data.spec, speed: 9, texts: [{ text: 'Hi', start: 0, end: 1 }] } });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.project.name, 'Promo');
  assert.equal(saved.data.project.spec.speed, 4, 'server clamps values');
  const list = await req('GET', '/api/projects');
  assert.equal(list.data.projects.length, 1);
  assert.equal((await req('POST', `/api/projects/${projectId}/auto`, { action: 'explode' })).status, 400);
});

test('AI assistant explains that it needs an API key', async () => {
  const r = await req('POST', `/api/projects/${projectId}/ai`, { instruction: 'make it shorter' });
  assert.equal(r.status, 503);
  assert.match(r.data.error, /ANTHROPIC_API_KEY/);
  assert.equal((await req('POST', `/api/projects/${projectId}/ai`, { instruction: '  ' })).status, 400);
});

test('captions export as .srt', async () => {
  await req('PUT', `/api/projects/${projectId}`, { spec: { segments: [{ start: 0, end: 6 }], captions: [{ start: 0.5, end: 1.5, text: 'নমস্কার' }] } });
  const r = await fetch(`${base}/api/projects/${projectId}/captions.srt`);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /00:00:00,500 --> 00:00:01,500\nনমস্কার/);
});

test('render an export with logo and music, then download it', async () => {
  const logo = (await upload(makeLogo(path.join(dir, 'logo.png')))).data.media;
  const song = (await upload(makeTone(path.join(dir, 'song.m4a')))).data.media;
  assert.equal(logo.kind, 'image');
  assert.equal(song.kind, 'audio');
  await waitFor(async () => {
    const { data } = await req('GET', '/api/media');
    return data.media.every((m) => m.status === 'ready');
  });
  await req('PUT', `/api/projects/${projectId}`, {
    spec: {
      segments: [{ start: 0, end: 2 }, { start: 4, end: 6 }], aspect: '1:1',
      logo: { mediaId: logo.id, position: 'tl', scale: 0.2, opacity: 1 },
      music: { mediaId: song.id, volume: 0.3, duck: true },
      export: { resolution: '480', quality: 'small', filename: 'shop promo' },
    },
  });
  const started = await req('POST', `/api/projects/${projectId}/render`, { kind: 'export' });
  assert.equal(started.status, 202);
  const id = started.data.render.id;
  const r = await waitFor(async () => {
    const { data } = await req('GET', `/api/renders/${id}`);
    return ['done', 'failed', 'canceled'].includes(data.render.status) && data.render;
  });
  assert.equal(r.status, 'done', r.error);
  assert.equal(r.filename, 'shop promo.mp4');
  const dl = await fetch(`${base}/api/renders/${id}/file?download=1`);
  assert.equal(dl.status, 200);
  assert.match(dl.headers.get('content-disposition'), /attachment; filename="shop promo.mp4"/);
  const out = path.join(dir, 'downloaded.mp4');
  fs.writeFileSync(out, Buffer.from(await dl.arrayBuffer()));
  const info = probe(out);
  assert.equal(info.width, 480);
  assert.equal(info.height, 480);
  assert.ok(Math.abs(info.duration - 4) < 0.2, `duration ${info.duration}`);
  assert.ok(info.audio);
});

test('a render can be canceled', async () => {
  // A long 4K job so there is time to cancel it.
  await req('PUT', `/api/projects/${projectId}`, { spec: { speed: 0.25, aspect: '9:16', export: { resolution: '2160', quality: 'high' } } });
  const { data } = await req('POST', `/api/projects/${projectId}/render`, { kind: 'export' });
  const id = data.render.id;
  await waitFor(async () => (await req('GET', `/api/renders/${id}`)).data.render.status === 'running');
  assert.equal((await req('POST', `/api/renders/${id}/cancel`)).status, 200);
  const r = await waitFor(async () => {
    const s = (await req('GET', `/api/renders/${id}`)).data.render;
    return s.status !== 'running' && s;
  });
  assert.equal(r.status, 'canceled');
  assert.equal((await req('GET', `/api/renders/${id}/file`)).status, 404);
  assert.equal((await req('DELETE', `/api/renders/${id}`)).status, 200);
});

test('refuses cross-site writes and unknown ids', async () => {
  const r = await req('POST', `/api/projects/${projectId}/render`, {}, { Origin: 'https://evil.example' });
  assert.equal(r.status, 403);
  assert.equal((await req('GET', '/api/projects/doesnotexist')).status, 404);
  assert.equal((await req('PATCH', '/api/projects')).status, 405);
  assert.equal((await req('POST', '/api/projects', 'x')).status, 400, 'a JSON body that is not an object');
  assert.equal((await req('POST', '/api/projects', { mediaId: 'missing123' })).status, 404);
});

test('deleting the video removes its projects, renders and files', async () => {
  assert.equal((await req('DELETE', `/api/media/${videoId}`)).status, 200);
  assert.equal((await req('GET', `/api/projects/${projectId}`)).status, 404);
  assert.ok(!fs.existsSync(path.join(dir, 'data/media', videoId)));
  const renders = fs.readdirSync(path.join(dir, 'data/renders'));
  assert.equal(renders.length, 0, `left over: ${renders}`);
});
