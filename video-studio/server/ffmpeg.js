// FFmpeg / FFprobe wrappers. Every call uses spawn() with an argument array (never a shell),
// so file names and user text cannot inject commands.
import { spawn } from 'node:child_process';
import path from 'node:path';

const HDR_TRANSFERS = new Set(['arib-std-b67', 'smpte2084']);

export function run(bin, args, { cwd, duration = 0, onProgress, signal, timeoutMs = 0 } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(bin, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (err) {
      reject(err);
      return;
    }
    let stderr = '';
    let stdout = '';
    let buf = '';
    let timer;
    let killedFor = '';
    const kill = (why) => {
      killedFor = why;
      child.kill('SIGKILL');
    };
    if (timeoutMs > 0) timer = setTimeout(() => kill('timeout'), timeoutMs);
    const onAbort = () => kill('canceled');
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    child.stdout.on('data', (d) => {
      const s = d.toString();
      if (!onProgress) { stdout += s; return; }
      buf += s;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        const m = /^out_time_(?:us|ms)=(\d+)/.exec(line);
        if (m && duration > 0) onProgress(Math.min(0.999, Number(m[1]) / 1e6 / duration));
      }
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
      if (stderr.length > 400_000) stderr = stderr.slice(-200_000);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      if (err.code === 'ENOENT') {
        const e = new Error(`${path.basename(bin)} was not found. Install FFmpeg 6+ and make sure "${bin}" is on PATH, or set ${bin.includes('probe') ? 'FFPROBE_PATH' : 'FFMPEG_PATH'}.`);
        e.code = 'FFMPEG_MISSING';
        reject(e);
      } else reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      if (killedFor) {
        const e = new Error(killedFor === 'canceled' ? 'Canceled' : 'FFmpeg timed out');
        e.code = killedFor === 'canceled' ? 'CANCELED' : 'TIMEOUT';
        reject(e);
        return;
      }
      if (code !== 0) {
        const e = new Error(`FFmpeg failed: ${lastLines(stderr)}`);
        e.code = 'FFMPEG_FAILED';
        e.stderr = stderr;
        reject(e);
        return;
      }
      resolve({ stdout, stderr });
    });
  });
}

const lastLines = (s, n = 4) => s.trim().split(/\r?\n/).filter((l) => l && !/^\s*(frame=|size=|Press \[q\])/.test(l)).slice(-n).join(' | ').slice(0, 800);

const fraction = (s) => {
  if (!s || s === '0/0') return 0;
  const [a, b] = String(s).split('/').map(Number);
  return b ? a / b : a || 0;
};

export async function probe(cfg, file) {
  const { stdout } = await run(cfg.ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], { timeoutMs: 60_000 });
  let data;
  try { data = JSON.parse(stdout); } catch { throw new Error('Could not read media information'); }
  return summarizeProbe(data);
}

export function summarizeProbe(data) {
  const streams = data.streams || [];
  const v = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const a = streams.find((s) => s.codec_type === 'audio');
  const formatName = data.format?.format_name || '';
  const duration = Number(data.format?.duration) || Number(v?.duration) || Number(a?.duration) || 0;
  const out = { format: formatName, duration, size: Number(data.format?.size) || 0, bitrate: Number(data.format?.bit_rate) || 0, video: null, audio: null };
  if (v) {
    let rotation = 0;
    for (const sd of v.side_data_list || []) if (sd.rotation !== undefined) rotation = Number(sd.rotation);
    if (!rotation && v.tags?.rotate) rotation = -Number(v.tags.rotate);
    rotation = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
    const swap = rotation === 90 || rotation === 270;
    const fps = fraction(v.avg_frame_rate) || fraction(v.r_frame_rate);
    const isImage = /image2|png_pipe|jpeg_pipe|webp_pipe|bmp_pipe|gif/.test(formatName) && (!duration || duration < 0.1 || v.codec_name !== 'gif');
    out.video = {
      codec: v.codec_name,
      width: v.width,
      height: v.height,
      displayWidth: swap ? v.height : v.width,
      displayHeight: swap ? v.width : v.height,
      rotation,
      fps: Math.round(fps * 1000) / 1000,
      pixFmt: v.pix_fmt,
      colorTransfer: v.color_transfer || '',
      colorPrimaries: v.color_primaries || '',
      colorSpace: v.color_space || '',
      hdr: HDR_TRANSFERS.has(v.color_transfer),
      isImage,
    };
  }
  if (a) out.audio = { codec: a.codec_name, sampleRate: Number(a.sample_rate) || 0, channels: a.channels || 0 };
  return out;
}

// HDR (iPhone HLG / Dolby Vision, HDR10) to SDR BT.709, so colours look right in an SDR MP4.
export function toneMapFilter(video) {
  if (!video?.hdr) return '';
  const tin = video.colorTransfer;
  return [
    `zscale=tin=${tin}:min=bt2020nc:pin=bt2020:rin=tv:t=linear:npl=100`,
    'format=gbrpf32le',
    'zscale=p=bt709',
    'tonemap=tonemap=hable:desat=0',
    'zscale=t=bt709:m=bt709:r=tv',
    'format=yuv420p',
  ].join(',');
}

