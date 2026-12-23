import { useState } from 'react'
import { api, type Asset, type Job } from '../api'
import { AssetSelect, JobRunner, PageHead, Slider, VideoPreview } from '../components'

export default function BackgroundStudio() {
  const [asset, setAsset] = useState<Asset | null>(null)
  const [method, setMethod] = useState<'ai' | 'chroma'>('ai')
  const [bgType, setBgType] = useState('blur')
  const [bgColor, setBgColor] = useState('#0e1a2b')
  const [bgAsset, setBgAsset] = useState<Asset | null>(null)
  const [key, setKey] = useState('0x00FF00')
  const [sim, setSim] = useState(0.15)
  const [blend, setBlend] = useState(0.06)
  const [model, setModel] = useState('u2net_human_seg')
  const [quality, setQuality] = useState({ every_n: 2, mask_width: 320 })
  const [result, setResult] = useState<Asset | null>(null)

  const background = bgType === 'color' ? { type: 'color', value: bgColor.replace('#', '0x') }
    : bgType === 'media' && bgAsset ? { type: bgAsset.kind === 'image' ? 'image' : 'video', asset_id: bgAsset.id }
      : { type: bgType }
  const estimate = asset ? Math.round((asset.duration * (asset.fps || 30)) / quality.every_n / 5) : 0

  return (
    <div className="page">
      <PageHead title="Background Studio" sub="Remove or replace the background — with AI person segmentation (no green screen needed) or classic chroma key." />
      <div className="split">
        <div className="col">
          <div className="card col"><AssetSelect value={asset?.id ?? null} onChange={a => { setAsset(a); setResult(null) }} kind="video" /><VideoPreview asset={asset} /></div>
          {result && <div className="card col"><div className="card-head"><h2>Result</h2><a className="btn sm primary" href={result.urls.download}>Download</a></div><VideoPreview asset={result} proxy={false} /></div>}
        </div>
        <div className="card col">
          <div className="tabs" style={{ marginBottom: 0 }}>
            <button className={method === 'ai' ? 'active' : ''} onClick={() => setMethod('ai')}>AI background removal</button>
            <button className={method === 'chroma' ? 'active' : ''} onClick={() => setMethod('chroma')}>Green / blue screen</button>
          </div>
          {method === 'ai' ? <>
            <label className="field">Segmentation model<select value={model} onChange={e => setModel(e.target.value)}>
              <option value="u2net_human_seg">U²-Net human (best for people)</option><option value="u2netp">U²-Net lite (fastest)</option>
              <option value="isnet-general-use">IS-Net general (products/objects)</option></select></label>
            <Slider label="Mask resolution" value={quality.mask_width} min={192} max={640} step={32} onChange={v => setQuality({ ...quality, mask_width: v })} fmt={v => `${v}px`} />
            <Slider label="Analyse every Nth frame" value={quality.every_n} min={1} max={4} step={1} onChange={v => setQuality({ ...quality, every_n: v })} fmt={v => `${v}`} />
            {asset && <p className="small faint">≈ {Math.max(1, Math.round(estimate / 60))} min on a 4-core CPU (much faster with a GPU).</p>}
          </> : <>
            <label className="field">Screen colour<select value={key} onChange={e => setKey(e.target.value)}><option value="0x00FF00">Green</option><option value="0x0000FF">Blue</option></select></label>
            <Slider label="Similarity" value={sim} min={0.01} max={0.5} onChange={setSim} />
            <Slider label="Edge blend" value={blend} min={0} max={0.3} onChange={setBlend} />
          </>}
          <div className="hr" />
          <h3>New background</h3>
          <div className="chip-row">
            {[['blur', 'Blurred original'], ['color', 'Solid colour'], ['media', 'Image / video'], ...(method === 'ai' ? [['transparent', 'Transparent (ProRes 4444)']] : [])].map(([k, l]) =>
              <span key={k} className={`chip ${bgType === k ? 'on' : ''}`} onClick={() => setBgType(k)}>{l}</span>)}
          </div>
          {bgType === 'color' && <label className="field">Colour<input type="color" value={bgColor} onChange={e => setBgColor(e.target.value)} style={{ height: 38 }} /></label>}
          {bgType === 'media' && <AssetSelect value={bgAsset?.id ?? null} onChange={setBgAsset} label="Background image or video" />}
          {method === 'chroma' && bgType === 'blur' && <div className="alert warn small">Blur needs AI mode; choose a colour or image for green-screen.</div>}
          <JobRunner label={method === 'ai' ? 'Remove & replace background' : 'Apply chroma key'} disabled={!asset || (bgType === 'media' && !bgAsset) || (method === 'chroma' && bgType === 'blur')}
            start={() => api.post<Job>('/api/ai/background', { asset_id: asset!.id, method, background, key_color: key, similarity: sim, blend, model, ...quality })}
            onDone={async j => { if (j.status === 'done') setResult(await api.get<Asset>(`/api/assets/${j.result.asset_id}`)) }} />
        </div>
      </div>
    </div>
  )
}
