// The edit specification ("spec"): one JSON document that fully describes an edit.
// Shared by the browser editor and the server renderer, so validation and timing maths agree.
//
// Times in `segments` are in SOURCE seconds. Times in `texts` and `captions` are in OUTPUT seconds
// (after cuts and speed), which is what the viewer sees in the rendered video.

export const ASPECTS = ['original', '16:9', '9:16', '1:1', '4:5'];
export const FITS = ['crop', 'pad', 'blur'];
export const PRESETS = ['none', 'cinematic', 'warm', 'cool', 'bw', 'vintage', 'vivid'];
export const RESOLUTIONS = ['source', '2160', '1440', '1080', '720', '480'];
export const QUALITIES = ['high', 'standard', 'small'];
export const FPS = ['source', '24', '25', '30', '50', '60'];
export const TEXT_POSITIONS = ['top', 'center', 'bottom'];
export const TEXT_SIZES = ['small', 'medium', 'large'];
export const LOGO_POSITIONS = ['tl', 'tr', 'bl', 'br', 'center'];

export const MAX_SEGMENTS = 500;
export const MAX_TEXTS = 30;
export const MAX_CAPTIONS = 3000;
export const MIN_SEGMENT = 0.1;

export function defaultSpec(duration = 0) {
  return {
    version: 1,
    segments: duration > 0 ? [{ start: 0, end: round3(duration) }] : [],
    speed: 1,
    rotate: 0,
    flipH: false,
    flipV: false,
    aspect: 'original',
    fit: 'blur',
    focusX: 0.5,
    focusY: 0.5,
    color: { preset: 'none', brightness: 0, contrast: 1, saturation: 1, sharpen: false, letterbox: false },
    fadeIn: 0,
    fadeOut: 0,
    texts: [],
    captions: [],
    captionStyle: { size: 'medium', position: 'bottom', color: '#ffffff', box: true },
    logo: null,
    audio: { volume: 1, mute: false, normalize: true, denoise: false },
    music: null,
    export: { resolution: '1080', quality: 'high', fps: 'source', filename: '' },
  };
}

export const round3 = (n) => Math.round(n * 1000) / 1000;
const clamp = (v, lo, hi, d) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return d;
  return Math.min(hi, Math.max(lo, n));
};
const pick = (v, list, d) => (list.includes(String(v)) ? String(v) : d);
const bool = (v, d = false) => (typeof v === 'boolean' ? v : d);
const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').slice(0, max) : '');
const hex = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : d);
const isId = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{6,40}$/.test(v);

