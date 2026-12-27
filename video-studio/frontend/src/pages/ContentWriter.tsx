import { useState } from 'react'
import { PenLine, Save, Trash2 } from 'lucide-react'
import { api, type Asset } from '../api'
import { AssetSelect, CopyField, PageHead, errText, useFetch, useToast } from '../components'

const FIELDS: [string, string, boolean][] = [
  ['youtube_titles', 'YouTube titles', true], ['youtube_description', 'YouTube description', false], ['facebook_caption', 'Facebook caption', false],
  ['instagram_caption', 'Instagram caption', false], ['reels_description', 'Reels description', false], ['opening_hooks', 'Video opening hooks', true],
  ['promo_script', 'Promotional script', false], ['ad_copy', 'Advertising copy', true], ['cta', 'Call-to-action messages', true],
  ['hashtags', 'Hashtags', true], ['seo_keywords', 'SEO keywords', true],
]

export default function ContentWriter() {
  const toast = useToast()
  const [asset, setAsset] = useState<Asset | null>(null)
  const [tid, setTid] = useState<number | null>(null)
  const [topic, setTopic] = useState('')
  const [lang, setLang] = useState('bn')
  const [focus, setFocus] = useState('')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<{ id: number; generator: string; data: any } | null>(null)
  const { data: full } = useFetch<Asset>(asset ? `/api/assets/${asset.id}` : null, [asset?.id])
  const { data: drafts, reload } = useFetch<any[]>('/api/content')
  const { data: settings } = useFetch<any>('/api/settings')

  const gen = async () => {
    setBusy(true)
    try { const d = await api.post<any>('/api/ai/content', { transcript_id: tid, topic, language: lang, platform_focus: focus }); setDraft(d); reload() }
    catch (e) { toast('err', errText(e)) } finally { setBusy(false) }
  }
  const val = (k: string, list: boolean) => { const v = draft?.data[k]; return list ? (Array.isArray(v) ? v.join(k === 'hashtags' ? ' ' : '\n') : v || '') : v || '' }
  const setVal = (k: string, list: boolean, s: string) => setDraft(d => d && ({ ...d, data: { ...d.data, [k]: list ? s.split(k === 'hashtags' ? /\s+/ : '\n').filter(Boolean) : s } }))

  return (
    <div className="page">
      <PageHead title="AI Content Writer" sub="Titles, descriptions, captions, hooks, ad copy, hashtags and SEO keywords in Bengali, Hindi and English — all editable." />
      <div className="split">
        <div className="card col">
          {!draft ? <div className="empty"><PenLine size={30} /><div>Generate copy on the right, or open a saved draft.</div></div> : <>
            <div className="card-head"><h2>Draft #{draft.id} <span className="badge">{draft.data.topic || 'untitled'}</span></h2>
              <div className="row"><span className={`badge ${draft.generator === 'claude' ? 'ok' : 'warn'}`}>{draft.generator === 'claude' ? 'Written by Claude' : 'Template engine'}</span>
                <button className="btn sm primary" onClick={async () => { await api.put(`/api/content/${draft.id}`, { data: draft.data }); toast('ok', 'Saved'); reload() }}><Save size={13} />Save edits</button></div></div>
            <div className="grid g2">
              {FIELDS.map(([k, label, list]) => <CopyField key={k} label={label} value={val(k, list)} onChange={s => setVal(k, list, s)} rows={['youtube_description', 'promo_script'].includes(k) ? 7 : 4} />)}
            </div>
          </>}
        </div>
        <div className="col">
          <div className="card col">
            <h2>Generate</h2>
            {settings && !settings.llm_available && <div className="alert warn small">No ANTHROPIC_API_KEY: using the built-in template writer. Add a key for fully AI-written copy.</div>}
            <label className="field">Language<select value={lang} onChange={e => setLang(e.target.value)}><option value="bn">বাংলা Bengali</option><option value="hi">हिन्दी Hindi</option><option value="en">English</option></select></label>
            <label className="field">Topic / product<input value={topic} onChange={e => setTopic(e.target.value)} placeholder="e.g. Talking parrot toy" /></label>
            <AssetSelect value={asset?.id ?? null} onChange={a => { setAsset(a); setTid(null) }} kind="video" label="Use speech from video (optional)" allowEmpty />
            {asset && <label className="field">Transcript<select value={tid ?? ''} onChange={e => setTid(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{full?.transcripts?.length ? 'Choose…' : 'No transcript yet'}</option>{full?.transcripts?.map(t => <option key={t.id} value={t.id}>#{t.id} {t.language} ({t.source})</option>)}</select></label>}
            <label className="field">Platform focus (optional)<input value={focus} onChange={e => setFocus(e.target.value)} placeholder="e.g. Instagram Reels for Diwali" /></label>
            <button className="btn primary" disabled={busy || (!topic && !tid)} onClick={gen}><PenLine size={15} />{busy ? 'Writing…' : 'Generate content'}</button>
            <p className="faint small">Brand details (name, location, phone) come from Settings → Brand.</p>
          </div>
          <div className="card">
            <div className="card-head"><h2>Saved drafts</h2></div>
            {drafts?.length ? drafts.map(d => <div key={d.id} className="list-item small">
              <a onClick={() => setDraft(d)} style={{ cursor: 'pointer', flex: 1 }}>#{d.id} {d.data.topic || d.data.youtube_titles?.[0] || 'Draft'}</a>
              <span className="badge">{d.language}</span>
              <button className="btn ghost sm icon" onClick={async () => { await api.del(`/api/content/${d.id}`); reload(); if (draft?.id === d.id) setDraft(null) }}><Trash2 size={12} /></button></div>)
              : <div className="muted small">None yet.</div>}
          </div>
        </div>
      </div>
    </div>
  )
}
