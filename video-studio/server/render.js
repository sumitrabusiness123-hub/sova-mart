// Turns an edit spec into one FFmpeg invocation (a filter graph plus encoder settings).
// Text is written to files in the job directory and read by drawtext, so no user text is
// ever placed inside the filter graph itself.
import { outputDuration, outputSize } from '../public/lib/spec.js';
import { toneMapFilter } from './ffmpeg.js';

export { outputSize };
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const f3 = (n) => (Math.round(n * 1000) / 1000).toString();
const CRF = { high: 18, standard: 21, small: 26 };
const PRESET = { high: 'slow', standard: 'medium', small: 'medium' };
const ABR = { high: '256k', standard: '192k', small: '128k' };
const TEXT_SCALE = { small: 0.045, medium: 0.062, large: 0.085 };

const COLOR_PRESETS = {
  none: [],
  cinematic: ['eq=contrast=1.08:saturation=0.88', 'colorbalance=rs=-0.06:bs=0.08:rh=0.08:gh=0.02:bh=-0.07', 'vignette=PI/5'],
  warm: ['colorbalance=rs=0.08:gs=0.02:bs=-0.08:rm=0.05:bm=-0.05', 'eq=saturation=1.1'],
  cool: ['colorbalance=rs=-0.06:bs=0.08:rm=-0.04:bm=0.06'],
  bw: ['hue=s=0', 'eq=contrast=1.12'],
  vintage: ['curves=preset=vintage', 'vignette=PI/4'],
  vivid: ['eq=saturation=1.35:contrast=1.05'],
};

// Wraps caption text to fit the frame width, at most `maxLines` lines.
export function wrapText(text, maxChars, maxLines = 3) {
  const out = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (!line) line = word;
      else if ((line + ' ' + word).length <= maxChars) line += ' ' + word;
      else { out.push(line); line = word; }
      while (line.length > maxChars * 1.4) { out.push(line.slice(0, maxChars)); line = line.slice(maxChars); }
    }
    if (line) out.push(line);
  }
  if (out.length > maxLines) {
    const kept = out.slice(0, maxLines);
    kept[maxLines - 1] += ' …';
    return kept.join('\n');
  }
  return out.join('\n');
}

const fontColor = (hex) => `0x${hex.slice(1)}`;

function drawText({ file, size, color, box, yExpr, start, end, W, H }) {
  const fontsize = Math.round(Math.min(W, H) * TEXT_SCALE[size]);
  const parts = [
    'drawtext=fontfile=font.ttf',
    `textfile=${file}`,
    'expansion=none',
    `fontsize=${fontsize}`,
    `fontcolor=${fontColor(color)}`,
    `line_spacing=${Math.round(fontsize * 0.25)}`,
    'text_align=C',
    'x=(w-text_w)/2',
    `y=${yExpr(fontsize)}`,
    `borderw=${box ? 0 : Math.max(1, Math.round(fontsize / 14))}`,
    'bordercolor=0x000000@0.85',
  ];
  if (box) parts.push('box=1', 'boxcolor=0x000000@0.55', `boxborderw=${Math.round(fontsize * 0.35)}`);
  if (start !== undefined) parts.push(`enable='between(t\\,${f3(start)}\\,${f3(end)})'`);
  return parts.join(':');
}

const yFor = (position, H) => (fs) => {
  if (position === 'top') return `${Math.round(H * 0.08)}`;
  if (position === 'center') return '(h-text_h)/2';
  return `h-text_h-${Math.round(H * 0.1)}`;
};

function logoXY(pos, m) {
  switch (pos) {
    case 'tl': return [`${m}`, `${m}`];
    case 'tr': return [`W-w-${m}`, `${m}`];
    case 'bl': return [`${m}`, `H-h-${m}`];
    case 'br': return [`W-w-${m}`, `H-h-${m}`];
    default: return ['(W-w)/2', '(H-h)/2'];
  }
}

function atempoChain(speed) {
  const out = [];
  let s = speed;
  while (s > 2) { out.push('atempo=2'); s /= 2; }
  while (s < 0.5) { out.push('atempo=0.5'); s /= 0.5; }
  if (Math.abs(s - 1) > 1e-6) out.push(`atempo=${f3(s)}`);
  return out;
}

/**
 * Builds the render job.
 * @param spec      normalised edit spec
 * @param media     { file, probe } for the main video
 * @param assets    { logo?: {file, probe}, music?: {file, probe} }
 * @param opts      { kind: 'preview'|'export', output: 'out.mp4' }
 * @returns { args, files: [{name, content}], duration, width, height }
 */
