import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, EyeOff, FolderPlus, Search, Trash2 } from 'lucide-react'
import { api, fmtBytes, fmtTime, type Asset, type Project } from '../api'
import { AssetGrid, PageHead, VideoPreview, errText, useFetch, useToast } from '../components'

export default function Library() {
  const toast = useToast()
  const [tab, setTab] = useState<'projects' | 'media'>('projects')
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')
  const [sel, setSel] = useState<Asset | null>(null)
  const { data: projects, reload: reloadP } = useFetch<Project[]>('/api/projects')
  const { data: assets, reload } = useFetch<Asset[]>(`/api/assets?${new URLSearchParams({ ...(q ? { q } : {}), ...(role ? { role } : {}) })}`, [q, role])
  const del = async (a: Asset) => {
    const msg = a.role === 'original' ? 'Original footage is protected and will only be hidden from the library. Continue?' : `Delete ${a.filename} permanently?`
    if (!window.confirm(msg)) return
    try { const r: any = await api.del(`/api/assets/${a.id}`); toast('ok', r.message || 'Deleted'); setSel(null); reload() } catch (e) { toast('err', errText(e)) }
  }
  return (
    <div className="page">
      <PageHead title="Project Library" sub="All projects, footage, renders, thumbnails and audio." >
        <Link className="btn" to="/timeline"><FolderPlus size={15} />New project</Link>
      </PageHead>
      <div className="tabs"><button className={tab === 'projects' ? 'active' : ''} onClick={() => setTab('projects')}>Projects ({projects?.length ?? 0})</button>
        <button className={tab === 'media' ? 'active' : ''} onClick={() => setTab('media')}>Media files ({assets?.length ?? 0})</button></div>
      {tab === 'projects' ? (
        <div className="card">
          {!projects?.length ? <div className="empty">No projects yet.</div> : <div className="table-wrap"><table className="tbl"><thead><tr><th></th><th>Name</th><th>Clips</th><th>Length</th><th>Updated</th><th></th></tr></thead><tbody>
            {projects.map(p => <tr key={p.id}>
              <td><div className="thumb" style={{ width: 96, backgroundImage: p.cover ? `url(${p.cover})` : undefined }} /></td>
              <td><Link to={`/timeline/${p.id}`}><b>{p.name}</b></Link>{p.has_plan && <span className="badge accent" style={{ marginLeft: 6 }}>AI plan</span>}</td>
              <td>{p.clip_count}</td><td className="mono">{fmtTime(p.duration)}</td><td className="small muted">{new Date(p.updated_at).toLocaleString()}</td>
              <td><button className="btn ghost sm icon" title="Delete project (media files are kept)" onClick={async () => { if (window.confirm(`Delete project “${p.name}”? Media files stay in the library.`)) { await api.del(`/api/projects/${p.id}`); reloadP() } }}><Trash2 size={13} /></button></td>
            </tr>)}</tbody></table></div>}
        </div>
      ) : (
        <div className="split">
          <div className="card">
            <div className="row" style={{ marginBottom: 12 }}>
              <div style={{ position: 'relative', flex: 1 }}><Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--faint)' }} />
                <input style={{ paddingLeft: 30 }} placeholder="Search files" value={q} onChange={e => setQ(e.target.value)} /></div>
              <select style={{ width: 170 }} value={role} onChange={e => setRole(e.target.value)}>
                <option value="">All types</option><option value="original">Original footage</option><option value="export">Exports</option><option value="derived">Edited / derived</option>
                <option value="thumbnail">Thumbnails</option><option value="music">Music</option><option value="voiceover">Voice-overs</option></select>
            </div>
            <AssetGrid assets={assets || []} selected={sel ? [sel.id] : []} onSelect={setSel} />
          </div>
          <div className="card col">
            {sel ? <>
              <VideoPreview asset={sel} proxy={sel.role === 'original'} />
              <b className="ellipsis">{sel.filename}</b>
              <dl className="kv small">
                <dt>Type</dt><dd>{sel.kind} · {sel.role}</dd><dt>Size</dt><dd>{fmtBytes(sel.size)}</dd>
                {sel.duration > 0 && <><dt>Length</dt><dd>{fmtTime(sel.duration)}</dd></>}
                {sel.width > 0 && <><dt>Frame</dt><dd>{sel.width}×{sel.height} · {sel.fps.toFixed(2)} fps · {sel.codec}</dd></>}
                <dt>Added</dt><dd>{new Date(sel.created_at).toLocaleString()}</dd>
              </dl>
              <div className="row">
                <a className="btn sm primary" href={sel.urls.download}><Download size={13} />Download</a>
                <button className="btn sm danger" onClick={() => del(sel)}>{sel.role === 'original' ? <><EyeOff size={13} />Hide</> : <><Trash2 size={13} />Delete</>}</button>
              </div>
            </> : <div className="muted small">Select a file to see details.</div>}
          </div>
        </div>
      )}
    </div>
  )
}
