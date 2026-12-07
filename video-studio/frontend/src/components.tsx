import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, Check, CheckCircle2, Copy, Film, Image as ImageIcon, Loader2, Music, RotateCcw, UploadCloud, X, XCircle } from 'lucide-react'
import { api, ApiError, fmtBytes, fmtTime, uploadFile, type Asset, type Job, type UploadProgress } from './api'

// ---------------------------------------------------------------- toasts
type Toast = { id: number; kind: 'ok' | 'err' | 'info'; text: string }
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {})
export const useToast = () => useContext(ToastCtx)
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random()
    setItems(x => [...x, { id, kind, text }])
    setTimeout(() => setItems(x => x.filter(t => t.id !== id)), kind === 'err' ? 8000 : 4000)
  }, [])
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap">{items.map(t => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  )
}

export function errText(e: unknown) {
  return e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e)
}

// ---------------------------------------------------------------- data hooks
export function useFetch<T>(path: string | null, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const reload = useCallback(async () => {
    if (!path) return
    setLoading(true)
    try { setData(await api.get<T>(path)); setError(null) } catch (e) { setError(errText(e)) } finally { setLoading(false) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps])
  useEffect(() => { reload() }, [reload])
  return { data, error, loading, reload, setData }
}

/** Polls a job until it finishes. */
export function useJob(jobId: number | null, onDone?: (j: Job) => void) {
  const [job, setJob] = useState<Job | null>(null)
  const cb = useRef(onDone)
  cb.current = onDone
  useEffect(() => {
    if (!jobId) { setJob(null); return }
    let alive = true
    let t: number
    const tick = async () => {
      try {
        const j = await api.get<Job>(`/api/jobs/${jobId}`)
        if (!alive) return
        setJob(j)
        if (['done', 'failed', 'cancelled'].includes(j.status)) { cb.current?.(j); return }
      } catch { /* transient */ }
      t = window.setTimeout(tick, 1500)
    }
    tick()
    return () => { alive = false; clearTimeout(t) }
  }, [jobId])
  return job
}

// ---------------------------------------------------------------- job progress
export function JobStatus({ job, onRetry }: { job: Job | null; onRetry?: () => void }) {
  if (!job) return null
  const pct = Math.round(job.progress * 100)
  const cls = job.status === 'done' ? 'ok' : job.status === 'failed' ? 'err' : ''
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="row small">
        {job.status === 'running' || job.status === 'queued' ? <Loader2 size={14} className="spin" /> : job.status === 'done' ? <CheckCircle2 size={14} color="var(--ok)" /> : <XCircle size={14} color="var(--err)" />}
        <span className="ellipsis" style={{ maxWidth: '60%' }}>{job.title}</span>
        <span className="spacer" />
        <span className="muted">{job.status === 'queued' ? 'Waiting in queue' : job.message}</span>
        {job.status === 'running' && <b>{pct}%</b>}
        {job.status === 'running' && job.eta_seconds != null && job.eta_seconds > 1 && <span className="faint">~{fmtTime(job.eta_seconds)} left</span>}
      </div>
      <div className={`progress ${cls}`}><i style={{ width: `${job.status === 'done' ? 100 : pct}%` }} /></div>
      {job.status === 'failed' && (
        <div className="alert err"><AlertTriangle size={16} /><div style={{ flex: 1, minWidth: 0 }}>
          {(() => {
            const full = job.message || job.error || 'Failed'
            const first = full.split('\n')[0].slice(0, 160)
            return full.length > first.length
              ? <details><summary style={{ cursor: 'pointer' }}>{first}…</summary><pre className="mono small" style={{ whiteSpace: 'pre-wrap', maxHeight: 200, overflow: 'auto', margin: '6px 0 0' }}>{full}</pre></details>
              : first
          })()}</div>
          {onRetry && <button className="btn sm" onClick={onRetry}><RotateCcw size={13} />Retry</button>}</div>
      )}
    </div>
  )
}

