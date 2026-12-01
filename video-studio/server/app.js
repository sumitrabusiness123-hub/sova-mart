// Sova Video Studio HTTP application: API routes, uploads, media processing and rendering.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { ROOT } from './config.js';
import { openDb, newId } from './db.js';
import { HttpError, createRouter, readJson, sendJson, streamFile, contentType } from './http.js';
import * as ff from './ffmpeg.js';
import { buildRender } from './render.js';
import { createQueue } from './jobs.js';
import { aiConfigured, aiEdit, AiError } from './ai.js';
import {
  defaultSpec, normalizeSpec, removeSilences, splitAtScenes, smartShort, remapTimed, toSrt, outputDuration, safeFilename,
} from '../public/lib/spec.js';

const BUNDLED_FONT = path.join(ROOT, 'assets', 'fonts', 'SovaStudioSans-Bold.ttf');

const MEDIA_FILES = {
  original: (m) => m.file,
  proxy: (m) => m.proxy,
  thumbs: (m) => m.thumbs,
  poster: (m) => (m.thumbs ? m.thumbs.replace(/thumbs\.jpg$/, 'poster.jpg') : null),
  waveform: (m) => m.waveform,
};

const publicMedia = (m) => m && ({
  id: m.id,
  kind: m.kind,
  name: m.name,
  size: m.size,
  status: m.status,
  error: m.error,
  created_at: m.created_at,
  probe: m.probe,
  analysis: m.analysis,
  hasProxy: Boolean(m.proxy),
  hasThumbs: Boolean(m.thumbs),
  hasWaveform: Boolean(m.waveform),
});

const publicRender = (r) => r && ({
  id: r.id, project_id: r.project_id, kind: r.kind, status: r.status, progress: r.progress,
  filename: r.filename, size: r.size, duration: r.duration, error: r.error, created_at: r.created_at, finished_at: r.finished_at,
});

