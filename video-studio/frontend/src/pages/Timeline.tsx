import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Copy, Download, Music, Pause, Play, Plus, Redo2, Save, Scissors, Trash2, Type, Undo2, Film } from 'lucide-react'
import { api, fmtTime, uid, type Asset, type Clip, type Job, type Project, type Timeline } from '../api'
import { AssetGrid, AssetSelect, JobRunner, Modal, PageHead, Slider, errText, useFetch, useToast } from '../components'

const ASPECTS: Record<string, [number, number]> = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350] }

function clipLen(c: Clip, a?: Asset) {
  if (!a) return 0
  if (a.kind === 'image') return c.image_duration ?? 3
  return Math.max(0.05, ((c.out ?? a.duration) - (c.in || 0)) / (c.speed || 1))
}

export default function TimelinePage() {
  const { id } = useParams()
  const nav = useNavigate()
  const toast = useToast()
  const { data: projects, reload: reloadProjects } = useFetch<Project[]>('/api/projects')
  const [project, setProject] = useState<Project | null>(null)
  const [tl, setTl] = useState<Timeline | null>(null)
  const [assets, setAssets] = useState<Record<number, Asset>>({})
  const [sel, setSel] = useState<number>(-1)
  const [undo, setUndo] = useState<Timeline[]>([])
  const [redo, setRedo] = useState<Timeline[]>([])
  const [dirty, setDirty] = useState(false)
  const [pps, setPps] = useState(14) // pixels per second
  const [playing, setPlaying] = useState(false)
  const [srcTime, setSrcTime] = useState(0)
  const [showExport, setShowExport] = useState(false)
  const [newName, setNewName] = useState('')
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  const { data: library } = useFetch<Asset[]>('/api/assets?kind=video,image')
  const { data: presets } = useFetch<any>('/api/presets')

  const load = useCallback(async (pid: number) => {
    try {
      const p = await api.get<Project>(`/api/projects/${pid}`)
      setProject(p); setTl(p.timeline!); setAssets(p.assets || {}); setSel(p.timeline!.clips.length ? 0 : -1); setUndo([]); setRedo([]); setDirty(false)
    } catch (e) { toast('err', errText(e)) }
  }, [toast])
  useEffect(() => { if (id) load(Number(id)) }, [id, load])

  const change = (fn: (t: Timeline) => Timeline) => {
    if (!tl) return
    setUndo(u => [...u.slice(-50), tl]); setRedo([])
    setTl(fn(structuredClone(tl))); setDirty(true)
  }
  const save = async () => {
    if (!project || !tl) return
    try { const p = await api.patch<Project>(`/api/projects/${project.id}`, { timeline: tl }); setProject(p); setAssets(a => ({ ...a, ...(p.assets || {}) })); setDirty(false); toast('ok', 'Timeline saved') }
    catch (e) { toast('err', errText(e)) }
  }
  const addAsset = (a: Asset) => {
    setAssets(x => ({ ...x, [a.id]: a }))
    change(t => { t.clips.push({ id: uid(), asset_id: a.id, in: 0, out: a.kind === 'image' ? null : a.duration, speed: 1, volume: 1, image_duration: a.kind === 'image' ? 4 : undefined, transition: { type: 'none', duration: 0.5 } }); return t })
    setSel(tl ? tl.clips.length : 0)
  }
  const clip = tl && sel >= 0 ? tl.clips[sel] : null
  const clipAsset = clip ? assets[clip.asset_id] : undefined
  const upd = (patch: Partial<Clip>) => change(t => { t.clips[sel] = { ...t.clips[sel], ...patch }; return t })

  // ---- preview: play the selected clip's in→out range from the proxy; "play all" walks the timeline
  useEffect(() => {
    const v = video.current
    if (!v || !clip || !clipAsset || clipAsset.kind !== 'video') return
    v.currentTime = clip.in || 0
    v.playbackRate = Math.min(4, Math.max(0.25, clip.speed || 1))
    if (playing) v.play().catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, clipAsset?.id])
  const onTime = () => {
    const v = video.current
    if (!v || !clip) return
    setSrcTime(v.currentTime)
    const out = clip.out ?? clipAsset?.duration ?? 0
    if (v.currentTime >= out - 0.03) {
      if (playing && tl && sel < tl.clips.length - 1) setSel(sel + 1)
      else { v.pause(); setPlaying(false) }
    }
  }
  const togglePlay = () => {
    const v = video.current
    if (!v) return
    if (playing) { v.pause(); setPlaying(false) } else { v.play().catch(() => {}); setPlaying(true) }
  }

  const splitAtPlayhead = () => {
    if (!clip || !clipAsset || clipAsset.kind !== 'video') return
    const at = srcTime
    if (at <= (clip.in || 0) + 0.1 || at >= (clip.out ?? clipAsset.duration) - 0.1) { toast('err', 'Move the playhead inside the selected clip'); return }
    change(t => { const c = t.clips[sel]; t.clips.splice(sel, 1, { ...c, out: at, transition: { type: 'none', duration: 0.5 } }, { ...structuredClone(c), id: uid(), in: at }); return t })
  }
  const move = (dir: number) => change(t => { const j = sel + dir; if (j < 0 || j >= t.clips.length) return t; [t.clips[sel], t.clips[j]] = [t.clips[j], t.clips[sel]]; setSel(j); return t })
  const dropOn = (target: number) => {
    if (dragIdx === null || dragIdx === target) return
    change(t => { const [c] = t.clips.splice(dragIdx, 1); t.clips.splice(target, 0, c); return t })
    setSel(target); setDragIdx(null)
  }

  const total = useMemo(() => tl ? tl.clips.reduce((s, c, i) => s + clipLen(c, assets[c.asset_id]) - (i < tl.clips.length - 1 && c.transition?.type && c.transition.type !== 'none' ? c.transition.duration : 0), 0) : 0, [tl, assets])
  const offsets = useMemo(() => { let acc = 0; return (tl?.clips || []).map(c => { const o = acc; acc += clipLen(c, assets[c.asset_id]); return o }) }, [tl, assets])
  const aspect = tl ? (Object.entries(ASPECTS).find(([, [w, h]]) => Math.abs(w / h - tl.settings.width / tl.settings.height) < 0.02)?.[0] || '16:9') : '16:9'

  if (!id) {
    return (
      <div className="page">
        <PageHead title="Video Timeline" sub="Multi-clip editing workspace with transitions, music, titles and subtitles." />
        <div className="split">
          <div className="card">
            <div className="card-head"><h2>Open a project</h2></div>
            {!projects?.length ? <div className="empty">No projects yet.</div> : projects.map(p => (
              <div key={p.id} className="list-item"><Film size={16} /><div style={{ flex: 1 }}><b>{p.name}</b><div className="small muted">{p.clip_count} clips · {fmtTime(p.duration)}</div></div>
                <button className="btn sm" onClick={() => nav(`/timeline/${p.id}`)}>Open</button></div>))}
          </div>
          <div className="card col">
            <h2>New project</h2>
            <label className="field">Name<input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Diwali gift collection" /></label>
            <button className="btn primary" disabled={!newName.trim()} onClick={async () => { const p = await api.post<Project>('/api/projects', { name: newName.trim() }); reloadProjects(); nav(`/timeline/${p.id}`) }}><Plus size={15} />Create project</button>
          </div>
        </div>
      </div>
    )
  }
  if (!tl || !project) return <div className="page muted">Loading…</div>

  return (
    <div className="page" style={{ maxWidth: 1700 }}>
      <PageHead title={project.name} sub={`${tl.clips.length} clips · ${fmtTime(total)} · ${tl.settings.width}×${tl.settings.height} @ ${tl.settings.fps} fps${dirty ? ' · unsaved changes' : ''}`}>
        <button className="btn icon" title="Undo" disabled={!undo.length} onClick={() => { setRedo(r => [...r, tl]); setTl(undo[undo.length - 1]); setUndo(u => u.slice(0, -1)); setDirty(true) }}><Undo2 size={15} /></button>
        <button className="btn icon" title="Redo" disabled={!redo.length} onClick={() => { setUndo(u => [...u, tl]); setTl(redo[redo.length - 1]); setRedo(r => r.slice(0, -1)); setDirty(true) }}><Redo2 size={15} /></button>
        <button className="btn" disabled={!dirty} onClick={save}><Save size={15} />Save</button>
        <button className="btn primary" disabled={!tl.clips.length} onClick={async () => { if (dirty) await save(); setShowExport(true) }}><Download size={15} />Export</button>
      </PageHead>

      <div className="split" style={{ gridTemplateColumns: 'minmax(0,1fr) 340px' }}>
        <div className="col">
          <div className="player" style={{ aspectRatio: `${tl.settings.width}/${tl.settings.height}`, maxHeight: '52vh', margin: '0 auto', width: tl.settings.height > tl.settings.width ? 'auto' : '100%' }}>
            {clipAsset?.kind === 'video' && <video ref={video} src={clipAsset.has_proxy ? clipAsset.urls.proxy : clipAsset.urls.file} onTimeUpdate={onTime}
              style={{ width: '100%', height: '100%', objectFit: tl.settings.fit === 'fill' || tl.settings.fit === 'smart' ? 'cover' : 'contain', maxHeight: 'none' }} muted={clip?.mute} />}
            {clipAsset?.kind === 'image' && <img src={clipAsset.urls.file} style={{ width: '100%', height: '100%', objectFit: 'contain', maxHeight: 'none' }} />}
            {!clipAsset && <div className="empty" style={{ padding: 60 }}>Add clips from the media bin below</div>}
            {clip?.text?.map((t, i) => (srcTime - (clip.in || 0)) >= t.start && (srcTime - (clip.in || 0)) <= t.end &&
              <div key={i} style={{ position: 'absolute', left: 0, right: 0, textAlign: 'center', top: t.position === 'top' ? '8%' : t.position === 'bottom' ? '80%' : '45%', fontWeight: 700, fontSize: 22, textShadow: '0 2px 6px #000', color: t.color || '#fff' }}>{t.text}</div>)}
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn" onClick={togglePlay} disabled={!clipAsset || clipAsset.kind !== 'video'}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? 'Pause' : 'Play from clip'}</button>
            <span className="mono small muted">source {srcTime.toFixed(2)}s</span>
          </div>

          <div className="timeline">
            <div className="tl-toolbar">
              <button className="btn sm" onClick={splitAtPlayhead} disabled={!clip}><Scissors size={13} />Split at playhead</button>
              <button className="btn sm icon" title="Move left" onClick={() => move(-1)} disabled={sel <= 0}><ArrowLeft size={13} /></button>
              <button className="btn sm icon" title="Move right" onClick={() => move(1)} disabled={sel < 0 || sel >= tl.clips.length - 1}><ArrowRight size={13} /></button>
              <button className="btn sm icon" title="Duplicate" disabled={!clip} onClick={() => change(t => { t.clips.splice(sel + 1, 0, { ...structuredClone(t.clips[sel]), id: uid() }); return t })}><Copy size={13} /></button>
              <button className="btn sm icon danger" title="Delete clip" disabled={!clip} onClick={() => { change(t => { t.clips.splice(sel, 1); return t }); setSel(s => Math.max(-1, s - 1)) }}><Trash2 size={13} /></button>
              <span className="spacer" />
              <span className="small faint">Zoom</span><input type="range" min={4} max={60} value={pps} onChange={e => setPps(Number(e.target.value))} style={{ width: 120 }} />
            </div>
            <div className="tl-scroll">
              <div style={{ width: Math.max(600, total * pps + 80), position: 'relative' }}>
                <div className="tl-ruler">{Array.from({ length: Math.ceil(total / (pps < 10 ? 10 : 5)) + 1 }, (_, i) => i * (pps < 10 ? 10 : 5)).map(s => <span key={s} style={{ left: s * pps }}>{fmtTime(s)}</span>)}</div>
                <div className="tl-track">
                  {tl.clips.map((c, i) => {
                    const a = assets[c.asset_id]; const w = clipLen(c, a) * pps
                    const strip = a?.meta?.filmstrip ? a.urls.filmstrip : a?.urls.thumb
                    return (
                      <div key={c.id} draggable onDragStart={() => setDragIdx(i)} onDragOver={e => e.preventDefault()} onDrop={() => dropOn(i)}
                        className={`tl-clip ${i === sel ? 'selected' : ''}`} onClick={() => setSel(i)} title={a?.filename}
                        style={{ left: offsets[i] * pps, width: Math.max(8, w - 2), backgroundImage: strip ? `url(${strip})` : undefined }}>
                        <span className="lbl">{c.label || a?.filename}{c.speed && c.speed !== 1 ? ` · ${c.speed}×` : ''}</span>
                        {c.transition && c.transition.type !== 'none' && i < tl.clips.length - 1 && <span className="tr">{c.transition.type}</span>}
                      </div>)
                  })}
                </div>
                <div className="tl-track audio">
                  {tl.audio.map((m, i) => <div key={i} className="tl-audio" style={{ left: m.start * pps, width: Math.max(40, (total - m.start) * pps) }}><Music size={10} /> {assets[m.asset_id]?.filename || 'Music'} · vol {Math.round(m.volume * 100)}%{m.duck ? ' · ducked' : ''}</div>)}
                  {!tl.audio.length && <span className="tl-track-label">Music track — add in the panel →</span>}
                </div>
                <div className="tl-track audio" style={{ height: 18 }}>
                  {tl.subtitles?.cues.map((c, i) => <div key={i} className="tl-subs" style={{ left: c.start * pps, width: Math.max(2, (c.end - c.start) * pps) }} title={c.text} />)}
                  {!tl.subtitles && <span className="tl-track-label">Subtitle track</span>}
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h2>Media bin</h2><p>Click to append to the timeline. Upload more in Video Upload.</p></div>
            <div style={{ maxHeight: 260, overflow: 'auto' }}><AssetGrid assets={library || []} onSelect={addAsset} /></div>
          </div>
        </div>

        <div className="col">
          {clip && clipAsset ? (
            <div className="card col">
              <div className="card-head"><h2>Clip {sel + 1}</h2><span className="badge">{clipAsset.kind}</span></div>
              <div className="small ellipsis muted">{clipAsset.filename}</div>
              {clipAsset.kind === 'video' ? <>
                <div className="grid g2">
                  <label className="field">In (s)<input type="number" step="0.01" value={clip.in} onChange={e => upd({ in: Number(e.target.value) })} /></label>
                  <label className="field">Out (s)<input type="number" step="0.01" value={clip.out ?? clipAsset.duration} onChange={e => upd({ out: Number(e.target.value) })} /></label>
                </div>
                <div className="row"><button className="btn sm" onClick={() => upd({ in: srcTime })}>In = playhead</button><button className="btn sm" onClick={() => upd({ out: srcTime })}>Out = playhead</button></div>
                <Slider label="Speed" value={clip.speed || 1} min={0.25} max={4} step={0.05} onChange={v => upd({ speed: v })} fmt={v => `${v.toFixed(2)}×`} />
                <Slider label="Volume" value={clip.volume ?? 1} min={0} max={2} step={0.05} onChange={v => upd({ volume: v })} fmt={v => `${Math.round(v * 100)}%`} />
                <div className="row"><label className="check"><input type="checkbox" checked={!!clip.mute} onChange={e => upd({ mute: e.target.checked })} />Mute</label>
                  <label className="check"><input type="checkbox" checked={!!clip.stabilize} onChange={e => upd({ stabilize: e.target.checked })} />Stabilise</label></div>
              </> : <Slider label="Duration" value={clip.image_duration ?? 3} min={0.5} max={20} step={0.5} onChange={v => upd({ image_duration: v })} fmt={v => `${v}s`} />}
              <div className="hr" />
              <label className="field">Transition to next clip<select value={clip.transition?.type || 'none'} onChange={e => upd({ transition: { type: e.target.value, duration: clip.transition?.duration ?? 0.5 } })}>
                <option value="none">Cut</option>{(presets?.transitions || []).map((t: string) => <option key={t}>{t}</option>)}</select></label>
              {clip.transition && clip.transition.type !== 'none' && <Slider label="Transition length" value={clip.transition.duration} min={0.1} max={2} step={0.05} onChange={v => upd({ transition: { ...clip.transition!, duration: v } })} fmt={v => `${v.toFixed(2)}s`} />}
              <div className="grid g2">
                <Slider label="Fade in" value={clip.fade_in || 0} min={0} max={3} step={0.1} onChange={v => upd({ fade_in: v })} fmt={v => `${v}s`} />
                <Slider label="Fade out" value={clip.fade_out || 0} min={0} max={3} step={0.1} onChange={v => upd({ fade_out: v })} fmt={v => `${v}s`} />
              </div>
              <div className="hr" />
              <label className="field">Colour look<select value={clip.color?.preset || 'none'} onChange={e => upd({ color: { ...clip.color, preset: e.target.value } })}>
                {(presets?.color_presets || []).map((p: string) => <option key={p}>{p}</option>)}</select></label>
              <Slider label="Brightness" value={clip.color?.brightness ?? 0} min={-0.3} max={0.3} onChange={v => upd({ color: { ...clip.color, brightness: v } })} />
              <Slider label="Contrast" value={clip.color?.contrast ?? 1} min={0.5} max={1.8} onChange={v => upd({ color: { ...clip.color, contrast: v } })} />
              <Slider label="Saturation" value={clip.color?.saturation ?? 1} min={0} max={2.5} onChange={v => upd({ color: { ...clip.color, saturation: v } })} />
              <label className="field">Zoom<select value={clip.zoom?.type || 'none'} onChange={e => upd({ zoom: { type: e.target.value as any, amount: clip.zoom?.amount ?? 1.15 } })}>
                <option value="none">None</option><option value="in">Slow zoom in</option><option value="out">Slow zoom out</option><option value="punch">Punch-in</option></select></label>
              <label className="field">Rotate<select value={clip.rotate || 0} onChange={e => upd({ rotate: Number(e.target.value) })}>{[0, 90, 180, 270].map(r => <option key={r} value={r}>{r}°</option>)}</select></label>
              <div className="hr" />
              <b className="small">Green screen</b>
              <label className="check"><input type="checkbox" checked={!!clip.chroma} onChange={e => upd({ chroma: e.target.checked ? { color: '0x00FF00', similarity: 0.15, blend: 0.06, background_color: 'black' } : null })} />Remove green/blue background</label>
              {clip.chroma && <>
                <label className="field">Key colour<select value={clip.chroma.color} onChange={e => upd({ chroma: { ...clip.chroma!, color: e.target.value } })}><option value="0x00FF00">Green</option><option value="0x0000FF">Blue</option></select></label>
                <Slider label="Similarity" value={clip.chroma.similarity} min={0.01} max={0.5} onChange={v => upd({ chroma: { ...clip.chroma!, similarity: v } })} />
                <AssetSelect value={clip.chroma.background_asset_id ?? null} onChange={a => upd({ chroma: { ...clip.chroma!, background_asset_id: a?.id ?? null } })} label="Background" allowEmpty />
              </>}
              <div className="hr" />
              <div className="row"><b className="small"><Type size={12} /> Text on this clip</b><span className="spacer" />
                <button className="btn sm" onClick={() => upd({ text: [...(clip.text || []), { text: 'Title', start: 0, end: 3, position: 'center', box: true }] })}><Plus size={12} />Add</button></div>
              {clip.text?.map((t, i) => (
                <div key={i} className="col" style={{ gap: 6, borderLeft: '2px solid var(--line-2)', paddingLeft: 8 }}>
                  <input value={t.text} onChange={e => upd({ text: clip.text!.map((x, j) => j === i ? { ...x, text: e.target.value } : x) })} />
                  <div className="row nowrap">
                    <input type="number" step="0.1" value={t.start} onChange={e => upd({ text: clip.text!.map((x, j) => j === i ? { ...x, start: Number(e.target.value) } : x) })} />
                    <input type="number" step="0.1" value={t.end} onChange={e => upd({ text: clip.text!.map((x, j) => j === i ? { ...x, end: Number(e.target.value) } : x) })} />
                    <select value={t.position} onChange={e => upd({ text: clip.text!.map((x, j) => j === i ? { ...x, position: e.target.value } : x) })}>
                      {['top', 'center', 'lower_third', 'bottom'].map(p => <option key={p}>{p}</option>)}</select>
                    <button className="btn ghost sm icon" onClick={() => upd({ text: clip.text!.filter((_, j) => j !== i) })}><Trash2 size={12} /></button>
                  </div>
                </div>))}
            </div>
          ) : <div className="card muted small">Select a clip on the timeline to edit it.</div>}

          <ProjectPanel tl={tl} change={change} assets={assets} setAssets={setAssets} project={project} aspect={aspect} reload={() => load(project.id)} />
        </div>
      </div>
      {showExport && <ExportModal project={project} aspect={aspect} onClose={() => setShowExport(false)} />}
    </div>
  )
}

