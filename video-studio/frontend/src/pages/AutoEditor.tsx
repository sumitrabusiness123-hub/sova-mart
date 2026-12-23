import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, LayoutDashboard, Sparkles, Wand2 } from 'lucide-react'
import { api, fmtTime, type Asset, type Job, type Project } from '../api'
import { AssetSelect, JobRunner, PageHead, VideoPreview, useFetch } from '../components'

export default function AutoEditor() {
  const [asset, setAsset] = useState<Asset | null>(null)
  const [mode, setMode] = useState<'auto' | 'plan'>('auto')
  const [o, setO] = useState<any>({
    language: 'bn', topic: '', target_duration: '', aspect: 'auto', resolution: '1080p', remove_silence: true, remove_fillers: true,
    remove_retakes: true, transitions: true, transition_type: 'fade', jump_cut_zoom: true, music: true, music_mood: 'warm', music_volume: 0.35,
    music_asset_id: null, subtitles: true, opening: true, ending: true, color_preset: 'cinematic', denoise: true, min_silence: 0.55,
  })
  const [result, setResult] = useState<{ project?: Project; exportAsset?: Asset } | null>(null)
  const set = (k: string, v: any) => setO((x: any) => ({ ...x, [k]: v }))
  const { data: presets } = useFetch<any>('/api/presets')

  const start = () => api.post<Job>('/api/ai/autoedit', {
    asset_id: asset!.id, mode,
    options: { ...o, target_duration: o.target_duration ? Number(o.target_duration) : null, language: o.language || null },
  })
  const done = async (j: Job) => {
    if (j.status !== 'done') return
    const project = await api.get<Project>(`/api/projects/${j.result.project_id}`)
    const exportAsset = j.result.export ? await api.get<Asset>(`/api/assets/${j.result.export.asset_id}`) : undefined
    setResult({ project, exportAsset })
  }
  const plan = result?.project?.edit_plan
  return (
    <div className="page">
      <PageHead title="AI Auto Editor" sub="Upload a raw video — the AI analyses speech, silence, scenes and retakes, writes an editing plan, and renders a finished edit." />
      <div className="split">
        <div className="col">
          <div className="card col">
            <AssetSelect value={asset?.id ?? null} onChange={setAsset} kind="video" label="Raw video" />
            <VideoPreview asset={asset} />
          </div>
          {result && plan && (
            <div className="card col">
              <div className="card-head"><h2>Editing plan</h2>
                <div className="row">
                  <Link className="btn sm" to={`/timeline/${result.project!.id}`}><LayoutDashboard size={13} />Open in timeline (manual edit)</Link>
                  {result.exportAsset && <a className="btn sm primary" href={result.exportAsset.urls.download}><Download size={13} />Download</a>}
                </div></div>
              <div className="grid g4">
                <div className="stat"><b>{fmtTime(plan.summary.source_duration)}</b><span>Raw length</span></div>
                <div className="stat"><b>{fmtTime(plan.summary.edited_duration)}</b><span>Edited length</span></div>
                <div className="stat"><b>{plan.summary.removed_seconds.toFixed(1)}s</b><span>Removed</span></div>
                <div className="stat"><b>{plan.summary.kept_segments}</b><span>Clips kept</span></div>
              </div>
              {result.exportAsset && <VideoPreview asset={result.exportAsset} proxy={false} />}
              <details>
                <summary className="small muted" style={{ cursor: 'pointer' }}>Removed footage ({plan.summary.removed.length}) — original is untouched</summary>
                <table className="tbl" style={{ marginTop: 8 }}><thead><tr><th>From</th><th>To</th><th>Reason</th><th>Text</th></tr></thead><tbody>
                  {plan.summary.removed.map((r: any, i: number) => <tr key={i}><td className="mono">{fmtTime(r.start)}</td><td className="mono">{fmtTime(r.end)}</td><td>{r.reason}</td><td className="small muted">{r.text}</td></tr>)}
                </tbody></table>
              </details>
              <details>
                <summary className="small muted" style={{ cursor: 'pointer' }}>Kept clips ({plan.summary.kept.length})</summary>
                <table className="tbl" style={{ marginTop: 8 }}><thead><tr><th>From</th><th>To</th><th>Score</th><th>Dialogue</th></tr></thead><tbody>
                  {plan.summary.kept.map((r: any, i: number) => <tr key={i}><td className="mono">{fmtTime(r.start)}</td><td className="mono">{fmtTime(r.end)}</td><td>{r.score}</td><td className="small">{r.text}</td></tr>)}
                </tbody></table>
              </details>
              <div className="hr" />
              <div className="row"><h3>Generated copy</h3><span className={`badge ${plan.content_generator === 'claude' ? 'ok' : 'warn'}`}>{plan.content_generator}</span>
                <span className="spacer" /><Link to="/content" className="small">Edit in Content Writer →</Link></div>
              <div className="small"><b>Titles:</b> {plan.content.youtube_titles?.join(' · ')}</div>
              <div className="small"><b>Hook:</b> {plan.content.opening_hooks?.[0]}</div>
              <div className="small muted">{plan.content.hashtags?.join(' ')}</div>
            </div>
          )}
        </div>
        <div className="card col">
          <div className="tabs" style={{ marginBottom: 0 }}>
            <button className={mode === 'auto' ? 'active' : ''} onClick={() => setMode('auto')}><Sparkles size={13} /> AUTO EDIT</button>
            <button className={mode === 'plan' ? 'active' : ''} onClick={() => setMode('plan')}><Wand2 size={13} /> MANUAL EDIT</button>
          </div>
          <p className="small muted">{mode === 'auto' ? 'AI makes every decision and renders the final video.' : 'AI prepares the cut on the timeline; you review and change every operation before rendering.'}</p>
          <div className="grid g2">
            <label className="field">Spoken language<select value={o.language} onChange={e => set('language', e.target.value)}>
              <option value="">Auto-detect</option><option value="bn">Bengali</option><option value="hi">Hindi</option><option value="en">English</option></select></label>
            <label className="field">Target length (s)<input type="number" min={5} placeholder="no limit" value={o.target_duration} onChange={e => set('target_duration', e.target.value)} /></label>
          </div>
          <label className="field">Topic / product (helps titles & hook)<input value={o.topic} onChange={e => set('topic', e.target.value)} placeholder="e.g. Kids smart speaker toy" /></label>
          <div className="grid g2">
            <label className="field">Format<select value={o.aspect} onChange={e => set('aspect', e.target.value)}>
              <option value="auto">Match source</option><option value="16:9">16:9 YouTube</option><option value="9:16">9:16 Reels/Shorts</option><option value="1:1">1:1 Square</option><option value="4:5">4:5 Feed</option></select></label>
            <label className="field">Resolution<select value={o.resolution} onChange={e => set('resolution', e.target.value)}>
              {['720p', '1080p', '2k', '4k'].map(r => <option key={r}>{r}</option>)}</select></label>
          </div>
          <div className="hr" />
          <b className="small">Cutting</b>
          <label className="check"><input type="checkbox" checked={o.remove_silence} onChange={e => set('remove_silence', e.target.checked)} />Remove silence & long pauses</label>
          <label className="check"><input type="checkbox" checked={o.remove_fillers} onChange={e => set('remove_fillers', e.target.checked)} />Remove filler-only bits (um, আঁ, अं…)</label>
          <label className="check"><input type="checkbox" checked={o.remove_retakes} onChange={e => set('remove_retakes', e.target.checked)} />Remove repeated takes (keep the last)</label>
          <label className="check"><input type="checkbox" checked={o.jump_cut_zoom} onChange={e => set('jump_cut_zoom', e.target.checked)} />Alternate zoom on jump cuts</label>
          <label className="check"><input type="checkbox" checked={o.transitions} onChange={e => set('transitions', e.target.checked)} />Transitions at scene changes</label>
          {o.transitions && <label className="field">Transition<select value={o.transition_type} onChange={e => set('transition_type', e.target.value)}>
            {(presets?.transitions || ['fade']).map((t: string) => <option key={t}>{t}</option>)}</select></label>}
          <div className="hr" />
          <b className="small">Look & sound</b>
          <label className="field">Colour grade<select value={o.color_preset} onChange={e => set('color_preset', e.target.value)}>
            {(presets?.color_presets || ['none']).map((t: string) => <option key={t}>{t}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={o.denoise} onChange={e => set('denoise', e.target.checked)} />Clean up background noise</label>
          <label className="check"><input type="checkbox" checked={o.music} onChange={e => set('music', e.target.checked)} />Background music (ducked under speech)</label>
          {o.music && <>
            <AssetSelect value={o.music_asset_id} onChange={a => set('music_asset_id', a?.id ?? null)} kind="audio" role="music" label="Music track" allowEmpty />
            {!o.music_asset_id && <label className="field">AI music bed mood<select value={o.music_mood} onChange={e => set('music_mood', e.target.value)}>
              <option value="warm">Warm</option><option value="upbeat">Upbeat</option><option value="calm">Calm</option></select></label>}
          </>}
          <label className="check"><input type="checkbox" checked={o.subtitles} onChange={e => set('subtitles', e.target.checked)} />Burn in subtitles</label>
          <label className="check"><input type="checkbox" checked={o.opening} onChange={e => set('opening', e.target.checked)} />Engaging opening title (AI hook)</label>
          <label className="check"><input type="checkbox" checked={o.ending} onChange={e => set('ending', e.target.checked)} />Branded ending card with call-to-action</label>
          <div className="hr" />
          <JobRunner start={start} disabled={!asset} onDone={done} icon={<Sparkles size={15} />}
            label={mode === 'auto' ? 'Run AI Auto Edit' : 'Create editing plan'} />
          <p className="faint small">Bengali speech uses the large Whisper model — the first run downloads it (~1.6 GB). CPU processing is roughly 1–2× the video length.</p>
        </div>
      </div>
    </div>
  )
}
