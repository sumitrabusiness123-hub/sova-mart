import { useState } from 'react'
import { Download } from 'lucide-react'
import { api, type Asset, type Job, type Project } from '../api'
import { AssetSelect, JobRunner, PageHead, useFetch } from '../components'

export default function SocialResizer() {
  const { data: presets } = useFetch<any>('/api/presets')
  const { data: projects } = useFetch<Project[]>('/api/projects')
  const [src, setSrc] = useState<'asset' | 'project'>('project')
  const [asset, setAsset] = useState<Asset | null>(null)
  const [pid, setPid] = useState<number | null>(null)
  const [sel, setSel] = useState<string[]>(['youtube_shorts', 'instagram_reels'])
  const [fit, setFit] = useState('smart')
  const [res, setRes] = useState('1080p')
  const [outs, setOuts] = useState<Asset[]>([])
  const platforms = presets?.platforms || {}
  return (
    <div className="page">
      <PageHead title="Social Media Resizer" sub="One edit → every platform. Smart reframing keeps the speaker's face in frame; subtitles are repositioned for vertical video." />
      <div className="split">
        <div className="col">
          <div className="card">
            <div className="card-head"><h2>Platforms</h2><p>{sel.length} selected</p></div>
            <div className="grid g3">
              {Object.entries(platforms).map(([k, p]: any) => (
                <label key={k} className={`card tight check ${sel.includes(k) ? '' : ''}`} style={{ borderColor: sel.includes(k) ? 'var(--accent)' : undefined, cursor: 'pointer' }}>
                  <input type="checkbox" checked={sel.includes(k)} onChange={e => setSel(s => e.target.checked ? [...s, k] : s.filter(x => x !== k))} />
                  <div><b>{p.label}</b><div className="small muted">{p.aspect}{p.max_duration ? ` · max ${p.max_duration}s` : ''}</div></div>
                </label>))}
            </div>
          </div>
          {outs.length > 0 && <div className="card"><div className="card-head"><h2>Rendered versions</h2></div>
            <div className="grid g3">{outs.map(o => <div key={o.id} className="col" style={{ gap: 6 }}>
              <video src={o.urls.file} controls style={{ width: '100%', borderRadius: 8, background: '#000', maxHeight: 360 }} />
              <div className="row small"><span className="badge accent">{o.meta?.export?.platform}</span><span className="muted">{o.width}×{o.height}</span><span className="spacer" />
                <a className="btn sm" href={o.urls.download}><Download size={12} /></a></div></div>)}</div></div>}
        </div>
        <div className="card col">
          <h2>Source</h2>
          <div className="chip-row"><span className={`chip ${src === 'project' ? 'on' : ''}`} onClick={() => setSrc('project')}>Edited project</span><span className={`chip ${src === 'asset' ? 'on' : ''}`} onClick={() => setSrc('asset')}>Single video</span></div>
          {src === 'project' ? <label className="field">Project<select value={pid ?? ''} onChange={e => setPid(e.target.value ? Number(e.target.value) : null)}>
            <option value="">Choose…</option>{projects?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            : <AssetSelect value={asset?.id ?? null} onChange={setAsset} kind="video" />}
          <label className="field">Framing<select value={fit} onChange={e => setFit(e.target.value)}>
            <option value="smart">Smart crop (follow the face)</option><option value="blur">Fit with blurred background</option><option value="fit">Fit with black bars</option><option value="fill">Centre crop</option></select></label>
          <label className="field">Resolution<select value={res} onChange={e => setRes(e.target.value)}>{['720p', '1080p', '2k', '4k'].map(r => <option key={r}>{r}</option>)}</select></label>
          <JobRunner label={`Create ${sel.length} version(s)`} disabled={!sel.length || (src === 'project' ? !pid : !asset)}
            start={() => api.post<Job>('/api/ai/social-resize', { platforms: sel, fit, resolution: res, ...(src === 'project' ? { project_id: pid } : { asset_id: asset!.id }) })}
            onDone={async j => { if (j.status === 'done') setOuts(await Promise.all(j.result.outputs.map((o: any) => api.get<Asset>(`/api/assets/${o.asset_id}`)))) }} />
          <p className="faint small">Platform length limits are checked before rendering (e.g. Facebook Reels 90 s, WhatsApp Status 60 s).</p>
        </div>
      </div>
    </div>
  )
}
