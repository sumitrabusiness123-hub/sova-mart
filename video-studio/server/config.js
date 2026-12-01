// Runtime configuration from environment variables. No secrets are stored in the repository.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');

const num = (v, d) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export function loadConfig(env = process.env) {
  const dataDir = path.resolve(env.STUDIO_DATA_DIR || path.join(ROOT, 'data'));
  return {
    port: num(env.PORT, 4000),
    host: env.HOST || '127.0.0.1',
    dataDir,
    mediaDir: path.join(dataDir, 'media'),
    rendersDir: path.join(dataDir, 'renders'),
    workDir: path.join(dataDir, 'work'),
    dbFile: path.join(dataDir, 'studio.db'),
    publicDir: path.join(ROOT, 'public'),
    ffmpeg: env.FFMPEG_PATH || 'ffmpeg',
    ffprobe: env.FFPROBE_PATH || 'ffprobe',
    font: env.STUDIO_FONT || '',
    // Upload limit in megabytes (default 4 GB, enough for long phone recordings).
    maxUploadBytes: num(env.MAX_UPLOAD_MB, 4096) * 1024 * 1024,
    // Optional HTTP Basic auth for when the studio is reachable by others.
    password: env.STUDIO_PASSWORD || '',
    concurrency: Math.max(1, Math.min(4, num(env.RENDER_CONCURRENCY, 1))),
    // Hardware threads FFmpeg may use per job (0 = FFmpeg's choice).
    threads: Math.max(0, num(env.FFMPEG_THREADS, 0)),
    aiModel: env.STUDIO_AI_MODEL || 'claude-opus-5-5',
  };
}
