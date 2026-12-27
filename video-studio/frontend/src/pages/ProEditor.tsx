import { useRef, useState } from 'react'
import { Clock, Crop, Download, Film, Gauge, Merge, Palette, ScanLine, Scissors, Shrink, Split, Stamp, Trash2, ZoomIn } from 'lucide-react'
import { api, fmtTime, type Asset, type Job } from '../api'
import { AssetGrid, AssetSelect, JobRunner, PageHead, Slider, VideoPreview, useFetch } from '../components'

const TABS = [
  { k: 'trim', t: 'Trim & Cut', i: Scissors }, { k: 'scenes', t: 'Scenes', i: ScanLine }, { k: 'speed', t: 'Speed', i: Gauge },
  { k: 'crop', t: 'Crop & Rotate', i: Crop }, { k: 'color', t: 'Colour', i: Palette }, { k: 'zoom', t: 'Zoom & FX', i: ZoomIn },
  { k: 'stabilize', t: 'Stabilise', i: Film }, { k: 'watermark', t: 'Watermark', i: Stamp }, { k: 'split', t: 'Split', i: Split },
  { k: 'merge', t: 'Merge', i: Merge }, { k: 'compress', t: 'Compress', i: Shrink },
]

export default function ProEditor() {
  const [asset, setAsset] = useState<Asset | null>(null)
  const [tab, setTab] = useState('trim')
  const [t, setT] = useState(0)
  const video = useRef<HTMLVideoElement>(null)
  const [inP, setIn] = useState(0)
  const [outP, setOut] = useState<number | null>(null)
  const [ranges, setRanges] = useState<[number, number][]>([])
  const [speed, setSpeed] = useState(1)
  const [smooth, setSmooth] = useState(false)
  const [crop, setCrop] = useState({ x: 0, y: 0, w: 1, h: 1 })
  const [rotate, setRotate] = useState(0)
  const [flipH, setFlipH] = useState(false)
  const [flipV, setFlipV] = useState(false)
  const [color, setColor] = useState({ brightness: 0, contrast: 1, saturation: 1, gamma: 1, preset: 'none', sharpen: false, vignette: false })
  const [zoom, setZoom] = useState({ type: 'in', amount: 1.2 })
  const [fades, setFades] = useState({ fade_in: 0.5, fade_out: 0.5 })
  const [wm, setWm] = useState({ asset_id: null as number | null, position: 'top-right', scale: 0.12, opacity: 0.85, text: '' })
  const [mergeSel, setMergeSel] = useState<number[]>([])
  const [mergeTr, setMergeTr] = useState('fade')
  const [scenes, setScenes] = useState<[number, number][]>([])
  const [sceneDrop, setSceneDrop] = useState<number[]>([])
  const [outputs, setOutputs] = useState<Asset[]>([])
  const { data: presets } = useFetch<any>('/api/presets')
  const { data: videos, reload: reloadVideos } = useFetch<Asset[]>('/api/assets?kind=video')

  const pick = (a: Asset | null) => { setAsset(a); setIn(0); setOut(null); setRanges([]); setScenes(a?.meta?.analysis?.scenes || []); setSceneDrop([]) }
  const seek = (s: number) => { if (video.current) video.current.currentTime = s }
  const quick = (op: string, clip: any, extra: any = {}) => () => api.post<Job>('/api/tools/quick-edit', { asset_id: asset!.id, op, clip, ...extra })
  const onDone = async (j: Job) => {
    if (j.status !== 'done') return
    const ids = j.result.parts ? j.result.parts.map((p: any) => p.asset_id) : [j.result.asset_id]
    const got = await Promise.all(ids.map((id: number) => api.get<Asset>(`/api/assets/${id}`)))
    setOutputs(x => [...got, ...x]); reloadVideos()
  }
  const dur = asset?.duration || 0

  return (
    <div className="page">
      <PageHead title="Professional Editor" sub="Precise single-video operations. Every result is saved as a new file — the original stays untouched." />
      <div className="split">
        <div className="col">
          <div className="card col">
            <AssetSelect value={asset?.id ?? null} onChange={pick} kind="video" />
            <VideoPreview asset={asset} videoRef={video} onTime={setT} />
            {asset && <div className="row small muted"><Clock size={13} /> Playhead <b className="mono">{fmtTime(t)}</b> ({t.toFixed(2)}s) · {asset.width}×{asset.height} · {asset.fps.toFixed(2)} fps · {fmtTime(dur)}</div>}
          </div>
          {outputs.length > 0 && <div className="card"><div className="card-head"><h2>Results</h2></div>
            <AssetGrid assets={outputs} onSelect={a => window.open(a.urls.download)} />
            <p className="small faint" style={{ marginTop: 6 }}><Download size={12} /> Click a result to download it.</p></div>}
        </div>
        <div className="card col">
          <div className="chip-row">{TABS.map(x => <span key={x.k} className={`chip ${tab === x.k ? 'on' : ''}`} onClick={() => setTab(x.k)}><x.i size={12} /> {x.t}</span>)}</div>
          <div className="hr" style={{ margin: '4px 0' }} />
          {!asset && tab !== 'merge' && <div className="muted small">Choose a video first.</div>}

          {asset && tab === 'trim' && <>
            <h3>Trim</h3>
            <div className="grid g2">
              <label className="field">Start (s)<input type="number" step="0.01" value={inP} onChange={e => setIn(Number(e.target.value))} /></label>
              <label className="field">End (s)<input type="number" step="0.01" value={outP ?? dur} onChange={e => setOut(Number(e.target.value))} /></label>
            </div>
            <div className="row"><button className="btn sm" onClick={() => setIn(t)}>Set start = playhead</button><button className="btn sm" onClick={() => setOut(t)}>Set end = playhead</button></div>
            <JobRunner label="Export trimmed clip" start={quick('trim', { in: inP, out: outP ?? dur })} onDone={onDone} />
            <div className="hr" />
            <h3>Cut out unwanted parts</h3>
            <p className="small muted">Mark ranges to remove; the rest is joined seamlessly.</p>
            {ranges.map((r, i) => <div key={i} className="row small"><span className="mono">{fmtTime(r[0])} → {fmtTime(r[1])}</span><span className="spacer" />
              <button className="btn ghost sm icon" onClick={() => setRanges(x => x.filter((_, j) => j !== i))}><Trash2 size={13} /></button></div>)}
            <button className="btn sm" onClick={() => setRanges(x => [...x, [inP, outP ?? Math.min(dur, inP + 2)]])}>Add range from start/end fields</button>
            <JobRunner label={`Remove ${ranges.length} range(s)`} disabled={!ranges.length} start={quick('remove_ranges', {}, { ranges })} onDone={onDone} />
          </>}

          {asset && tab === 'scenes' && <>
            <h3>Automatic scene detection</h3>
            <JobRunner label="Detect scenes & silence" primary={false} start={() => api.post<Job>('/api/tools/analyze', { asset_id: asset.id })}
              onDone={j => j.status === 'done' && setScenes(j.result.scenes || [])} />
            {scenes.length > 0 && <>
              <p className="small muted">{scenes.length} scenes. Tick scenes to remove, click a time to preview.</p>
              <div style={{ maxHeight: 280, overflow: 'auto' }}>
                {scenes.map((s, i) => <label key={i} className="check small" style={{ display: 'flex', padding: '3px 0' }}>
                  <input type="checkbox" checked={sceneDrop.includes(i)} onChange={e => setSceneDrop(x => e.target.checked ? [...x, i] : x.filter(y => y !== i))} />
                  Scene {i + 1}: <a onClick={() => seek(s[0])} className="mono">{fmtTime(s[0])} – {fmtTime(s[1])}</a> <span className="faint">({(s[1] - s[0]).toFixed(1)}s)</span></label>)}
              </div>
              <JobRunner label={`Remove ${sceneDrop.length} scene(s)`} disabled={!sceneDrop.length} start={quick('remove_ranges', {}, { ranges: sceneDrop.map(i => scenes[i]) })} onDone={onDone} />
            </>}
          </>}

          {asset && tab === 'speed' && <>
            <h3>Speed & slow motion</h3>
            <Slider label="Speed" value={speed} min={0.25} max={4} step={0.05} onChange={setSpeed} fmt={v => `${v.toFixed(2)}×`} />
            <div className="chip-row">{[0.25, 0.5, 0.75, 1, 1.5, 2, 4].map(v => <span key={v} className={`chip ${speed === v ? 'on' : ''}`} onClick={() => setSpeed(v)}>{v}×</span>)}</div>
            {speed < 1 && <label className="check"><input type="checkbox" checked={smooth} onChange={e => setSmooth(e.target.checked)} />Smooth slow motion (motion interpolation — slow to render)</label>}
            <p className="small muted">Audio pitch is preserved. Result length: {fmtTime(((outP ?? dur) - inP) / speed)}</p>
            <JobRunner label="Apply speed" start={quick('speed', { in: inP, out: outP ?? dur, speed, smooth_slowmo: smooth })} onDone={onDone} />
          </>}

          {asset && tab === 'crop' && <>
            <h3>Crop</h3>
            <div className="grid g2">
              <Slider label="Left" value={crop.x} min={0} max={0.9} onChange={v => setCrop(c => ({ ...c, x: v, w: Math.min(c.w, 1 - v) }))} fmt={v => `${Math.round(v * 100)}%`} />
              <Slider label="Top" value={crop.y} min={0} max={0.9} onChange={v => setCrop(c => ({ ...c, y: v, h: Math.min(c.h, 1 - v) }))} fmt={v => `${Math.round(v * 100)}%`} />
              <Slider label="Width" value={crop.w} min={0.1} max={1 - crop.x} onChange={v => setCrop(c => ({ ...c, w: v }))} fmt={v => `${Math.round(v * 100)}%`} />
              <Slider label="Height" value={crop.h} min={0.1} max={1 - crop.y} onChange={v => setCrop(c => ({ ...c, h: v }))} fmt={v => `${Math.round(v * 100)}%`} />
            </div>
            <h3>Rotate & flip</h3>
            <div className="chip-row">{[0, 90, 180, 270].map(r => <span key={r} className={`chip ${rotate === r ? 'on' : ''}`} onClick={() => setRotate(r)}>{r}°</span>)}</div>
            <div className="row"><label className="check"><input type="checkbox" checked={flipH} onChange={e => setFlipH(e.target.checked)} />Flip horizontal</label>
              <label className="check"><input type="checkbox" checked={flipV} onChange={e => setFlipV(e.target.checked)} />Flip vertical</label></div>
            <JobRunner label="Apply crop / rotate" start={quick('crop_rotate', { crop, rotate, flip_h: flipH, flip_v: flipV })} onDone={onDone} />
          </>}

          {asset && tab === 'color' && <>
            <h3>Colour grading</h3>
            <label className="field">Look preset<select value={color.preset} onChange={e => setColor(c => ({ ...c, preset: e.target.value }))}>
              {(presets?.color_presets || []).map((p: string) => <option key={p}>{p}</option>)}</select></label>
            <Slider label="Brightness" value={color.brightness} min={-0.3} max={0.3} onChange={v => setColor(c => ({ ...c, brightness: v }))} />
            <Slider label="Contrast" value={color.contrast} min={0.5} max={1.8} onChange={v => setColor(c => ({ ...c, contrast: v }))} />
            <Slider label="Saturation" value={color.saturation} min={0} max={2.5} onChange={v => setColor(c => ({ ...c, saturation: v }))} />
            <Slider label="Gamma" value={color.gamma} min={0.5} max={2} onChange={v => setColor(c => ({ ...c, gamma: v }))} />
            <div className="row"><label className="check"><input type="checkbox" checked={color.sharpen} onChange={e => setColor(c => ({ ...c, sharpen: e.target.checked }))} />Sharpen</label>
              <label className="check"><input type="checkbox" checked={color.vignette} onChange={e => setColor(c => ({ ...c, vignette: e.target.checked }))} />Cinematic vignette</label></div>
            <JobRunner label="Apply colour grade" start={quick('color', { color })} onDone={onDone} />
          </>}

          {asset && tab === 'zoom' && <>
            <h3>Zoom effect</h3>
            <div className="chip-row">{['in', 'out', 'punch'].map(z => <span key={z} className={`chip ${zoom.type === z ? 'on' : ''}`} onClick={() => setZoom(x => ({ ...x, type: z }))}>{z === 'in' ? 'Slow zoom in' : z === 'out' ? 'Slow zoom out' : 'Punch-in'}</span>)}</div>
            <Slider label="Amount" value={zoom.amount} min={1.05} max={2} onChange={v => setZoom(x => ({ ...x, amount: v }))} fmt={v => `${v.toFixed(2)}×`} />
            <h3>Fades</h3>
            <Slider label="Fade in (s)" value={fades.fade_in} min={0} max={3} step={0.1} onChange={v => setFades(f => ({ ...f, fade_in: v }))} />
            <Slider label="Fade out (s)" value={fades.fade_out} min={0} max={3} step={0.1} onChange={v => setFades(f => ({ ...f, fade_out: v }))} />
            <JobRunner label="Apply zoom & fades" start={quick('zoom', { zoom, ...fades, in: inP, out: outP ?? dur })} onDone={onDone} />
          </>}

          {asset && tab === 'stabilize' && <>
            <h3>Stabilisation</h3>
            <p className="small muted">Two-pass vid.stab analysis removes hand-shake; edges are slightly zoomed to hide borders.</p>
            <JobRunner label="Stabilise video" start={quick('stabilize', { stabilize: true, in: inP, out: outP ?? dur })} onDone={onDone} />
          </>}

          {asset && tab === 'watermark' && <>
            <h3>Logo / watermark</h3>
            <AssetSelect value={wm.asset_id} onChange={a => setWm(w => ({ ...w, asset_id: a?.id ?? null }))} kind="image" label="Logo image (upload PNG in Video Upload)" allowEmpty />
            <label className="field">Position<select value={wm.position} onChange={e => setWm(w => ({ ...w, position: e.target.value }))}>
              {['top-left', 'top-right', 'bottom-left', 'bottom-right', 'center'].map(p => <option key={p}>{p}</option>)}</select></label>
            <Slider label="Size" value={wm.scale} min={0.05} max={0.4} onChange={v => setWm(w => ({ ...w, scale: v }))} fmt={v => `${Math.round(v * 100)}% width`} />
            <Slider label="Opacity" value={wm.opacity} min={0.1} max={1} onChange={v => setWm(w => ({ ...w, opacity: v }))} />
            <label className="field">Text title (optional, shown for first 4 s)<input value={wm.text} onChange={e => setWm(w => ({ ...w, text: e.target.value }))} placeholder="e.g. সোভা মার্ট — নতুন কালেকশন" /></label>
            <JobRunner label="Add watermark" disabled={!wm.asset_id && !wm.text}
              start={quick('effects', {}, { overlays: { watermark: wm.asset_id ? { asset_id: wm.asset_id, position: wm.position, scale: wm.scale, opacity: wm.opacity } : null,
                texts: wm.text ? [{ text: wm.text, start: 0.3, end: 4, position: 'bottom', box: true }] : [] } })} onDone={onDone} />
          </>}

          {asset && tab === 'split' && <>
            <h3>Split at playhead</h3>
            <p className="small muted">Creates two new files: 0 → {t.toFixed(2)}s and {t.toFixed(2)}s → end.</p>
            <JobRunner label={`Split at ${fmtTime(t)}`} disabled={t <= 0 || t >= dur} start={() => api.post<Job>('/api/tools/split', { asset_id: asset.id, at: t })} onDone={onDone} />
          </>}

          {tab === 'merge' && <>
            <h3>Merge / join videos</h3>
            <p className="small muted">Click videos in order. Different sizes are fitted with a blurred background.</p>
            <div style={{ maxHeight: 300, overflow: 'auto' }}>
              <AssetGrid assets={videos || []} selected={mergeSel} onSelect={a => setMergeSel(s => s.includes(a.id) ? s.filter(x => x !== a.id) : [...s, a.id])} />
            </div>
            {mergeSel.length > 0 && <div className="small">Order: {mergeSel.map((id, i) => <span key={id} className="badge" style={{ marginRight: 4 }}>{i + 1}. {videos?.find(v => v.id === id)?.filename}</span>)}</div>}
            <label className="field">Transition<select value={mergeTr} onChange={e => setMergeTr(e.target.value)}>
              <option value="none">Hard cut</option>{(presets?.transitions || []).map((p: string) => <option key={p}>{p}</option>)}</select></label>
            <JobRunner label={`Merge ${mergeSel.length} videos`} disabled={mergeSel.length < 2}
              start={() => api.post<Job>('/api/tools/merge', { asset_ids: mergeSel, transition: mergeTr, name: 'Merged video' })}
              onDone={async j => { if (j.status === 'done') { const a = await api.get<Asset>(`/api/assets/${j.result.asset_id}`); setOutputs(x => [a, ...x]) } }} />
          </>}

          {asset && tab === 'compress' && <>
            <h3>Compress</h3>
            <p className="small muted">H.264 re-encode with quality-based rate control (CRF 26), max 1080p. Typically 40–80% smaller.</p>
            <JobRunner label="Compress video" start={() => api.post<Job>('/api/tools/compress', { asset_id: asset.id })} onDone={onDone} />
          </>}
        </div>
      </div>
    </div>
  )
}