// Returns a clean, safe spec. Unknown fields are dropped; numbers are clamped; times are kept
// inside the source. `duration` is the source duration in seconds.
export function normalizeSpec(input, duration) {
  const d = defaultSpec(duration);
  const s = input && typeof input === 'object' ? input : {};
  const out = { version: 1 };

  const segs = [];
  for (const seg of Array.isArray(s.segments) ? s.segments.slice(0, MAX_SEGMENTS) : []) {
    if (!seg || typeof seg !== 'object') continue;
    const start = round3(clamp(seg.start, 0, duration, 0));
    const end = round3(clamp(seg.end, 0, duration, duration));
    if (end - start >= MIN_SEGMENT - 1e-9) segs.push({ start, end });
  }
  out.segments = segs.length ? segs : d.segments;

  out.speed = round3(clamp(s.speed, 0.25, 4, 1));
  out.rotate = [0, 90, 180, 270].includes(Number(s.rotate)) ? Number(s.rotate) : 0;
  out.flipH = bool(s.flipH);
  out.flipV = bool(s.flipV);
  out.aspect = pick(s.aspect, ASPECTS, d.aspect);
  out.fit = pick(s.fit, FITS, d.fit);
  out.focusX = round3(clamp(s.focusX, 0, 1, 0.5));
  out.focusY = round3(clamp(s.focusY, 0, 1, 0.5));

  const c = s.color && typeof s.color === 'object' ? s.color : {};
  out.color = {
    preset: pick(c.preset, PRESETS, 'none'),
    brightness: round3(clamp(c.brightness, -0.5, 0.5, 0)),
    contrast: round3(clamp(c.contrast, 0.5, 2, 1)),
    saturation: round3(clamp(c.saturation, 0, 3, 1)),
    sharpen: bool(c.sharpen),
    letterbox: bool(c.letterbox),
  };

  const total = outputDuration(out);
  out.fadeIn = round3(clamp(s.fadeIn, 0, Math.min(5, total / 2), 0));
  out.fadeOut = round3(clamp(s.fadeOut, 0, Math.min(5, total / 2), 0));

  out.texts = [];
  for (const t of Array.isArray(s.texts) ? s.texts.slice(0, MAX_TEXTS) : []) {
    if (!t || typeof t !== 'object') continue;
    const text = str(t.text, 300).trim();
    if (!text) continue;
    const start = round3(clamp(t.start, 0, total, 0));
    const end = round3(clamp(t.end, 0, total, total));
    if (end <= start) continue;
    out.texts.push({
      text, start, end,
      position: pick(t.position, TEXT_POSITIONS, 'center'),
      size: pick(t.size, TEXT_SIZES, 'large'),
      color: hex(t.color, '#ffffff'),
      box: bool(t.box, true),
    });
  }

  out.captions = [];
  for (const cap of Array.isArray(s.captions) ? s.captions.slice(0, MAX_CAPTIONS) : []) {
    if (!cap || typeof cap !== 'object') continue;
    const text = str(cap.text, 400).trim();
    if (!text) continue;
    const start = round3(clamp(cap.start, 0, total, 0));
    const end = round3(clamp(cap.end, 0, total, total));
    if (end <= start) continue;
    out.captions.push({ start, end, text });
  }
  out.captions.sort((a, b) => a.start - b.start);
  const cs = s.captionStyle && typeof s.captionStyle === 'object' ? s.captionStyle : {};
  out.captionStyle = {
    size: pick(cs.size, TEXT_SIZES, 'medium'),
    position: pick(cs.position, ['top', 'bottom'], 'bottom'),
    color: hex(cs.color, '#ffffff'),
    box: bool(cs.box, true),
  };

  const l = s.logo;
  out.logo = l && typeof l === 'object' && isId(l.mediaId)
    ? { mediaId: l.mediaId, position: pick(l.position, LOGO_POSITIONS, 'tr'), scale: round3(clamp(l.scale, 0.03, 0.6, 0.15)), opacity: round3(clamp(l.opacity, 0.05, 1, 0.9)) }
    : null;

  const a = s.audio && typeof s.audio === 'object' ? s.audio : {};
  out.audio = {
    volume: round3(clamp(a.volume, 0, 3, 1)),
    mute: bool(a.mute),
    normalize: bool(a.normalize, true),
    denoise: bool(a.denoise),
  };

  const m = s.music;
  out.music = m && typeof m === 'object' && isId(m.mediaId)
    ? { mediaId: m.mediaId, volume: round3(clamp(m.volume, 0, 2, 0.35)), duck: bool(m.duck, true), offset: round3(clamp(m.offset, 0, 36000, 0)) }
    : null;

  const e = s.export && typeof s.export === 'object' ? s.export : {};
  out.export = {
    resolution: pick(e.resolution, RESOLUTIONS, '1080'),
    quality: pick(e.quality, QUALITIES, 'high'),
    fps: pick(e.fps, FPS, 'source'),
    filename: safeFilename(e.filename),
  };
  return out;
}

const RATIOS = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': 4 / 5 };
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

// Output frame size. `srcW/srcH` are the source as displayed (after the phone's rotation flag).
// Original aspect never upscales; a new aspect fills the chosen resolution (short side).
export function outputSize(spec, srcW, srcH, kind = 'export') {
  const rot = spec.rotate === 90 || spec.rotate === 270;
  const w0 = rot ? srcH : srcW;
  const h0 = rot ? srcW : srcH;
  const srcShort = Math.min(w0, h0);
  let short;
  if (kind === 'preview') short = 480;
  else if (spec.export.resolution === 'source') short = srcShort;
  else short = Number(spec.export.resolution);
  const ratio = spec.aspect === 'original' ? w0 / h0 : RATIOS[spec.aspect];
  if (spec.aspect === 'original' || kind === 'preview') short = Math.min(short, srcShort);
  const w = ratio >= 1 ? short * ratio : short;
  const h = ratio >= 1 ? short : short / ratio;
  return { width: even(w), height: even(h), srcW: w0, srcH: h0, ratio };
}

