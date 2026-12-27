import { useEffect, useRef, useState } from 'react'
import { Download, Plus, Save, Trash2, Upload, Wand2 } from 'lucide-react'
import { api, getToken, type Asset, type Job, type Segment } from '../api'
import { AssetSelect, JobRunner, PageHead, VideoPreview, errText, useFetch, useToast } from '../components'

export default function SubtitleStudio() {
  const toast = useToast()
  const [asset, setAsset] = useState<Asset | null>(null)
  const [tid, setTid] = useState<number | null>(null)
  const [segs, setSegs] = useState<Segment[]>([])
  const [lang, setLang] = useState('')
  const [dirty, setDirty] = useState(false)
  const [t, setT] = useState(0)
  const [opts, setOpts] = useState({ language: 'bn', model: '', task: 'transcribe' })
  const [offset, setOffset] = useState(0)
  const [scale, setScale] = useState(1)
  const [target, setTarget] = useState('en')
  const video = useRef<HTMLVideoElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const { data: full, reload } = useFetch<Asset>(asset ? `/api/assets/${asset.id}` : null, [asset?.id])
  const { data: settings } = useFetch<any>('/api/settings')

  const open = async (id: number) => {
    const d = await api.get<any>(`/api/transcripts/${id}`)
    setTid(id); setSegs(d.segments); setLang(d.language); setDirty(false)
  }
  useEffect(() => { if (full?.transcripts?.length && !tid) open(full.transcripts[0].id) }, [full]) // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (i: number, patch: Partial<Segment>) => { setSegs(s => s.map((x, j) => j === i ? { ...x, ...patch } : x)); setDirty(true) }
  const save = async () => {
    try { await api.put(`/api/transcripts/${tid}`, { segments: segs, language: lang }); setDirty(false); toast('ok', 'Subtitles saved') } catch (e) { toast('err', errText(e)) }
  }
  const afterJob = async (j: Job) => { if (j.status === 'done') { await reload(); open(j.result.transcript_id) } }
  const download = async (fmt: string) => {
    const r = await fetch(`/api/transcripts/${tid}/export?fmt=${fmt}`, { headers: { Authorization: `Bearer ${getToken()}` } })
    const blob = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `subtitles_${lang}.${fmt}`; a.click()
  }
  const active = segs.findIndex(s => t >= s.start && t <= s.end)

  return (
    <div className="page">
      <PageHead title="Subtitle Studio" sub="Whisper speech-to-text with word timing, manual editing, timing correction, translation and SRT/VTT export." />
      <div className="split">
        <div className="col">
          <div className="card col">
            <AssetSelect value={asset?.id ?? null} onChange={a => { setAsset(a); setTid(null); setSegs([]) }} />
            <div style={{ position: 'relative' }}>
              <VideoPreview asset={asset} videoRef={video} onTime={setT} />
              {active >= 0 && <div style={{ position: 'absolute', bottom: 56, left: 0, right: 0, textAlign: 'center', pointerEvents: 'none' }}>
                <span style={{ background: 'rgba(0,0,0,.7)', padding: '4px 10px', borderRadius: 4, fontSize: 18, fontWeight: 600 }}>{segs[active].text}</span></div>}
            </div>
          </div>
          {tid && <div className="card">
            <div className="card-head"><h2>Transcript #{tid} <span className="badge">{lang}</span></h2>
              <div className="row">
                <button className="btn sm" onClick={() => { const i = Math.max(0, active); setSegs(s => [...s.slice(0, i + 1), { start: t, end: t + 2, text: '' }, ...s.slice(i + 1)].sort((a, b) => a.start - b.start)); setDirty(true) }}><Plus size={13} />Line at playhead</button>
                <button className="btn sm primary" disabled={!dirty} onClick={save}><Save size={13} />Save</button>
              </div></div>
            <div style={{ maxHeight: 480, overflow: 'auto' }}>
              {segs.map((s, i) => (
                <div key={i} className={`seg-row ${i === active ? 'active' : ''}`}>
                  <input type="number" step="0.01" value={s.start} onChange={e => edit(i, { start: Number(e.target.value) })} onFocus={() => { if (video.current) video.current.currentTime = s.start }} />
                  <input type="number" step="0.01" value={s.end} onChange={e => edit(i, { end: Number(e.target.value) })} />
                  <textarea value={s.text} onChange={e => edit(i, { text: e.target.value })} onFocus={() => { if (video.current) video.current.currentTime = s.start }} />
                  <button className="btn ghost sm icon" onClick={() => { setSegs(x => x.filter((_, j) => j !== i)); setDirty(true) }}><Trash2 size={12} /></button>
                </div>))}
            </div>
          </div>}
        </div>

        <div className="col">
          <div className="card col">
            <h2>Automatic subtitles</h2>
            <div className="grid g2">
              <label className="field">Spoken language<select value={opts.language} onChange={e => setOpts({ ...opts, language: e.target.value })}>
                <option value="">Auto-detect</option><option value="bn">Bengali</option><option value="hi">Hindi</option><option value="en">English</option></select></label>
              <label className="field">Model<select value={opts.model} onChange={e => setOpts({ ...opts, model: e.target.value })}>
                <option value="">Recommended</option>{['tiny', 'base', 'small', 'medium', 'large-v3-turbo', 'large-v3'].map(m => <option key={m}>{m}</option>)}</select></label>
            </div>
            <label className="check"><input type="checkbox" checked={opts.task === 'translate'} onChange={e => setOpts({ ...opts, task: e.target.checked ? 'translate' : 'transcribe' })} />Translate speech directly to English subtitles</label>
            <JobRunner label="Generate subtitles" disabled={!asset?.has_audio} start={() => api.post<Job>('/api/ai/transcribe', { asset_id: asset!.id, ...opts, model: opts.model || null })} onDone={afterJob} />
            {!!full?.transcripts?.length && <label className="field">Open transcript<select value={tid ?? ''} onChange={e => open(Number(e.target.value))}>
              {full.transcripts.map(x => <option key={x.id} value={x.id}>#{x.id} {x.language} · {x.source} · {x.segments} lines</option>)}</select></label>}
            <input ref={file} type="file" hidden accept=".srt,.vtt" onChange={async e => {
              const f = e.target.files?.[0]; if (!f || !asset) return
              try { const r = await api.post<any>('/api/transcripts/import', { asset_id: asset.id, language: opts.language, content: await f.text() }); await reload(); open(r.id); toast('ok', `Imported ${r.segments} lines`) } catch (er) { toast('err', errText(er)) }
              e.target.value = ''
            }} />
            <button className="btn sm" disabled={!asset} onClick={() => file.current?.click()}><Upload size={13} />Import SRT / VTT</button>
          </div>
          {tid && <>
            <div className="card col">
              <h2>Timing correction</h2>
              <div className="grid g2">
                <label className="field">Shift (s, + = later)<input type="number" step="0.05" value={offset} onChange={e => setOffset(Number(e.target.value))} /></label>
                <label className="field">Stretch (drift)<input type="number" step="0.001" value={scale} onChange={e => setScale(Number(e.target.value))} /></label>
              </div>
              <button className="btn sm" disabled={dirty} onClick={async () => { try { await api.post(`/api/transcripts/${tid}/timing`, { offset, scale }); open(tid); toast('ok', 'Timing corrected') } catch (e) { toast('err', errText(e)) } }}>Apply timing fix</button>
              {dirty && <span className="small faint">Save edits first.</span>}
            </div>
            <div className="card col">
              <h2>AI tools</h2>
              {!settings?.llm_available && <div className="alert warn small">Needs ANTHROPIC_API_KEY in backend/.env.</div>}
              <JobRunner label="AI proofread (fix spelling)" primary={false} icon={<Wand2 size={14} />} disabled={!settings?.llm_available || dirty}
                start={() => api.post<Job>('/api/ai/correct-transcript', { transcript_id: tid })} onDone={afterJob} />
              <label className="field">Translate to<select value={target} onChange={e => setTarget(e.target.value)}><option value="bn">Bengali</option><option value="hi">Hindi</option><option value="en">English</option></select></label>
              <JobRunner label="Translate subtitles" primary={false} disabled={!settings?.llm_available || dirty} start={() => api.post<Job>('/api/ai/translate', { transcript_id: tid, target })} onDone={afterJob} />
            </div>
            <div className="card row">
              <button className="btn sm" onClick={() => download('srt')}><Download size={13} />SRT</button>
              <button className="btn sm" onClick={() => download('vtt')}><Download size={13} />VTT</button>
              <button className="btn sm" onClick={() => download('txt')}><Download size={13} />Text</button>
            </div>
          </>}
        </div>
      </div>
    </div>
  )
}