export function buildRender(spec, media, assets = {}, { kind = 'export', output = 'out.mp4', threads = 0 } = {}) {
  const info = media.probe;
  if (!info?.video) throw new Error('This file has no video stream');
  const preview = kind === 'preview';
  const duration = outputDuration(spec);
  const { width: W, height: H, srcW, srcH } = outputSize(spec, info.video.displayWidth, info.video.displayHeight, kind);
  const files = [];
  const chains = [];
  const inputs = ['-i', media.file];
  let nextInput = 1;

  const hasVoice = Boolean(info.audio) && !spec.audio.mute && spec.audio.volume > 0;
  const n = spec.segments.length;

  // 1. Source video: HDR tone-map, preview downscale, then one trim per kept segment.
  const pre = [toneMapFilter(info.video)];
  if (preview) pre.push(srcW >= srcH ? 'scale=-2:min(540\\,ih)' : 'scale=min(540\\,iw):-2');
  pre.push('setsar=1');
  const vSplit = n > 1 ? `,split=${n}${spec.segments.map((_, i) => `[vs${i}]`).join('')}` : '[vs0]';
  chains.push(`[0:v]${pre.filter(Boolean).join(',')}${vSplit}`);
  spec.segments.forEach((s, i) => chains.push(`[vs${i}]trim=start=${f3(s.start)}:end=${f3(s.end)},setpts=PTS-STARTPTS[v${i}]`));

  if (hasVoice) {
    const aSplit = n > 1 ? `,asplit=${n}${spec.segments.map((_, i) => `[as${i}]`).join('')}` : '[as0]';
    chains.push(`[0:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo${aSplit}`);
    spec.segments.forEach((s, i) => chains.push(`[as${i}]atrim=start=${f3(s.start)}:end=${f3(s.end)},asetpts=PTS-STARTPTS[a${i}]`));
    chains.push(`${spec.segments.map((_, i) => `[v${i}][a${i}]`).join('')}concat=n=${n}:v=1:a=1[vc][ac]`);
  } else {
    chains.push(`${spec.segments.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=1:a=0[vc]`);
  }

  // 2. Orientation, speed, frame rate.
  const v = [];
  if (spec.rotate === 90) v.push('transpose=1');
  if (spec.rotate === 180) v.push('hflip', 'vflip');
  if (spec.rotate === 270) v.push('transpose=2');
  if (spec.flipH) v.push('hflip');
  if (spec.flipV) v.push('vflip');
  if (spec.speed !== 1) v.push(`setpts=PTS/${f3(spec.speed)}`);
  const fps = preview ? Math.min(30, info.video.fps || 30) : (spec.export.fps === 'source' ? 0 : Number(spec.export.fps));
  if (fps) v.push(`fps=${f3(fps)}`);
  chains.push(`[vc]${v.length ? v.join(',') : 'null'}[vo]`);

  // 3. Frame: scale / crop / pad / blurred background to the output size.
  const fx = spec.focusX;
  const fy = spec.focusY;
  if (spec.aspect === 'original') {
    chains.push(`[vo]scale=${W}:${H}:flags=lanczos,setsar=1[vf]`);
  } else if (spec.fit === 'crop') {
    chains.push(`[vo]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H}:x=(iw-${W})*${f3(fx)}:y=(ih-${H})*${f3(fy)},setsar=1[vf]`);
  } else if (spec.fit === 'pad') {
    chains.push(`[vo]scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1[vf]`);
  } else {
    const bw = even(W / 8);
    const bh = even(H / 8);
    chains.push('[vo]split=2[bgi][fgi]');
    chains.push(`[bgi]scale=${bw}:${bh}:force_original_aspect_ratio=increase,crop=${bw}:${bh},boxblur=8:2,scale=${W}:${H},eq=brightness=-0.08[bg]`);
    chains.push(`[fgi]scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos[fg]`);
    chains.push('[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[vf]');
  }

  // 4. Colour.
  const col = [...COLOR_PRESETS[spec.color.preset]];
  const { brightness, contrast, saturation } = spec.color;
  if (brightness !== 0 || contrast !== 1 || saturation !== 1) col.push(`eq=brightness=${f3(brightness)}:contrast=${f3(contrast)}:saturation=${f3(saturation)}`);
  if (spec.color.sharpen) col.push('unsharp=5:5:0.6:5:5:0');
  if (spec.color.letterbox) {
    const target = W / 2.39;
    const bar = Math.round(Math.max(0, (H - target) / 2));
    if (bar > 0) col.push(`drawbox=x=0:y=0:w=iw:h=${bar}:color=black:t=fill`, `drawbox=x=0:y=ih-${bar}:w=iw:h=${bar}:color=black:t=fill`);
  }
  let last = 'vf';
  if (col.length) { chains.push(`[${last}]${col.join(',')}[vcol]`); last = 'vcol'; }

  // 5. Logo / watermark.
  if (spec.logo && assets.logo) {
    const idx = nextInput++;
    inputs.push('-i', assets.logo.file);
    const lw = even(W * spec.logo.scale);
    const m = Math.round(Math.min(W, H) * 0.03);
    const [x, y] = logoXY(spec.logo.position, m);
    chains.push(`[${idx}:v]scale=${lw}:-2,format=rgba,colorchannelmixer=aa=${f3(spec.logo.opacity)}[lg]`);
    chains.push(`[${last}][lg]overlay=${x}:${y}:format=auto[vlogo]`);
    last = 'vlogo';
  }

  // 6. Titles and captions (drawtext reads each text from its own file).
  const draws = [];
  spec.texts.forEach((t, i) => {
    const name = `text${i}.txt`;
    const fontsize = Math.min(W, H) * TEXT_SCALE[t.size];
    files.push({ name, content: wrapText(t.text, Math.max(8, Math.floor((W * 0.9) / (fontsize * 0.55))), 4) });
    draws.push(drawText({ file: name, size: t.size, color: t.color, box: t.box, yExpr: yFor(t.position, H), start: t.start, end: t.end, W, H }));
  });
  const cs = spec.captionStyle;
  spec.captions.forEach((c, i) => {
    const name = `cap${i}.txt`;
    const fontsize = Math.min(W, H) * TEXT_SCALE[cs.size];
    files.push({ name, content: wrapText(c.text, Math.max(8, Math.floor((W * 0.88) / (fontsize * 0.55))), 3) });
    draws.push(drawText({ file: name, size: cs.size, color: cs.color, box: cs.box, yExpr: yFor(cs.position, H), start: c.start, end: c.end, W, H }));
  });
  if (draws.length) { chains.push(`[${last}]${draws.join(',')}[vtxt]`); last = 'vtxt'; }

  // 7. Fades and final pixel format.
  const fin = [];
  if (spec.fadeIn > 0) fin.push(`fade=t=in:st=0:d=${f3(spec.fadeIn)}`);
  if (spec.fadeOut > 0) fin.push(`fade=t=out:st=${f3(Math.max(0, duration - spec.fadeOut))}:d=${f3(spec.fadeOut)}`);
  fin.push('format=yuv420p');
  chains.push(`[${last}]${fin.join(',')}[vout]`);

  // 8. Audio: voice clean-up, music with ducking, loudness, fades.
  let audioOut = null;
  if (hasVoice) {
    const a = atempoChain(spec.speed);
    if (spec.audio.volume !== 1) a.push(`volume=${f3(spec.audio.volume)}`);
    if (spec.audio.denoise) a.push('highpass=f=70', 'afftdn=nf=-25');
    chains.push(`[ac]${a.length ? a.join(',') : 'anull'}[voice]`);
    audioOut = 'voice';
  }
  if (spec.music && assets.music?.probe?.audio) {
    const idx = nextInput++;
    inputs.push('-stream_loop', '-1', ...(spec.music.offset > 0 ? ['-ss', f3(spec.music.offset)] : []), '-i', assets.music.file);
    const tail = Math.min(2, duration / 4);
    chains.push(`[${idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${f3(duration)},asetpts=PTS-STARTPTS,volume=${f3(spec.music.volume)},afade=t=out:st=${f3(Math.max(0, duration - tail))}:d=${f3(tail)}[mus]`);
    if (audioOut) {
      if (spec.music.duck) {
        chains.push('[voice]asplit=2[vmix][vkey]');
        chains.push('[mus][vkey]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=400:makeup=1[mduck]');
        chains.push('[vmix][mduck]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[amix]');
      } else {
        chains.push('[voice][mus]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[amix]');
      }
      audioOut = 'amix';
    } else {
      audioOut = 'mus';
    }
  }
  if (audioOut) {
    const a = [];
    if (spec.audio.normalize) a.push('loudnorm=I=-14:TP=-1.5:LRA=11', 'aresample=48000');
    if (spec.fadeIn > 0) a.push(`afade=t=in:st=0:d=${f3(spec.fadeIn)}`);
    if (spec.fadeOut > 0) a.push(`afade=t=out:st=${f3(Math.max(0, duration - spec.fadeOut))}:d=${f3(spec.fadeOut)}`);
    a.push(`atrim=0:${f3(duration)}`);
    chains.push(`[${audioOut}]${a.join(',')}[aout]`);
  }

  files.push({ name: 'graph.txt', content: chains.join(';\n') });

  const q = spec.export.quality;
  const args = ['-hide_banner', '-nostdin', '-y', ...inputs,
    '-filter_complex_script', 'graph.txt',
    '-map', '[vout]', ...(audioOut ? ['-map', '[aout]'] : []),
    '-c:v', 'libx264',
    '-preset', preview ? 'veryfast' : PRESET[q],
    '-crf', String(preview ? 28 : CRF[q]),
    '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    ...(info.video.hdr ? ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'] : []),
    ...(audioOut ? ['-c:a', 'aac', '-b:a', preview ? '128k' : ABR[q], '-ar', '48000', '-ac', '2'] : ['-an']),
    '-t', f3(duration),
    '-movflags', '+faststart', '-max_muxing_queue_size', '4096',
    ...(threads ? ['-threads', String(threads)] : []),
    '-progress', 'pipe:1', '-nostats', output];
  return { args, files, duration, width: W, height: H };
}