export function safeFilename(name) {
  if (typeof name !== 'string') return '';
  return name.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export const sourceLength = (spec) => spec.segments.reduce((n, s) => n + (s.end - s.start), 0);
export const outputDuration = (spec) => round3(sourceLength(spec) / (spec.speed || 1));

// Source time -> output time. Returns null when that moment was cut out.
export function sourceToOutput(spec, t) {
  let acc = 0;
  for (const s of spec.segments) {
    if (t >= s.start && t <= s.end) return round3((acc + (t - s.start)) / spec.speed);
    acc += s.end - s.start;
  }
  return null;
}

// Output time -> { segment index, source time }.
export function outputToSource(spec, t) {
  let acc = 0;
  const want = t * spec.speed;
  for (let i = 0; i < spec.segments.length; i++) {
    const s = spec.segments[i];
    const len = s.end - s.start;
    if (want <= acc + len + 1e-9) return { index: i, time: round3(s.start + Math.max(0, want - acc)) };
    acc += len;
  }
  const last = spec.segments.length - 1;
  return last >= 0 ? { index: last, time: spec.segments[last].end } : { index: -1, time: 0 };
}

// Splits whichever segment contains source time `t`. Returns a new segment list.
export function splitAt(segments, t) {
  const out = [];
  for (const s of segments) {
    if (t - s.start >= MIN_SEGMENT && s.end - t >= MIN_SEGMENT) {
      out.push({ start: s.start, end: round3(t) }, { start: round3(t), end: s.end });
    } else out.push({ ...s });
  }
  return out;
}

// Removes silent spans from the kept segments. `silences` come from FFmpeg silencedetect.
// `pad` keeps a little room around speech so cuts do not clip words.
export function removeSilences(segments, silences, { pad = 0.15, minKeep = 0.25, duration = Infinity } = {}) {
  const gaps = silences
    .map((s) => ({ start: s.start + pad, end: (s.end ?? duration) - pad }))
    .filter((g) => g.end - g.start > 0.05);
  const out = [];
  for (const seg of segments) {
    let pieces = [{ start: seg.start, end: seg.end }];
    for (const g of gaps) {
      const next = [];
      for (const p of pieces) {
        if (g.end <= p.start || g.start >= p.end) { next.push(p); continue; }
        if (g.start > p.start) next.push({ start: p.start, end: g.start });
        if (g.end < p.end) next.push({ start: g.end, end: p.end });
      }
      pieces = next;
    }
    for (const p of pieces) if (p.end - p.start >= minKeep) out.push({ start: round3(p.start), end: round3(p.end) });
  }
  return out.length ? out : segments.map((s) => ({ ...s }));
}

// Splits segments at every detected shot change.
export function splitAtScenes(segments, scenes) {
  let out = segments.map((s) => ({ ...s }));
  for (const t of scenes) out = splitAt(out, t);
  return out;
}

// Keeps segments from the start until `maxSeconds` of output, trimming the last one.
export function limitDuration(segments, maxSeconds, speed = 1) {
  const budget = maxSeconds * speed;
  const out = [];
  let acc = 0;
  for (const s of segments) {
    const len = s.end - s.start;
    if (acc + len <= budget + 1e-9) { out.push({ ...s }); acc += len; continue; }
    const rest = budget - acc;
    if (rest >= MIN_SEGMENT) out.push({ start: s.start, end: round3(s.start + rest) });
    break;
  }
  return out.length ? out : segments.slice(0, 1).map((s) => ({ start: s.start, end: round3(Math.min(s.end, s.start + budget)) }));
}

// Moves output-timed texts/captions so they stay on the same moments after the cut changes.
export function remapTimed(items, oldSpec, newSpec) {
  const out = [];
  for (const it of items) {
    const a = outputToSource(oldSpec, it.start);
    const b = outputToSource(oldSpec, it.end);
    const ns = sourceToOutput(newSpec, a.time);
    const ne = sourceToOutput(newSpec, b.time);
    if (ns === null && ne === null) continue;
    const start = ns ?? Math.max(0, (ne ?? 0) - (it.end - it.start) / newSpec.speed);
    const end = ne ?? start + (it.end - it.start);
    if (end > start) out.push({ ...it, start: round3(start), end: round3(end) });
  }
  return out;
}

// One-click "Smart Short": vertical 9:16 with a blurred background, silences removed,
// loudness normalised, at most `maxSeconds` long.
export function smartShort(spec, analysis, duration, maxSeconds = 60) {
  const next = structuredClone(spec);
  if (analysis?.silences?.length) next.segments = removeSilences(next.segments, analysis.silences, { duration });
  next.segments = limitDuration(next.segments, maxSeconds, next.speed);
  next.aspect = '9:16';
  next.fit = 'blur';
  next.audio = { ...next.audio, normalize: true };
  next.fadeIn = 0.3;
  next.fadeOut = 0.5;
  next.export = { ...next.export, resolution: '1080', quality: 'high' };
  next.texts = remapTimed(spec.texts, spec, next);
  next.captions = remapTimed(spec.captions, spec, next);
  return normalizeSpec(next, duration);
}

// Parses .srt (and simple .vtt) subtitle files into output-timed captions.
export function parseSrt(text) {
  const out = [];
  const blocks = String(text).replace(/^﻿/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const ts = (h, m, s, ms) => Number(h || 0) * 3600 + Number(m) * 60 + Number(s) + Number((ms || '0').padEnd(3, '0')) / 1000;
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.trim() !== '');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const m = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/.exec(lines[i]);
    if (!m) continue;
    const textLines = lines.slice(i + 1).map((l) => l.replace(/<[^>]+>/g, '').trim()).filter(Boolean);
    if (!textLines.length) continue;
    out.push({ start: round3(ts(m[1], m[2], m[3], m[4])), end: round3(ts(m[5], m[6], m[7], m[8])), text: textLines.join('\n') });
  }
  return out;
}

export function toSrt(captions) {
  const f = (t) => {
    const ms = Math.round(t * 1000);
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
  };
  return captions.map((c, i) => `${i + 1}\n${f(c.start)} --> ${f(c.end)}\n${c.text}\n`).join('\n');
}

export function formatTime(t, withMs = true) {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const sec = withMs ? s.toFixed(2).padStart(5, '0') : String(Math.floor(s)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