export async function createApp(cfg) {
  for (const dir of [cfg.dataDir, cfg.mediaDir, cfg.rendersDir, cfg.workDir]) await fsp.mkdir(dir, { recursive: true });
  // Leftover temporary files from an interrupted run.
  for (const entry of await fsp.readdir(cfg.workDir)) await fsp.rm(path.join(cfg.workDir, entry), { recursive: true, force: true });

  const db = openDb(cfg.dbFile);
  const processQueue = createQueue(1);
  const renderQueue = createQueue(cfg.concurrency);
  const fontFile = cfg.font && fs.existsSync(cfg.font) ? cfg.font : BUNDLED_FONT;
  const router = createRouter();

  const mustMedia = (id) => {
    const m = db.getMedia(id);
    if (!m) throw new HttpError(404, 'Media not found');
    return m;
  };
  const mustProject = (id) => {
    const p = db.getProject(id);
    if (!p) throw new HttpError(404, 'Project not found');
    return p;
  };
  const mustRender = (id) => {
    const r = db.getRender(id);
    if (!r) throw new HttpError(404, 'Render not found');
    return r;
  };

  // ---------- media processing (after upload) ----------
  async function processMedia(id, signal) {
    const m = db.getMedia(id);
    if (!m) return;
    const dir = path.join(cfg.mediaDir, id);
    try {
      if (m.kind === 'video') {
        const proxy = path.join(dir, 'proxy.mp4');
        db.updateMedia(id, { error: 'Preparing preview…' });
        await ff.makeProxy(cfg, m.probe, m.file, proxy, {
          signal,
          onProgress: (p) => db.updateMedia(id, { error: `Preparing preview… ${Math.round(p * 100)}%` }),
        });
        db.updateMedia(id, { proxy, error: 'Making thumbnails…' });
        const thumbs = path.join(dir, 'thumbs.jpg');
        await ff.makeThumbStrip(cfg, m.probe, proxy, thumbs);
        await ff.makePoster(cfg, proxy, path.join(dir, 'poster.jpg'), Math.min(1, m.probe.duration / 3));
        db.updateMedia(id, { thumbs });
        const analysis = { silences: [], scenes: [], loudness: null };
        if (m.probe.audio) {
          db.updateMedia(id, { error: 'Analysing audio…' });
          const waveform = path.join(dir, 'waveform.png');
          await ff.makeWaveform(cfg, proxy, waveform);
          db.updateMedia(id, { waveform });
          analysis.silences = await ff.detectSilence(cfg, proxy);
          analysis.loudness = await ff.measureLoudness(cfg, proxy);
        }
        db.updateMedia(id, { error: 'Detecting scenes…' });
        analysis.scenes = await ff.detectScenes(cfg, proxy);
        db.updateMedia(id, { analysis, status: 'ready', error: null });
      } else if (m.kind === 'image') {
        const thumbs = path.join(dir, 'thumbs.jpg');
        await ff.run(cfg.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-i', m.file, '-frames:v', '1', '-vf', 'scale=-2:90', thumbs], { timeoutMs: 60_000 });
        db.updateMedia(id, { thumbs, status: 'ready', error: null });
      } else {
        const waveform = path.join(dir, 'waveform.png');
        await ff.makeWaveform(cfg, m.file, waveform);
        db.updateMedia(id, { waveform, status: 'ready', error: null });
      }
    } catch (err) {
      db.updateMedia(id, { status: 'failed', error: err.code === 'CANCELED' ? 'Canceled' : err.message.slice(0, 1000) });
    }
  }

  // ---------- rendering ----------
  async function runRender(renderId, signal) {
    const r = db.getRender(renderId);
    if (!r || r.status !== 'queued') return;
    const project = db.getProject(r.project_id);
    const media = project && db.getMedia(project.media_id);
    if (!media || media.status !== 'ready') {
      db.finishRender(renderId, { status: 'failed', error: 'The source video is missing or not ready' });
      return;
    }
    const spec = r.spec;
    const assets = {};
    for (const key of ['logo', 'music']) {
      if (!spec[key]) continue;
      const a = db.getMedia(spec[key].mediaId);
      if (!a || a.status !== 'ready') {
        db.finishRender(renderId, { status: 'failed', error: `The ${key} file is missing. Choose it again or remove it.` });
        return;
      }
      if ((key === 'logo' && a.kind !== 'image') || (key === 'music' && !a.probe?.audio)) {
        db.finishRender(renderId, { status: 'failed', error: `The selected ${key} file is not ${key === 'logo' ? 'an image' : 'an audio file'}.` });
        return;
      }
      assets[key] = a;
    }
    const work = path.join(cfg.workDir, renderId);
    const out = path.join(cfg.rendersDir, `${renderId}.mp4`);
    db.updateRender(renderId, { status: 'running', progress: 0 });
    try {
      await fsp.mkdir(work, { recursive: true });
      const job = buildRender(spec, media, assets, { kind: r.kind, output: out, threads: cfg.threads });
      await fsp.copyFile(fontFile, path.join(work, 'font.ttf'));
      for (const f of job.files) await fsp.writeFile(path.join(work, f.name), f.content, 'utf8');
      let lastWrite = 0;
      await ff.run(cfg.ffmpeg, job.args, {
        cwd: work,
        duration: job.duration,
        signal,
        onProgress: (p) => {
          const t = Date.now();
          if (t - lastWrite > 400) { lastWrite = t; db.updateRender(renderId, { progress: Math.round(p * 1000) / 1000 }); }
        },
      });
      const info = await ff.probe(cfg, out);
      if (!info.video || info.duration <= 0) throw new Error('The rendered file is empty');
      const base = spec.export.filename || safeFilename(media.name) || 'video';
      const filename = `${base}${r.kind === 'preview' ? '-preview' : ''}.mp4`;
      const { size } = await fsp.stat(out);
      db.finishRender(renderId, { status: 'done', progress: 1, file: out, filename, size, duration: info.duration });
    } catch (err) {
      await fsp.rm(out, { force: true });
      const canceled = err.code === 'CANCELED';
      db.finishRender(renderId, { status: canceled ? 'canceled' : 'failed', error: canceled ? null : err.message.slice(0, 1000) });
    } finally {
      await fsp.rm(work, { recursive: true, force: true });
    }
  }

  function queueRender(project, kind) {
    const media = mustMedia(project.media_id);
    if (media.status !== 'ready') throw new HttpError(409, 'The video is still being prepared. Try again when it is ready.');
    const spec = normalizeSpec(project.spec, media.probe.duration);
    const id = newId();
    db.insertRender({ id, project_id: project.id, kind, spec });
    renderQueue.add(id, (signal) => runRender(id, signal));
    return db.getRender(id);
  }

  async function removeMediaFiles(m) {
    await fsp.rm(path.join(cfg.mediaDir, m.id), { recursive: true, force: true });
  }
  async function removeProjectFiles(pid) {
    for (const { file } of db.rendersFilesForProject(pid)) await fsp.rm(file, { force: true });
  }

  // ---------- routes ----------
  router.get('/api/health', async () => ({
    ok: true,
    ffmpeg: await ff.checkFfmpeg(cfg),
    ai: aiConfigured(),
    aiModel: cfg.aiModel,
    maxUploadBytes: cfg.maxUploadBytes,
    queue: { processing: processQueue.size, rendering: renderQueue.size },
  }));

  router.get('/api/media', ({ url }) => {
    const kind = url.searchParams.get('kind');
    return { media: db.listMedia(['video', 'image', 'audio'].includes(kind) ? kind : null).map(publicMedia) };
  });

  router.post('/api/media', async ({ req }) => {
    const rawName = req.headers['x-filename'] ? decodeURIComponent(String(req.headers['x-filename'])) : 'upload';
    const name = path.basename(rawName).replace(/[\u0000-\u001f]/g, '').slice(0, 200) || 'upload';
    const ext = (path.extname(name).toLowerCase().match(/^\.[a-z0-9]{1,5}$/) || [''])[0];
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > cfg.maxUploadBytes) throw new HttpError(413, `File is too large (limit ${Math.round(cfg.maxUploadBytes / 1048576)} MB)`);
    const id = newId();
    const dir = path.join(cfg.mediaDir, id);
    await fsp.mkdir(dir, { recursive: true });
    const file = path.join(dir, `original${ext}`);
    let size = 0;
    const limiter = new Transform({
      transform(chunk, _enc, cb) {
        size += chunk.length;
        if (size > cfg.maxUploadBytes) cb(new HttpError(413, `File is too large (limit ${Math.round(cfg.maxUploadBytes / 1048576)} MB)`));
        else cb(null, chunk);
      },
    });
    try {
      await pipeline(req, limiter, fs.createWriteStream(file));
      if (size === 0) throw new HttpError(400, 'The uploaded file is empty');
      let info;
      try { info = await ff.probe(cfg, file); } catch (err) {
        if (err.code === 'FFMPEG_MISSING') throw new HttpError(500, err.message);
        throw new HttpError(415, 'This file is not a video, audio or image file FFmpeg can read');
      }
      let kind;
      if (info.video && info.video.isImage) kind = 'image';
      else if (info.video && info.duration > 0) kind = 'video';
      else if (info.audio) kind = 'audio';
      else throw new HttpError(415, 'No video or audio found in this file');
      db.insertMedia({ id, kind, name, file, size, probe: info, status: 'processing' });
      processQueue.add(id, (signal) => processMedia(id, signal));
      return { status: 201, body: { media: publicMedia(db.getMedia(id)) } };
    } catch (err) {
      await fsp.rm(dir, { recursive: true, force: true });
      if (err.code === 'ERR_STREAM_PREMATURE_CLOSE' || err.code === 'ECONNRESET') throw new HttpError(400, 'Upload was interrupted');
      throw err;
    }
  });

  router.get('/api/media/:id', ({ params }) => ({ media: publicMedia(mustMedia(params.id)) }));

  router.get('/api/media/:id/file/:which', ({ req, res, params, url }) => {
    const m = mustMedia(params.id);
    const get = MEDIA_FILES[params.which];
    const file = get && get(m);
    if (!file) throw new HttpError(404, 'File not available');
    streamFile(req, res, file, {
      download: params.which === 'original' && url.searchParams.get('download') ? m.name : undefined,
      cache: params.which === 'original' ? 'no-store' : 'private, max-age=3600',
    });
    return null;
  });

  router.post('/api/media/:id/retry', ({ params }) => {
    const m = mustMedia(params.id);
    if (m.status !== 'failed') throw new HttpError(409, 'Only failed files can be retried');
    db.updateMedia(m.id, { status: 'processing', error: null });
    processQueue.add(m.id, (signal) => processMedia(m.id, signal));
    return { media: publicMedia(db.getMedia(m.id)) };
  });

  router.delete('/api/media/:id', async ({ params }) => {
    const m = mustMedia(params.id);
    if (m.status === 'processing') processQueue.cancel(m.id);
    for (const p of db.projectsForMedia(m.id)) await removeProjectFiles(p.id);
    db.deleteMedia(m.id);
    await removeMediaFiles(m);
    return { ok: true };
  });

  router.get('/api/projects', () => ({ projects: db.listProjects() }));

  router.post('/api/projects', async ({ req }) => {
    const body = await readJson(req);
    const m = mustMedia(String(body.mediaId || ''));
    if (m.kind !== 'video') throw new HttpError(400, 'Projects are made from a video');
    const id = newId();
    const name = String(body.name || m.name.replace(/\.[^.]+$/, '') || 'Untitled').slice(0, 120);
    const spec = defaultSpec(m.probe.duration);
    spec.export.filename = safeFilename(name);
    db.insertProject({ id, media_id: m.id, name, spec });
    return { status: 201, body: { project: db.getProject(id) } };
  });

  router.get('/api/projects/:id', ({ params }) => {
    const p = mustProject(params.id);
    return { project: p, media: publicMedia(db.getMedia(p.media_id)), renders: db.rendersForProject(p.id).map(publicRender) };
  });

  router.put('/api/projects/:id', async ({ req, params }) => {
    const p = mustProject(params.id);
    const m = mustMedia(p.media_id);
    const body = await readJson(req, 8 * 1024 * 1024);
    const name = body.name !== undefined ? String(body.name).trim().slice(0, 120) || p.name : undefined;
    const spec = body.spec !== undefined ? normalizeSpec(body.spec, m.probe.duration) : undefined;
    db.updateProject(p.id, { name, spec });
    return { project: db.getProject(p.id) };
  });

  router.delete('/api/projects/:id', async ({ params }) => {
    const p = mustProject(params.id);
    for (const r of db.rendersForProject(p.id)) if (r.status === 'queued' || r.status === 'running') renderQueue.cancel(r.id);
    await removeProjectFiles(p.id);
    db.deleteProject(p.id);
    return { ok: true };
  });

  // Automatic edits that run locally on the measured analysis (no API key needed).
  router.post('/api/projects/:id/auto', async ({ req, params }) => {
    const p = mustProject(params.id);
    const m = mustMedia(p.media_id);
    if (m.status !== 'ready') throw new HttpError(409, 'The video is still being analysed');
    const body = await readJson(req);
    const d = m.probe.duration;
    const spec = normalizeSpec(p.spec, d);
    let next;
    let summary;
    switch (body.action) {
      case 'silence': {
        const silences = m.analysis?.silences || [];
        if (!m.probe.audio) throw new HttpError(400, 'This video has no sound to analyse');
        next = { ...spec, segments: removeSilences(spec.segments, silences, { duration: d, pad: Number(body.pad) >= 0 ? Math.min(1, Number(body.pad)) : 0.15 }) };
        next.texts = remapTimed(spec.texts, spec, next);
        next.captions = remapTimed(spec.captions, spec, next);
        const saved = outputDuration(spec) - outputDuration(normalizeSpec(next, d));
        summary = silences.length ? `Removed ${silences.length} pause${silences.length === 1 ? '' : 's'} (${saved.toFixed(1)} s shorter).` : 'No pauses longer than 0.6 s were found.';
        break;
      }
      case 'scenes': {
        const scenes = m.analysis?.scenes || [];
        next = { ...spec, segments: splitAtScenes(spec.segments, scenes) };
        summary = scenes.length ? `Split the timeline at ${scenes.length} shot change${scenes.length === 1 ? '' : 's'}. Delete the clips you do not want.` : 'No shot changes were detected.';
        break;
      }
      case 'short': {
        next = smartShort(spec, m.analysis, d, Math.min(180, Math.max(5, Number(body.maxSeconds) || 60)));
        summary = `Made a vertical 9:16 short, ${outputDuration(next).toFixed(1)} s long, with pauses removed and loudness levelled.`;
        break;
      }
      case 'reset': {
        next = { ...defaultSpec(d), export: spec.export };
        summary = 'Reset the edit to the full original video.';
        break;
      }
      default:
        throw new HttpError(400, 'Unknown automatic edit');
    }
    return { summary, spec: normalizeSpec(next, d) };
  });

  router.post('/api/projects/:id/ai', async ({ req, params }) => {
    const p = mustProject(params.id);
    const m = mustMedia(p.media_id);
    if (m.status !== 'ready') throw new HttpError(409, 'The video is still being analysed');
    const body = await readJson(req);
    const instruction = String(body.instruction || '').trim().slice(0, 2000);
    if (!instruction) throw new HttpError(400, 'Tell the assistant what to do');
    if (!aiConfigured()) throw new HttpError(503, 'The AI assistant is not set up. Set ANTHROPIC_API_KEY and restart the studio (see README).');
    const spec = normalizeSpec(body.spec ?? p.spec, m.probe.duration);
    const uploads = db.listMedia().filter((u) => u.status === 'ready' && (u.kind === 'image' || u.kind === 'audio')).slice(0, 50);
    try {
      return await aiEdit({ instruction, spec, media: m, uploads, model: cfg.aiModel });
    } catch (err) {
      if (err instanceof AiError) throw new HttpError(err.status, err.message);
      throw err;
    }
  });

  router.get('/api/projects/:id/captions.srt', ({ res, params }) => {
    const p = mustProject(params.id);
    const body = toSrt(p.spec.captions || []);
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${(safeFilename(p.name) || 'captions').replace(/[^\x20-\x7e]/g, '_')}.srt"`,
      'Cache-Control': 'no-store',
    });
    res.end(body);
    return null;
  });

  router.post('/api/projects/:id/render', async ({ req, params }) => {
    const p = mustProject(params.id);
    const body = await readJson(req);
    const kind = body.kind === 'preview' ? 'preview' : 'export';
    return { status: 202, body: { render: publicRender(queueRender(p, kind)) } };
  });

  router.get('/api/renders/:id', ({ params }) => ({ render: publicRender(mustRender(params.id)) }));

  router.post('/api/renders/:id/cancel', ({ params }) => {
    const r = mustRender(params.id);
    if (r.status !== 'queued' && r.status !== 'running') throw new HttpError(409, 'This render has already finished');
    const how = renderQueue.cancel(r.id);
    if (how === 'removed' || !how) db.finishRender(r.id, { status: 'canceled' });
    return { ok: true };
  });

  router.delete('/api/renders/:id', async ({ params }) => {
    const r = mustRender(params.id);
    if (r.status === 'queued' || r.status === 'running') renderQueue.cancel(r.id);
    if (r.file) await fsp.rm(r.file, { force: true });
    db.deleteRender(r.id);
    return { ok: true };
  });

  router.get('/api/renders/:id/file', ({ req, res, params, url }) => {
    const r = mustRender(params.id);
    if (r.status !== 'done' || !r.file) throw new HttpError(404, 'This render is not finished');
    streamFile(req, res, r.file, { download: url.searchParams.get('download') ? r.filename : undefined });
    return null;
  });

  // ---------- server ----------
  const expectedAuth = cfg.password ? Buffer.from(`Basic ${Buffer.from(`studio:${cfg.password}`).toString('base64')}`) : null;
  const authorized = (req) => {
    if (!expectedAuth) return true;
    const got = Buffer.from(String(req.headers.authorization || ''));
    return got.length === expectedAuth.length && crypto.timingSafeEqual(got, expectedAuth);
  };

  const securityHeaders = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  };

  async function serveStatic(req, res, pathname) {
    const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
    const file = path.resolve(cfg.publicDir, rel);
    if (!file.startsWith(cfg.publicDir + path.sep)) throw new HttpError(404, 'Not found');
    let stat;
    try { stat = await fsp.stat(file); } catch { throw new HttpError(404, 'Not found'); }
    if (!stat.isFile()) throw new HttpError(404, 'Not found');
    res.writeHead(200, { 'Content-Type': contentType(file), 'Content-Length': stat.size, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    for (const [k, v] of Object.entries(securityHeaders)) res.setHeader(k, v);
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { sendJson(res, 400, { error: 'Bad request' }); return; }
    if (!authorized(req)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Sova Video Studio", charset="UTF-8"', 'Content-Type': 'text/plain' });
      res.end('Login required (user name: studio)');
      return;
    }
    try {
      if (url.pathname.startsWith('/api/')) {
        // Browsers send Origin on cross-site requests; refuse those for state-changing calls.
        if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin) {
          const host = req.headers.host;
          let originHost = '';
          try { originHost = new URL(req.headers.origin).host; } catch { /* invalid origin */ }
          if (originHost !== host) throw new HttpError(403, 'Cross-site request refused');
        }
        const match = router.match(req.method, url.pathname);
        if (!match) throw new HttpError(404, 'Not found');
        if (match.methodNotAllowed) throw new HttpError(405, 'Method not allowed');
        const result = await match.handler({ req, res, params: match.params, url });
        if (result === null || res.headersSent) return;
        if (result && result.status && result.body) sendJson(res, result.status, result.body);
        else sendJson(res, 200, result);
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
      await serveStatic(req, res, url.pathname);
    } catch (err) {
      if (res.headersSent) { res.destroy(); return; }
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      sendJson(res, status, { error: status === 500 ? 'Something went wrong on the server. Check the server log.' : err.message });
    }
  });
  server.requestTimeout = 0; // large uploads can take a long time
  server.headersTimeout = 60_000;

  return {
    server,
    db,
    processQueue,
    renderQueue,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      server.closeAllConnections?.();
      await Promise.all([processQueue.idle(), renderQueue.idle()]);
      db.close();
    },
  };
}
