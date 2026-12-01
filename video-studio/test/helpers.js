// Test helpers: generate small media files with FFmpeg's built-in test sources.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function tmpDir(prefix = 'studio-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function ffmpeg(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
}

// Video with a tone that goes silent between `silentFrom` and `silentTo`.
export function makeVideo(file, { w = 640, h = 360, d = 6, audio = true, silentFrom = 2, silentTo = 3.5, extra = [] } = {}) {
  const args = ['-f', 'lavfi', '-i', `testsrc2=size=${w}x${h}:rate=25:duration=${d}`];
  if (audio) args.push('-f', 'lavfi', '-i', `sine=frequency=440:duration=${d}`, '-af', `volume='if(between(t,${silentFrom},${silentTo}),0,1)':eval=frame`);
  args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', ...(audio ? ['-c:a', 'aac'] : []), ...extra, file);
  ffmpeg(args);
  return file;
}

// 10-bit HEVC tagged as HLG BT.2020, like an iPhone HDR recording, with a 90° rotation flag.
export function makeHdrPhoneVideo(file, d = 2) {
  const plain = file.replace(/(\.\w+)$/, '-norot$1');
  ffmpeg(['-f', 'lavfi', '-i', `testsrc2=size=640x360:rate=25:duration=${d}`, '-f', 'lavfi', '-i', `sine=duration=${d}`,
    '-vf', 'format=yuv420p10le', '-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=error',
    '-color_primaries', 'bt2020', '-color_trc', 'arib-std-b67', '-colorspace', 'bt2020nc', '-tag:v', 'hvc1',
    '-c:a', 'aac', plain]);
  // Phones record sideways and store a rotation flag; -display_rotation is an input option.
  ffmpeg(['-display_rotation', '90', '-i', plain, '-c', 'copy', file]);
  return file;
}

export function makeTone(file, d = 4) {
  ffmpeg(['-f', 'lavfi', '-i', `sine=frequency=660:duration=${d}`, '-c:a', 'aac', file]);
  return file;
}

export function makeLogo(file) {
  ffmpeg(['-f', 'lavfi', '-i', 'color=c=red:s=120x60,format=rgba', '-frames:v', '1', file]);
  return file;
}

export function probe(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  return { duration: Number(j.format.duration), width: v?.width, height: v?.height, video: v, audio: a };
}
