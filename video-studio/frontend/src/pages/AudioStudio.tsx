import { useState } from 'react'
import { AudioLines, Languages, Mic, Music } from 'lucide-react'
import { api, type Asset, type Job } from '../api'
import { AssetSelect, JobRunner, PageHead, Slider, VideoPreview, Waveform, useFetch } from '../components'

export default function AudioStudio() {
  const [tab, setTab] = useState<'enhance' | 'voice' | 'dub' | 'music'>('enhance')
  const [asset, setAsset] = useState<Asset | null>(null)
  const [result, setResult] = useState<Asset | null>(null)
  const [stats, setStats] = useState<any>(null)
  const [opt, setOpt] = useState({ denoise: true, denoise_strength: 12, voice_enhance: true, echo_reduce: false, normalize: true, target_lufs: -14 })
  const [vo, setVo] = useState({ text: '', language: 'bn', voice: '', rate: 1, mix: false, start: 0, mode: 'duck' })
  const [dub, setDub] = useState({ transcript_id: 0, language: 'bn', voice: '', mode: 'duck', rate: 1 })
  const [music, setMusic] = useState({ duration: 60, mood: 'warm' })
  const { data: presets } = useFetch<any>('/api/presets')
  const { data: full } = useFetch<Asset>(asset ? `/api/assets/${asset.id}` : null, [asset?.id])
  const voices = presets?.voices?.[vo.language] || []
  const dubVoices = presets?.voices?.[dub.language] || []
  const show = async (j: Job) => { if (j.status === 'done') { setResult(await api.get<Asset>(`/api/assets/${j.result.mixed?.asset_id || j.result.asset_id}`)); if (j.result.before) setStats({ before: j.result.before, after: j.result.after }) } }

  return (
    <div className="page">
      <PageHead title="AI Audio Studio" sub="Noise removal, voice enhancement, loudness balancing, Bengali/Hindi/English voice-over and dubbing." />
      <div className="tabs">
        <button className={tab === 'enhance' ? 'active' : ''} onClick={() => setTab('enhance')}><AudioLines size={13} /> Enhance & clean</button>
        <button className={tab === 'voice' ? 'active' : ''} onClick={() => setTab('voice')}><Mic size={13} /> AI voice-over</button>
        <button className={tab === 'dub' ? 'active' : ''} onClick={() => setTab('dub')}><Languages size={13} /> Dubbing</button>
        <button className={tab === 'music' ? 'active' : ''} onClick={() => setTab('music')}><Music size={13} /> Music bed</button>
      </div>
      <div className="split">
        <div className="col">
          {tab !== 'music' && tab !== 'voice' && <div className="card col">
            <AssetSelect value={asset?.id ?? null} onChange={a => { setAsset(a); setResult(null); setStats(null) }} label="Video or audio" />
            <VideoPreview asset={asset} />
            <Waveform peaks={full?.meta?.waveform} />
          </div>}
          {result && <div className="card col"><div className="card-head"><h2>Result</h2><a className="btn sm primary" href={result.urls.download}>Download</a></div>
            <VideoPreview asset={result} proxy={false} />
            {stats && <table className="tbl"><thead><tr><th></th><th>Before</th><th>After</th></tr></thead><tbody>
              <tr><td>Integrated loudness</td><td>{stats.before.integrated_lufs ?? '–'} LUFS</td><td>{stats.after.integrated_lufs ?? '–'} LUFS</td></tr>
              <tr><td>Loudness range</td><td>{stats.before.lra ?? '–'} LU</td><td>{stats.after.lra ?? '–'} LU</td></tr>
              <tr><td>True peak</td><td>{stats.before.true_peak_dbfs ?? '–'} dBFS</td><td>{stats.after.true_peak_dbfs ?? '–'} dBFS</td></tr>
            </tbody></table>}
          </div>}
        </div>

        <div className="card col">
          {tab === 'enhance' && <>
            <h2>Clean-up chain</h2>
            <label className="check"><input type="checkbox" checked={opt.denoise} onChange={e => setOpt({ ...opt, denoise: e.target.checked })} />Background noise removal</label>
            {opt.denoise && <Slider label="Noise reduction strength" value={opt.denoise_strength} min={4} max={30} step={1} onChange={v => setOpt({ ...opt, denoise_strength: v })} fmt={v => `${v} dB`} />}
            <label className="check"><input type="checkbox" checked={opt.voice_enhance} onChange={e => setOpt({ ...opt, voice_enhance: e.target.checked })} />Voice enhancement (EQ, de-ess, compression)</label>
            <label className="check"><input type="checkbox" checked={opt.echo_reduce} onChange={e => setOpt({ ...opt, echo_reduce: e.target.checked })} />Echo / room reduction</label>
            <label className="check"><input type="checkbox" checked={opt.normalize} onChange={e => setOpt({ ...opt, normalize: e.target.checked })} />Automatic volume balancing (two-pass loudness)</label>
            {opt.normalize && <label className="field">Target<select value={opt.target_lufs} onChange={e => setOpt({ ...opt, target_lufs: Number(e.target.value) })}>
              <option value={-14}>−14 LUFS (YouTube, Instagram, TikTok)</option><option value={-16}>−16 LUFS (podcast / Facebook)</option><option value={-23}>−23 LUFS (broadcast)</option></select></label>}
            <p className="small faint">Echo reduction uses a noise gate and low-mid EQ — it shortens room tails but is not a full de-reverb model.</p>
            <JobRunner label="Enhance audio" disabled={!asset?.has_audio} start={() => api.post<Job>('/api/ai/audio-enhance', { asset_id: asset!.id, options: opt })} onDone={show} />
          </>}

          {tab === 'voice' && <>
            <h2>Text → speech</h2>
            <div className="grid g2">
              <label className="field">Language<select value={vo.language} onChange={e => setVo({ ...vo, language: e.target.value, voice: '' })}>
                <option value="bn">বাংলা Bengali</option><option value="hi">हिन्दी Hindi</option><option value="en">English</option></select></label>
              <label className="field">Voice<select value={vo.voice} onChange={e => setVo({ ...vo, voice: e.target.value })}>
                <option value="">Default</option>{voices.map((v: any) => <option key={v.id} value={v.id}>{v.label}{v.engine === 'piper' && !v.installed ? ' (downloads on first use)' : ''}</option>)}</select></label>
            </div>
            <label className="field">Script<textarea rows={7} value={vo.text} onChange={e => setVo({ ...vo, text: e.target.value })} placeholder="সোভা মার্টে আপনাকে স্বাগতম! আজ দেখুন আমাদের নতুন কালেকশন…" /></label>
            <Slider label="Speaking rate" value={vo.rate} min={0.7} max={1.4} step={0.05} onChange={v => setVo({ ...vo, rate: v })} fmt={v => `${v.toFixed(2)}×`} />
            <label className="check"><input type="checkbox" checked={vo.mix} onChange={e => setVo({ ...vo, mix: e.target.checked })} />Mix into a video</label>
            {vo.mix && <>
              <AssetSelect value={asset?.id ?? null} onChange={setAsset} kind="video" />
              <div className="grid g2">
                <label className="field">Start at (s)<input type="number" step="0.1" value={vo.start} onChange={e => setVo({ ...vo, start: Number(e.target.value) })} /></label>
                <label className="field">Original audio<select value={vo.mode} onChange={e => setVo({ ...vo, mode: e.target.value })}><option value="duck">Lower under voice</option><option value="replace">Replace</option></select></label>
              </div>
            </>}
            <JobRunner label="Generate voice-over" disabled={!vo.text.trim() || (vo.mix && !asset)}
              start={() => api.post<Job>('/api/ai/voiceover', { text: vo.text, language: vo.language, voice: vo.voice || null, rate: vo.rate, mix_into_asset_id: vo.mix ? asset?.id : null, start: vo.start, mode: vo.mode })} onDone={show} />
            <p className="faint small">Offline Piper voices work without internet. Online Microsoft/Google voices need internet access from the server.</p>
          </>}

          {tab === 'dub' && <>
            <h2>Dub into another language</h2>
            <p className="small muted">Uses a transcript of the selected video. Each line is translated (Claude), spoken, fitted to its time slot and mixed over the original.</p>
            <label className="field">Transcript<select value={dub.transcript_id || ''} onChange={e => setDub({ ...dub, transcript_id: Number(e.target.value) })}>
              <option value="">{full?.transcripts?.length ? 'Choose…' : 'No transcript — create one in Subtitle Studio'}</option>
              {full?.transcripts?.map(t => <option key={t.id} value={t.id}>#{t.id} {t.language} · {t.source} · {t.segments} lines</option>)}</select></label>
            <div className="grid g2">
              <label className="field">Dub language<select value={dub.language} onChange={e => setDub({ ...dub, language: e.target.value, voice: '' })}>
                <option value="bn">Bengali</option><option value="hi">Hindi</option><option value="en">English</option></select></label>
              <label className="field">Voice<select value={dub.voice} onChange={e => setDub({ ...dub, voice: e.target.value })}>
                <option value="">Default</option>{dubVoices.map((v: any) => <option key={v.id} value={v.id}>{v.label}</option>)}</select></label>
            </div>
            <label className="field">Original voice<select value={dub.mode} onChange={e => setDub({ ...dub, mode: e.target.value })}><option value="duck">Keep quietly underneath</option><option value="replace">Remove</option></select></label>
            <JobRunner label="Create dubbed video" disabled={!asset || !dub.transcript_id}
              start={() => api.post<Job>('/api/ai/dub', { asset_id: asset!.id, ...dub, voice: dub.voice || null })} onDone={show} />
          </>}

          {tab === 'music' && <>
            <h2>Background music</h2>
            <p className="small muted">Upload licensed music in Video Upload (purpose: Background music), or generate a royalty-free ambient bed here.</p>
            <Slider label="Length" value={music.duration} min={10} max={600} step={5} onChange={v => setMusic({ ...music, duration: v })} fmt={v => `${v}s`} />
            <div className="chip-row">{['warm', 'upbeat', 'calm'].map(m => <span key={m} className={`chip ${music.mood === m ? 'on' : ''}`} onClick={() => setMusic({ ...music, mood: m })}>{m}</span>)}</div>
            <JobRunner label="Generate music bed" start={() => api.post<Job>('/api/ai/music-bed', music)} onDone={show} />
          </>}
        </div>
      </div>
    </div>
  )
}
