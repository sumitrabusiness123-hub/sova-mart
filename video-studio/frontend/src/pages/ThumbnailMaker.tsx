import { useRef, useState } from 'react'
import { Download, Sparkles } from 'lucide-react'
import { api, fmtTime, type Asset, type Job } from '../api'
import { AssetSelect, JobRunner, PageHead, VideoPreview } from '../components'

export default function ThumbnailMaker() {
  const [asset, setAsset] = useState<Asset | null>(null)
  const [t, setT] = useState(0)
  const [auto, setAuto] = useState(true)
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [size, setSize] = useState('youtube')
  const [accent, setAccent] = useState('#FFD400')
  const [results, setResults] = useState<{ a: Asset; candidates: any[]; at: number }[]>([])
  const video = useRef<HTMLVideoElement>(null)
  return (
    <div className="page">
      <PageHead title="Thumbnail Maker" sub="AI picks the sharpest, best-lit frame with a face, then adds bold Bengali / Hindi / English titles." />
      <div className="split">
        <div className="col">
          <div className="card col">
            <AssetSelect value={asset?.id ?? null} onChange={setAsset} label="Video or image" />
            <VideoPreview asset={asset} videoRef={video} onTime={setT} />
          </div>
          {results.map((r, i) => (
            <div key={i} className="card col">
              <div className="card-head"><h3>{r.a.filename} <span className="faint small">frame {fmtTime(r.at)}</span></h3><a className="btn sm primary" href={r.a.urls.download}><Download size={13} />Download</a></div>
              <img src={r.a.urls.file} style={{ width: '100%', borderRadius: 8 }} />
              {r.candidates.length > 0 && <div className="small muted">AI frame ranking: {r.candidates.slice(0, 5).map(c => `${fmtTime(c.time)} (${c.score}${c.faces ? ', face' : ''})`).join(' · ')}</div>}
            </div>))}
        </div>
        <div className="card col">
          <h2>Design</h2>
          <label className="field">Size<select value={size} onChange={e => setSize(e.target.value)}>
            <option value="youtube">YouTube 1280×720</option><option value="vertical">Shorts/Reels 1080×1920</option><option value="square">Square 1080×1080</option>
            <option value="portrait">Portrait 1080×1350</option><option value="facebook">Facebook link 1200×630</option></select></label>
          <label className="check"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /><Sparkles size={13} />Let AI choose the best frame</label>
          {!auto && <div className="small muted">Using the paused player frame at <b>{fmtTime(t)}</b>.</div>}
          <label className="field">Title<input value={title} onChange={e => setTitle(e.target.value)} placeholder="নতুন খেলনা এসে গেছে!" /></label>
          <label className="field">Subtitle<input value={subtitle} onChange={e => setSubtitle(e.target.value)} placeholder="সোভা মার্ট · ধূপগুড়ি" /></label>
          <label className="field">Accent colour<input type="color" value={accent} onChange={e => setAccent(e.target.value)} style={{ height: 38 }} /></label>
          <JobRunner label="Create thumbnail" disabled={!asset || asset.kind === 'audio'}
            start={() => api.post<Job>('/api/ai/thumbnail', { asset_id: asset!.id, at: auto ? null : t, title, subtitle, size, style: { accent: accent.replace('#', '0x') } })}
            onDone={async j => { if (j.status === 'done') { const a = await api.get<Asset>(`/api/assets/${j.result.asset_id}`); setResults(x => [{ a, candidates: j.result.candidates || [], at: j.result.frame_time }, ...x]) } }} />
        </div>
      </div>
    </div>
  )
}
