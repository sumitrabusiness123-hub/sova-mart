import { useEffect, useState } from 'react'
import { Download, RotateCcw, X } from 'lucide-react'
import { api, fmtBytes, fmtTime, type Asset, type Job } from '../api'
import { JobStatus, PageHead, errText, useFetch, useToast } from '../components'

export default function RenderQueue() {
  const toast = useToast()
  const [filter, setFilter] = useState('')
  const { data: jobs, reload } = useFetch<Job[]>(`/api/jobs?limit=200${filter ? `&status=${filter}` : ''}`, [filter])
  const { data: exports, reload: reloadExports } = useFetch<Asset[]>('/api/assets?role=export')
  useEffect(() => { const t = setInterval(() => { reload(); reloadExports() }, 3000); return () => clearInterval(t) }, [reload, reloadExports])
  const active = jobs?.filter(j => ['running', 'queued'].includes(j.status)) || []
  const history = jobs?.filter(j => !['running', 'queued'].includes(j.status)) || []
  const act = async (p: string) => { try { await api.post(p); reload() } catch (e) { toast('err', errText(e)) } }
  return (
    <div className="page">
      <PageHead title="Rendering Queue" sub="Every background job — uploads processing, AI analysis, renders and publishing — with live progress and time remaining." />
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-head"><h2>Running now ({active.length})</h2></div>
        {active.length ? <div className="col">{active.map(j => <div key={j.id} className="row nowrap"><div style={{ flex: 1 }}><JobStatus job={j} /></div>
          <button className="btn ghost sm icon" title="Cancel" onClick={() => act(`/api/jobs/${j.id}/cancel`)}><X size={14} /></button></div>)}</div>
          : <div className="muted small">Nothing is running.</div>}
      </div>
      <div className="split">
        <div className="card">
          <div className="card-head"><h2>Job history</h2>
            <select value={filter} onChange={e => setFilter(e.target.value)} style={{ width: 160 }}>
              <option value="">All</option><option value="done">Done</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option></select></div>
          <div className="table-wrap"><table className="tbl"><thead><tr><th>#</th><th>Job</th><th>Status</th><th>Duration</th><th>Finished</th><th></th></tr></thead><tbody>
            {history.map(j => {
              const took = j.started_at && j.finished_at ? (new Date(j.finished_at).getTime() - new Date(j.started_at).getTime()) / 1000 : null
              return <tr key={j.id}>
                <td className="faint">{j.id}</td>
                <td><div className="ellipsis" style={{ maxWidth: 340 }}>{j.title}</div>{j.status === 'failed' && <div className="small ellipsis" style={{ color: '#ffa3ad', maxWidth: 420 }} title={j.message}>{(j.message || j.error || '').split('\n')[0]}</div>}</td>
                <td><span className={`badge ${j.status === 'done' ? 'ok' : j.status === 'failed' ? 'err' : ''}`}>{j.status}</span></td>
                <td className="mono">{took != null ? fmtTime(took) : '–'}</td>
                <td className="small muted">{j.finished_at ? new Date(j.finished_at).toLocaleString() : ''}</td>
                <td>{['failed', 'cancelled'].includes(j.status) && <button className="btn sm" onClick={() => act(`/api/jobs/${j.id}/retry`)}><RotateCcw size={12} />Retry</button>}</td>
              </tr>
            })}
          </tbody></table></div>
        </div>
        <div className="card">
          <div className="card-head"><h2>Export history</h2></div>
          {exports?.length ? exports.map(e => <div key={e.id} className="list-item">
            <div style={{ flex: 1, minWidth: 0 }}><div className="ellipsis small"><b>{e.filename}</b></div>
              <div className="small muted">{e.width}×{e.height} · {Math.round(e.fps)}fps · {e.meta?.export?.container?.toUpperCase()} · {fmtBytes(e.size)} · {fmtTime(e.duration)}</div>
              <div className="small faint">{e.meta?.export?.encoder}{e.meta?.export?.platform ? ` · ${e.meta.export.platform}` : ''}</div></div>
            <a className="btn sm icon" href={e.urls.download} title="Download"><Download size={13} /></a>
            {e.meta?.srt_path && <a className="btn sm" href={e.urls.srt}>SRT</a>}
          </div>) : <div className="muted small">No exports yet.</div>}
        </div>
      </div>
    </div>
  )
}