export function JobRunner({ start, label, disabled, onDone, primary = true, icon }: {
  start: () => Promise<Job>; label: string; disabled?: boolean; onDone?: (j: Job) => void; primary?: boolean; icon?: ReactNode
}) {
  const [jobId, setJobId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const job = useJob(jobId, j => {
    if (j.status === 'done') toast('ok', `${j.title} — done`)
    if (j.status === 'failed') toast('err', `${j.title} failed`)
    onDone?.(j)
  })
  const run = async () => {
    setBusy(true)
    try { const j = await start(); setJobId(j.id) } catch (e) { toast('err', errText(e)) } finally { setBusy(false) }
  }
  const running = job && (job.status === 'running' || job.status === 'queued')
  return (
    <div className="col">
      <div className="row">
        <button className={`btn ${primary ? 'primary' : ''}`} disabled={disabled || busy || !!running} onClick={run}>
          {busy || running ? <Loader2 size={15} className="spin" /> : icon}{label}
        </button>
        {running && <button className="btn ghost sm" onClick={() => api.post(`/api/jobs/${job!.id}/cancel`)}>Cancel</button>}
      </div>
      <JobStatus job={job} onRetry={run} />
    </div>
  )
}

// ---------------------------------------------------------------- uploader
export function Uploader({ projectId, role, accept, onUploaded, compact }: {
  projectId?: number | null; role?: string; accept?: string; onUploaded?: (a: Asset) => void; compact?: boolean
}) {
  const [over, setOver] = useState(false)
  const [items, setItems] = useState<{ name: string; p?: UploadProgress; err?: string; done?: boolean; ctrl: AbortController; file: File }[]>([])
  const input = useRef<HTMLInputElement>(null)
  const toast = useToast()

  const start = async (file: File, idx: number, ctrl: AbortController) => {
    try {
      const a = await uploadFile(file, { projectId, role, signal: ctrl.signal, onProgress: p => setItems(x => x.map((it, i) => i === idx ? { ...it, p } : it)) })
      setItems(x => x.map((it, i) => i === idx ? { ...it, done: true } : it))
      onUploaded?.(a)
    } catch (e) {
      setItems(x => x.map((it, i) => i === idx ? { ...it, err: errText(e) } : it))
      if ((e as any)?.name !== 'AbortError') toast('err', `${file.name}: ${errText(e)}`)
    }
  }
  const add = (files: FileList | File[]) => {
    const arr = Array.from(files)
    setItems(prev => {
      const base = prev.length
      const next = [...prev, ...arr.map(f => ({ name: f.name, ctrl: new AbortController(), file: f }))]
      arr.forEach((f, i) => setTimeout(() => start(f, base + i, next[base + i].ctrl), 0))
      return next
    })
  }
  const resume = (i: number) => {
    const ctrl = new AbortController()
    setItems(x => x.map((it, j) => j === i ? { ...it, err: undefined, ctrl } : it))
    start(items[i].file, i, ctrl)
  }
  return (
    <div className="col">
      <div className={`dropzone ${over ? 'over' : ''}`} style={compact ? { padding: 18 } : undefined}
        onClick={() => input.current?.click()}
        onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) add(e.dataTransfer.files) }}>
        <UploadCloud size={compact ? 22 : 34} color="var(--accent-2)" />
        <h3>Drop files here or click to browse</h3>
        {!compact && <p className="muted small">Videos (MP4, MOV, MKV, AVI, WebM…), audio, images and subtitles. Large files (1–10 GB) upload in resumable 8 MB chunks.</p>}
        <input ref={input} type="file" multiple hidden accept={accept || 'video/*,audio/*,image/*,.srt,.vtt,.mkv,.mts'} onChange={e => { if (e.target.files) add(e.target.files); e.target.value = '' }} />
      </div>
      {items.map((it, i) => {
        const pct = it.p ? Math.round((it.p.loaded / it.p.total) * 100) : 0
        return (
          <div key={i} className="card tight col" style={{ gap: 6 }}>
            <div className="row small">
              {it.done ? <Check size={14} color="var(--ok)" /> : it.err ? <XCircle size={14} color="var(--err)" /> : <Loader2 size={14} className="spin" />}
              <b className="ellipsis" style={{ maxWidth: '50%' }}>{it.name}</b><span className="spacer" />
              {it.p && <span className="muted">{fmtBytes(it.p.loaded)} / {fmtBytes(it.p.total)}</span>}
              {it.p && !it.done && !it.err && <span className="faint">{fmtBytes(it.p.speed)}/s · {fmtTime(it.p.eta)} left</span>}
              {!it.done && !it.err && <button className="btn ghost sm" onClick={() => it.ctrl.abort()}>Pause</button>}
              {it.err && <button className="btn sm" onClick={() => resume(i)}><RotateCcw size={12} />Resume</button>}
            </div>
            <div className={`progress ${it.done ? 'ok' : it.err ? 'err' : ''}`}><i style={{ width: `${it.done ? 100 : pct}%` }} /></div>
            <div className="small muted">{it.err || it.p?.status}</div>
          </div>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------- assets
export function AssetThumb({ a }: { a: Asset }) {
  const Icon = a.kind === 'audio' ? Music : a.kind === 'image' ? ImageIcon : Film
  return (
    <div className="thumb" style={a.has_thumb ? { backgroundImage: `url(${a.urls.thumb})` } : undefined}>
      {!a.has_thumb && <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}><Icon size={26} color="var(--faint)" /></div>}
      <span className="kind"><span className={`badge ${a.role === 'original' ? 'info' : a.role === 'export' ? 'ok' : 'accent'}`}>{a.role}</span></span>
      {a.duration > 0 && <span className="dur">{fmtTime(a.duration)}</span>}
    </div>
  )
}

export function AssetGrid({ assets, selected, onSelect }: { assets: Asset[]; selected?: number[]; onSelect?: (a: Asset) => void }) {
  if (!assets.length) return <div className="empty"><Film size={28} /><div>No files yet — upload some footage first.</div></div>
  return (
    <div className="asset-grid">
      {assets.map(a => (
        <div key={a.id} className={`asset-card ${selected?.includes(a.id) ? 'selected' : ''}`} onClick={() => onSelect?.(a)}>
          <AssetThumb a={a} />
          <div className="name ellipsis" title={a.filename}>{a.filename}</div>
          <div className="meta">{a.kind === 'video' ? `${a.width}×${a.height} · ${Math.round(a.fps)} fps · ` : ''}{fmtBytes(a.size)}</div>
        </div>
      ))}
    </div>
  )
}

export function AssetSelect({ value, onChange, kind, role, label = 'Video', allowEmpty }: {
  value: number | null; onChange: (a: Asset | null) => void; kind?: string; role?: string; label?: string; allowEmpty?: boolean
}) {
  const q = new URLSearchParams()
  if (kind) q.set('kind', kind)
  if (role) q.set('role', role)
  const { data } = useFetch<Asset[]>(`/api/assets?${q}`)
  return (
    <label className="field">{label}
      <select value={value ?? ''} onChange={e => onChange(data?.find(a => a.id === Number(e.target.value)) || null)}>
        <option value="">{allowEmpty ? '— none —' : 'Choose…'}</option>
        {data?.map(a => <option key={a.id} value={a.id}>{a.filename} {a.duration ? `(${fmtTime(a.duration)})` : ''} · {a.role}</option>)}
      </select>
    </label>
  )
}

export function VideoPreview({ asset, videoRef, onTime, proxy = true }: { asset: Asset | null; videoRef?: React.RefObject<HTMLVideoElement>; onTime?: (t: number) => void; proxy?: boolean }) {
  if (!asset) return <div className="player"><div className="empty" style={{ padding: 80 }}><Film size={32} /><div>Select a video to preview</div></div></div>
  if (asset.kind === 'image') return <div className="player"><img src={asset.urls.file} alt={asset.filename} /></div>
  if (asset.kind === 'audio') return <div className="card"><audio controls src={asset.urls.file} style={{ width: '100%' }} /></div>
  return (
    <div className="player">
      <video ref={videoRef} key={asset.id} src={proxy && asset.has_proxy ? asset.urls.proxy : asset.urls.file} controls preload="metadata"
        poster={asset.has_thumb ? asset.urls.thumb : undefined} onTimeUpdate={e => onTime?.((e.target as HTMLVideoElement).currentTime)} />
    </div>
  )
}

export function Waveform({ peaks }: { peaks?: number[] }) {
  if (!peaks?.length) return null
  const step = Math.max(1, Math.floor(peaks.length / 200))
  const pts = peaks.filter((_, i) => i % step === 0)
  return <div className="waveform">{pts.map((p, i) => <i key={i} style={{ height: `${Math.max(2, p * 100)}%` }} />)}</div>
}

export function CopyField({ label, value, onChange, rows = 3 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) {
  const [ok, setOk] = useState(false)
  return (
    <label className="field">{label}
      <div className="copy-block">
        <textarea rows={rows} value={value} onChange={e => onChange(e.target.value)} />
        <button type="button" className="btn ghost sm icon" title="Copy" onClick={() => { navigator.clipboard?.writeText(value); setOk(true); setTimeout(() => setOk(false), 1200) }}>
          {ok ? <Check size={13} /> : <Copy size={13} />}
        </button>
      </div>
    </label>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="card-head"><h2>{title}</h2><button className="btn ghost icon" onClick={onClose}><X size={16} /></button></div>
        {children}
      </div>
    </div>
  )
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: ReactNode }) {
  return <div className="page-head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="row">{children}</div></div>
}

export function Slider({ label, value, min, max, step = 0.01, onChange, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="field">
      <span className="row nowrap"><span>{label}</span><span className="spacer" /><span className="mono">{fmt ? fmt(value) : value.toFixed(2)}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
    </label>
  )
}