function ProjectPanel({ tl, change, assets, setAssets, project, aspect, reload }: { tl: Timeline; change: (fn: (t: Timeline) => Timeline) => void; assets: Record<number, Asset>; setAssets: (fn: (a: Record<number, Asset>) => Record<number, Asset>) => void; project: Project; aspect: string; reload: () => void }) {
  const toast = useToast()
  const [transcriptId, setTranscriptId] = useState<number | null>(null)
  const transcripts = useFetch<Asset[]>(`/api/assets?kind=video`)
  const videoIds = Array.from(new Set(tl.clips.map(c => c.asset_id)))
  const [tList, setTList] = useState<{ id: number; language: string; source: string; asset: string }[]>([])
  useEffect(() => {
    Promise.all(videoIds.map(id => api.get<Asset>(`/api/assets/${id}`))).then(rs => setTList(rs.flatMap(a => (a.transcripts || []).map(t => ({ ...t, asset: a.filename })))))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoIds.join(','), transcripts.data])
  return (
    <div className="card col">
      <h2>Project</h2>
      <label className="field">Canvas<select value={aspect} onChange={e => change(t => { const [w, h] = ASPECTS[e.target.value]; t.settings.width = w; t.settings.height = h; return t })}>
        {Object.keys(ASPECTS).map(a => <option key={a}>{a}</option>)}</select></label>
      <div className="grid g2">
        <label className="field">FPS<select value={tl.settings.fps} onChange={e => change(t => { t.settings.fps = Number(e.target.value); return t })}>{[24, 25, 30, 50, 60].map(f => <option key={f}>{f}</option>)}</select></label>
        <label className="field">Fit<select value={tl.settings.fit} onChange={e => change(t => { t.settings.fit = e.target.value; return t })}>
          <option value="fit">Letterbox</option><option value="blur">Blur fill</option><option value="fill">Crop fill</option></select></label>
      </div>
      <label className="check"><input type="checkbox" checked={tl.audio_master?.normalize ?? true} onChange={e => change(t => { t.audio_master = { ...t.audio_master, normalize: e.target.checked }; return t })} />Loudness normalise (−14 LUFS)</label>
      <label className="check"><input type="checkbox" checked={!!tl.audio_master?.denoise} onChange={e => change(t => { t.audio_master = { ...t.audio_master, denoise: e.target.checked }; return t })} />Reduce background noise</label>
      <div className="hr" />
      <b className="small"><Music size={12} /> Background music</b>
      <AssetSelect value={tl.audio[0]?.asset_id ?? null} kind="audio" label="Track" allowEmpty onChange={a => { if (a) setAssets(x => ({ ...x, [a.id]: a })); change(t => { t.audio = a ? [{ asset_id: a.id, start: 0, volume: t.audio[0]?.volume ?? 0.3, duck: true, loop: true, fade_in: 1, fade_out: 2 }] : []; return t }) }} />
      {tl.audio[0] && <>
        <Slider label="Music volume" value={tl.audio[0].volume} min={0} max={1} onChange={v => change(t => { t.audio[0].volume = v; return t })} fmt={v => `${Math.round(v * 100)}%`} />
        <label className="check"><input type="checkbox" checked={tl.audio[0].duck} onChange={e => change(t => { t.audio[0].duck = e.target.checked; return t })} />Duck under speech</label>
      </>}
      <div className="hr" />
      <b className="small">Logo / watermark</b>
      <AssetSelect value={tl.overlays?.watermark?.asset_id ?? null} kind="image" label="Logo" allowEmpty onChange={a => change(t => { t.overlays = { ...(t.overlays || { texts: [] }), watermark: a ? { asset_id: a.id, position: 'top-right', scale: 0.12, opacity: 0.85 } : null }; return t })} />
      <div className="hr" />
      <b className="small">Subtitles</b>
      {tl.subtitles ? <div className="row small"><span className="badge ok">{tl.subtitles.cues.length} cues · {tl.subtitles.language}</span>
        <label className="check"><input type="checkbox" checked={tl.subtitles.burn} onChange={e => change(t => { t.subtitles!.burn = e.target.checked; return t })} />Burn in</label>
        <button className="btn ghost sm" onClick={() => change(t => { t.subtitles = null; return t })}>Remove</button></div>
        : <div className="small muted">No subtitles on this timeline.</div>}
      <label className="field">Attach transcript<select value={transcriptId ?? ''} onChange={e => setTranscriptId(e.target.value ? Number(e.target.value) : null)}>
        <option value="">Choose…</option>{tList.map(t => <option key={t.id} value={t.id}>#{t.id} {t.language} ({t.source}) — {t.asset}</option>)}</select></label>
      <button className="btn sm" disabled={!transcriptId} onClick={async () => { try { await api.post(`/api/projects/${project.id}/subtitles`, { transcript_id: transcriptId, burn: true }); toast('ok', 'Subtitles attached'); reload() } catch (e) { toast('err', errText(e)) } }}>Attach & re-time to cuts</button>
      <div className="faint small">Create transcripts in Subtitle Studio. {Object.keys(assets).length} assets loaded.</div>
    </div>
  )
}

function ExportModal({ project, aspect, onClose }: { project: Project; aspect: string; onClose: () => void }) {
  const [o, setO] = useState({ resolution: '1080p', fps: project.timeline?.settings.fps || 30, container: 'mp4', quality: 'high', aspect, use_hw: true })
  const [out, setOut] = useState<Asset | null>(null)
  return (
    <Modal title="Export video" onClose={onClose}>
      <div className="grid g2">
        <label className="field">Resolution<select value={o.resolution} onChange={e => setO({ ...o, resolution: e.target.value })}>
          <option value="720p">720p HD</option><option value="1080p">1080p Full HD</option><option value="2k">2K (1440p)</option><option value="4k">4K (2160p)</option></select></label>
        <label className="field">Frame rate<select value={o.fps} onChange={e => setO({ ...o, fps: Number(e.target.value) })}>{[24, 25, 30, 50, 60].map(f => <option key={f} value={f}>{f} fps</option>)}</select></label>
        <label className="field">Format<select value={o.container} onChange={e => setO({ ...o, container: e.target.value })}>{['mp4', 'mov', 'mkv', 'webm', 'avi'].map(c => <option key={c} value={c}>{c.toUpperCase()}</option>)}</select></label>
        <label className="field">Quality<select value={o.quality} onChange={e => setO({ ...o, quality: e.target.value })}>{['draft', 'standard', 'high', 'max'].map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="field">Aspect<select value={o.aspect} onChange={e => setO({ ...o, aspect: e.target.value })}>{Object.keys(ASPECTS).map(a => <option key={a}>{a}</option>)}</select></label>
        <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={o.use_hw} onChange={e => setO({ ...o, use_hw: e.target.checked })} />Use GPU encoder if available</label>
      </div>
      <div className="hr" />
      <JobRunner label="Start rendering" start={() => api.post<Job>(`/api/projects/${project.id}/render`, o)}
        onDone={async j => { if (j.status === 'done') setOut(await api.get<Asset>(`/api/assets/${j.result.asset_id}`)) }} />
      {out && <div className="col" style={{ marginTop: 12 }}>
        <video src={out.urls.file} controls style={{ width: '100%', borderRadius: 8 }} />
        <a className="btn primary" href={out.urls.download}><Download size={15} />Download {out.filename}</a>
      </div>}
      <p className="faint small" style={{ marginTop: 10 }}>You can close this window — the render continues in the Rendering Queue.</p>
    </Modal>
  )
}