const threadArgs = (cfg) => (cfg.threads ? ['-threads', String(cfg.threads)] : []);

// 720p H.264 copy every browser can play (phone .MOV files are often HEVC/HDR).
export async function makeProxy(cfg, info, input, output, opts = {}) {
  const v = info.video;
  const tm = toneMapFilter(v);
  const landscape = v.displayWidth >= v.displayHeight;
  const scale = landscape ? 'scale=-2:min(720\\,ih)' : 'scale=min(720\\,iw):-2';
  const vf = [tm, scale, 'format=yuv420p'].filter(Boolean).join(',');
  const args = ['-hide_banner', '-nostdin', '-y', '-i', input, '-map', '0:v:0', ...(info.audio ? ['-map', '0:a:0'] : []),
    '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-g', '30',
    ...(info.audio ? ['-c:a', 'aac', '-b:a', '128k', '-ac', '2'] : []),
    '-movflags', '+faststart', ...threadArgs(cfg), '-progress', 'pipe:1', '-nostats', output];
  await run(cfg.ffmpeg, args, { duration: info.duration, ...opts });
}

export async function makeThumbStrip(cfg, info, input, output, count = 40) {
  const d = Math.max(info.duration, 0.1);
  const rate = Math.max(count / d, 0.01);
  const args = ['-hide_banner', '-nostdin', '-y', '-i', input,
    '-vf', `fps=${rate.toFixed(5)},scale=-2:90,tile=${count}x1:padding=0`,
    '-frames:v', '1', '-q:v', '5', output];
  await run(cfg.ffmpeg, args, { timeoutMs: 300_000 });
}

export async function makePoster(cfg, input, output, at = 0) {
  await run(cfg.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-ss', String(at), '-i', input, '-frames:v', '1', '-vf', 'scale=-2:360', '-q:v', '4', output], { timeoutMs: 60_000 });
}

export async function makeWaveform(cfg, input, output) {
  await run(cfg.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-i', input, '-filter_complex',
    'aformat=channel_layouts=mono,showwavespic=s=2000x120:colors=#7cc4ff', '-frames:v', '1', output], { timeoutMs: 300_000 });
}

// Spans quieter than `noiseDb` for at least `minSilence` seconds.
export async function detectSilence(cfg, input, { noiseDb = -35, minSilence = 0.6 } = {}) {
  const { stderr } = await run(cfg.ffmpeg, ['-hide_banner', '-nostdin', '-i', input, '-vn',
    '-af', `silencedetect=noise=${noiseDb}dB:d=${minSilence}`, '-f', 'null', '-'], { timeoutMs: 600_000 });
  return parseSilence(stderr);
}

export function parseSilence(stderr) {
  const spans = [];
  let start = null;
  for (const line of stderr.split(/\r?\n/)) {
    let m = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (m) { start = Math.max(0, Number(m[1])); continue; }
    m = /silence_end:\s*([\d.]+)/.exec(line);
    if (m && start !== null) { spans.push({ start, end: Number(m[1]) }); start = null; }
  }
  if (start !== null) spans.push({ start, end: null });
  return spans;
}

// Times (seconds) where the picture changes sharply: shot cuts.
export async function detectScenes(cfg, input, threshold = 0.35) {
  const { stderr } = await run(cfg.ffmpeg, ['-hide_banner', '-nostdin', '-i', input, '-an',
    '-vf', `scale=320:-2,select='gt(scene\\,${threshold})',showinfo`, '-f', 'null', '-'], { timeoutMs: 900_000 });
  return parseScenes(stderr);
}

export function parseScenes(stderr) {
  const times = [];
  for (const line of stderr.split(/\r?\n/)) {
    const m = /Parsed_showinfo.*pts_time:\s*([\d.]+)/.exec(line);
    if (m) times.push(Math.round(Number(m[1]) * 1000) / 1000);
  }
  return times;
}

// Loudness (EBU R128) of the source, so the UI can show whether normalising will help.
export async function measureLoudness(cfg, input) {
  const { stderr } = await run(cfg.ffmpeg, ['-hide_banner', '-nostdin', '-i', input, '-vn',
    '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { timeoutMs: 600_000 });
  const m = /\{[^{}]*"input_i"[^{}]*\}/s.exec(stderr);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]);
    const n = (x) => (Number.isFinite(Number(x)) ? Number(x) : null);
    return { integrated: n(j.input_i), truePeak: n(j.input_tp), range: n(j.input_lra) };
  } catch { return null; }
}

export async function checkFfmpeg(cfg) {
  try {
    const { stdout, stderr } = await run(cfg.ffmpeg, ['-hide_banner', '-version'], { timeoutMs: 15_000 });
    const text = stdout || stderr;
    const version = /ffmpeg version (\S+)/.exec(text)?.[1] || 'unknown';
    const { stdout: filters } = await run(cfg.ffmpeg, ['-hide_banner', '-filters'], { timeoutMs: 15_000 });
    const has = (f) => new RegExp(`\\s${f}\\s`).test(filters);
    return { ok: true, version, drawtext: has('drawtext'), zscale: has('zscale'), loudnorm: has('loudnorm') };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
