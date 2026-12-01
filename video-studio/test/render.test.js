// Renders real files with FFmpeg and checks the results.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildRender, wrapText } from '../server/render.js';
import { probe as probeMedia, run } from '../server/ffmpeg.js';
import { normalizeSpec } from '../public/lib/spec.js';
import { ROOT } from '../server/config.js';
import { tmpDir, makeVideo, makeHdrPhoneVideo, makeTone, makeLogo, probe } from './helpers.js';

const cfg = { ffmpeg: 'ffmpeg', ffprobe: 'ffprobe' };
let dir;
let src;
let silent;
let music;
let logo;

before(async () => {
  dir = tmpDir();
  src = { file: makeVideo(path.join(dir, 'src.mp4')) };
  src.probe = await probeMedia(cfg, src.file);
  silent = { file: makeVideo(path.join(dir, 'silent.mp4'), { audio: false, w: 360, h: 640 }) };
  silent.probe = await probeMedia(cfg, silent.file);
  music = { file: makeTone(path.join(dir, 'music.m4a'), 2) };
  music.probe = await probeMedia(cfg, music.file);
  logo = { file: makeLogo(path.join(dir, 'logo.png')) };
  logo.probe = await probeMedia(cfg, logo.file);
});

async function render(media, specIn, assets = {}, kind = 'export') {
  const work = fs.mkdtempSync(path.join(dir, 'job-'));
  const spec = normalizeSpec(specIn, media.probe.duration);
  const out = path.join(work, 'out.mp4');
  const job = buildRender(spec, media, assets, { kind, output: out });
  fs.copyFileSync(path.join(ROOT, 'assets/fonts/SovaStudioSans-Bold.ttf'), path.join(work, 'font.ttf'));
  for (const f of job.files) fs.writeFileSync(path.join(work, f.name), f.content);
  let progressed = 0;
  await run('ffmpeg', job.args, { cwd: work, duration: job.duration, onProgress: (p) => { progressed = p; } });
  const info = probe(out);
  return { info, job, progressed };
}

const near = (a, b, tol = 0.15) => assert.ok(Math.abs(a - b) <= tol, `expected ${a} ≈ ${b}`);

test('plain export keeps size, length and audio', async () => {
  const { info, job } = await render(src, { export: { resolution: 'source' } });
  assert.equal(info.width, 640);
  assert.equal(info.height, 360);
  near(info.duration, 6);
  assert.ok(info.audio, 'has audio');
  assert.equal(job.width, 640);
});

test('cuts, reorder and speed give the expected length', async () => {
  const { info, progressed } = await render(src, { segments: [{ start: 4, end: 6 }, { start: 0, end: 2 }], speed: 2, export: { resolution: '480' } });
  near(info.duration, 2);
  assert.ok(progressed > 0, 'progress was reported');
});

test('slow motion (0.5x) doubles the length', async () => {
  const { info } = await render(src, { segments: [{ start: 0, end: 1.5 }], speed: 0.5, export: { resolution: '360' } });
  near(info.duration, 3);
});

test('9:16 with every fit, titles, captions, logo, letterbox and fades', async () => {
  for (const fit of ['blur', 'crop', 'pad']) {
    const { info } = await render(src, {
      aspect: '9:16', fit, focusX: 0.2, fadeIn: 0.5, fadeOut: 0.5,
      color: { preset: 'cinematic', letterbox: true, sharpen: true, brightness: 0.1 },
      texts: [{ text: 'Sova Mart দীপাবলি অফার', start: 0, end: 2, position: 'top', size: 'large', color: '#ffcc00', box: false }],
      captions: [{ start: 1, end: 3, text: 'A long caption that has to wrap over more than one line on a narrow vertical video' }],
      logo: { mediaId: 'logo00001', position: 'br', scale: 0.2, opacity: 0.7 },
      export: { resolution: '480' },
    }, { logo });
    assert.equal(info.width, 480, fit);
    assert.equal(info.height, 854, fit);
  }
});

test('every colour preset renders', async () => {
  for (const preset of ['warm', 'cool', 'bw', 'vintage', 'vivid']) {
    const { info } = await render(src, { segments: [{ start: 0, end: 1 }], color: { preset }, export: { resolution: '240' } });
    near(info.duration, 1);
  }
});

test('music with ducking under the original sound', async () => {
  const { info } = await render(src, { music: { mediaId: 'music0001', volume: 0.5, duck: true }, audio: { denoise: true }, export: { resolution: '240' } }, { music });
  near(info.duration, 6);
  assert.ok(info.audio);
});

test('music loops to fill a video that has no sound of its own', async () => {
  const { info } = await render(silent, { music: { mediaId: 'music0001', volume: 1, duck: true }, export: { resolution: '240' } }, { music });
  near(info.duration, 6);
  assert.ok(info.audio, 'music became the soundtrack');
});

test('video without sound and no music has no audio track', async () => {
  const { info } = await render(silent, { export: { resolution: '240' } });
  assert.equal(info.audio, undefined);
});

test('muting the original sound removes the audio track', async () => {
  const { info } = await render(src, { audio: { mute: true }, export: { resolution: '240' } });
  assert.equal(info.audio, undefined);
});

test('rotation and mirroring swap the frame correctly', async () => {
  const { info } = await render(src, { rotate: 90, flipH: true, export: { resolution: 'source' } });
  assert.equal(info.width, 360);
  assert.equal(info.height, 640);
});

test('HDR phone video (HEVC 10-bit HLG, rotated) becomes SDR H.264 in the right orientation', async () => {
  const media = { file: makeHdrPhoneVideo(path.join(dir, 'hdr.mov')) };
  media.probe = await probeMedia(cfg, media.file);
  assert.equal(media.probe.video.hdr, true);
  assert.equal(media.probe.video.rotation === 90 || media.probe.video.rotation === 270, true);
  assert.equal(media.probe.video.displayWidth, 360);
  const { info } = await render(media, { export: { resolution: 'source' } });
  assert.equal(info.video.codec_name, 'h264');
  assert.equal(info.video.pix_fmt, 'yuv420p');
  assert.equal(info.video.color_transfer, 'bt709');
  assert.equal(info.width, 360);
  assert.equal(info.height, 640);
});

test('preview renders are small and fast', async () => {
  const { info } = await render(src, { aspect: '1:1' }, {}, 'preview');
  assert.equal(info.width, 360);
  assert.equal(info.height, 360);
});

test('wrapText wraps by words and limits lines', () => {
  assert.equal(wrapText('one two three four five', 9), 'one two\nthree\nfour five');
  assert.equal(wrapText('a b c d e f g h', 1, 2), 'a\nb …');
});

test('user text never reaches the filter graph', async () => {
  const spec = normalizeSpec({ texts: [{ text: "x';drawtext=text=evil:enable='1", start: 0, end: 1 }] }, 6);
  const job = buildRender(spec, src, {}, { output: 'o.mp4' });
  const graph = job.files.find((f) => f.name === 'graph.txt').content;
  assert.ok(!graph.includes('evil'));
  assert.ok(job.files.some((f) => f.name === 'text0.txt' && f.content.includes('evil')));
});
