// Typed API client for the Sova Studio backend.

export type Role = 'viewer' | 'editor' | 'admin'
export interface User { id: number; email: string; name: string; role: Role; is_active: boolean }

export interface Asset {
  id: number; kind: 'video' | 'audio' | 'image' | 'subtitle'; role: string; filename: string; size: number
  duration: number; width: number; height: number; fps: number; has_audio: boolean; has_video: boolean; codec: string
  project_id: number | null; parent_id: number | null; meta: Record<string, any>; has_proxy: boolean; has_thumb: boolean
  created_at: string; transcripts?: TranscriptInfo[]
  urls: { file: string; proxy: string; thumb: string; filmstrip: string; srt: string; download: string }
}
export interface TranscriptInfo { id: number; language: string; source: string; segments: number; created_at: string }
export interface Segment { start: number; end: number; text: string }

export interface Job {
  id: number; type: string; title: string; status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  progress: number; eta_seconds: number | null; message: string; params: any; result: any; error: string | null
  error_detail?: string; attempts: number; project_id: number | null; created_at: string; started_at: string | null; finished_at: string | null
}

export interface Clip {
  id: string; asset_id: number; in: number; out: number | null; speed?: number; volume?: number; mute?: boolean
  color?: { brightness?: number; contrast?: number; saturation?: number; gamma?: number; preset?: string; sharpen?: boolean; vignette?: boolean }
  crop?: { x: number; y: number; w: number; h: number } | null; rotate?: number; flip_h?: boolean; flip_v?: boolean
  zoom?: { type: 'none' | 'in' | 'out' | 'punch'; amount: number }; stabilize?: boolean; smooth_slowmo?: boolean
  chroma?: { color: string; similarity: number; blend: number; background_asset_id?: number | null; background_color?: string } | null
  fade_in?: number; fade_out?: number; transition?: { type: string; duration: number }; image_duration?: number
  text?: TextOverlay[]; label?: string; focus_x?: number
}
export interface TextOverlay { text: string; start: number; end: number; position: string; size?: number; color?: string; box?: boolean }
export interface Timeline {
  settings: { width: number; height: number; fps: number; fit: string }
  clips: Clip[]
  audio: { asset_id: number; start: number; volume: number; duck: boolean; loop: boolean; fade_in: number; fade_out: number }[]
  overlays: { texts: TextOverlay[]; watermark: { asset_id: number; position: string; scale: number; opacity: number } | null }
  subtitles: { cues: Segment[]; burn: boolean; language: string; style: Record<string, any> } | null
  audio_master: { normalize: boolean; denoise: boolean }
}
export interface Project {
  id: number; name: string; description: string; created_at: string; updated_at: string; clip_count: number
  duration: number; has_plan: boolean; cover: string | null; timeline?: Timeline; edit_plan?: any; assets?: Record<number, Asset>
}

const TOKEN_KEY = 'vs_token'
let token: string | null = (() => { try { return localStorage.getItem(TOKEN_KEY) } catch { return null } })()

export function setToken(t: string | null) {
  token = t
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY) } catch { /* storage unavailable */ }
}
export const getToken = () => token

export class ApiError extends Error {
  constructor(public status: number, message: string, public detail?: any) { super(message) }
}

async function request<T>(method: string, path: string, body?: any, raw?: BodyInit): Promise<T> {
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(path, { method, headers, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) })
  if (res.status === 401 && token) {
    setToken(null)
    window.dispatchEvent(new Event('vs-logout'))
  }
  const text = await res.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!res.ok) {
    const d = data?.detail
    const msg = typeof d === 'string' ? d : d?.message || (Array.isArray(d) ? d.map((x: any) => x.msg).join('; ') : res.statusText)
    throw new ApiError(res.status, msg || `HTTP ${res.status}`, d)
  }
  return data as T
}

export const api = {
  get: <T,>(p: string) => request<T>('GET', p),
  post: <T,>(p: string, b?: any) => request<T>('POST', p, b ?? {}),
  put: <T,>(p: string, b?: any) => request<T>('PUT', p, b ?? {}),
  patch: <T,>(p: string, b?: any) => request<T>('PATCH', p, b ?? {}),
  del: <T,>(p: string) => request<T>('DELETE', p),
  putRaw: <T,>(p: string, data: Blob) => request<T>('PUT', p, undefined, data),
}

// ---------------------------------------------------------------- chunked, resumable uploader
export interface UploadProgress { loaded: number; total: number; speed: number; eta: number; status: string }

export async function uploadFile(file: File, opts: { projectId?: number | null; role?: string; onProgress?: (p: UploadProgress) => void; signal?: AbortSignal } = {}): Promise<Asset> {
  const fingerprint = `${file.name}:${file.size}:${file.lastModified}`
  const session: any = await api.post('/api/uploads', { filename: file.name, size: file.size, project_id: opts.projectId ?? null, fingerprint, role: opts.role || 'original' })
  const done = new Set<number>(session.received)
  const todo = Array.from({ length: session.total_chunks }, (_, i) => i).filter(i => !done.has(i))
  let loaded = done.size * session.chunk_size
  const started = performance.now()
  const startLoaded = loaded
  const report = (status: string) => {
    const secs = (performance.now() - started) / 1000
    const speed = secs > 0 ? (loaded - startLoaded) / secs : 0
    opts.onProgress?.({ loaded: Math.min(loaded, file.size), total: file.size, speed, eta: speed > 0 ? (file.size - loaded) / speed : 0, status })
  }
  report(done.size ? `Resuming (${done.size}/${session.total_chunks} chunks already on server)` : 'Uploading')
  const PARALLEL = 3
  let next = 0
  const worker = async () => {
    while (next < todo.length) {
      if (opts.signal?.aborted) throw new DOMException('Upload paused', 'AbortError')
      const idx = todo[next++]
      const blob = file.slice(idx * session.chunk_size, Math.min(file.size, (idx + 1) * session.chunk_size))
      for (let attempt = 0; ; attempt++) {
        try {
          await api.putRaw(`/api/uploads/${session.id}/chunks/${idx}`, blob)
          break
        } catch (e) {
          if (e instanceof ApiError && e.status < 500 && e.status !== 408 && e.status !== 429) throw e
          if (attempt >= 5) throw e
          report(`Network problem — retrying chunk ${idx + 1} (${attempt + 1}/5)`)
          await new Promise(r => setTimeout(r, 1000 * 2 ** attempt))
        }
      }
      loaded += blob.size
      report('Uploading')
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, todo.length || 1) }, worker))
  report('Verifying file')
  const res: any = await api.post(`/api/uploads/${session.id}/complete`)
  report('Complete')
  return res.asset
}

// ---------------------------------------------------------------- helpers
export const fmtTime = (s: number) => {
  if (!isFinite(s)) return '--:--'
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60)
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(sec).padStart(2, '0')}`
}
export const fmtBytes = (b: number) => {
  if (!b) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; const i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)))
  return `${(b / 1024 ** i).toFixed(i > 1 ? 1 : 0)} ${u[i]}`
}
export const uid = () => Math.random().toString(36).slice(2, 10)
