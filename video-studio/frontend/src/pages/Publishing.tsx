import { useEffect, useState } from 'react'
import { CalendarClock, ExternalLink, Link2, Plus, RotateCcw, Send, Trash2, Unlink } from 'lucide-react'
import { api, type Asset } from '../api'
import { AssetSelect, Modal, PageHead, errText, useFetch, useToast } from '../components'

const PLAT: Record<string, { label: string; color: string }> = {
  youtube: { label: 'YouTube', color: '#ff3d3d' }, facebook: { label: 'Facebook Pages', color: '#3b82f6' },
  instagram: { label: 'Instagram (Professional)', color: '#e1306c' }, tiktok: { label: 'TikTok', color: '#25f4ee' },
}
const STATUS_CLS: Record<string, string> = { published: 'ok', scheduled_on_platform: 'ok', failed: 'err', uploading: 'info', queued: 'info', scheduled: 'warn', draft: '' }

export default function Publishing() {
  const toast = useToast()
  const { data: platforms } = useFetch<Record<string, { configured: boolean; redirect_uri: string }>>('/api/publish/platforms')
  const { data: accounts, reload: reloadAcc } = useFetch<any[]>('/api/publish/accounts')
  const { data: posts, reload } = useFetch<any[]>('/api/publish/posts')
  const { data: drafts } = useFetch<any[]>('/api/content')
  const [editing, setEditing] = useState<any | null>(null)
  const [confirm, setConfirm] = useState<{ post: any; action: 'publish' | 'schedule' | 'retry' } | null>(null)
  const [when, setWhen] = useState('')
  useEffect(() => {
    const onMsg = (e: MessageEvent) => { if (e.data?.type === 'vs-oauth') { reloadAcc(); toast(e.data.ok ? 'ok' : 'err', e.data.ok ? 'Account connected' : 'Connection failed') } }
    window.addEventListener('message', onMsg)
    const t = setInterval(reload, 5000)
    return () => { window.removeEventListener('message', onMsg); clearInterval(t) }
  }, [reload, reloadAcc, toast])

  const connect = async (p: string) => {
    try { const r = await api.post<{ url: string }>(`/api/publish/oauth/${p}/start`); window.open(r.url, 'oauth', 'width=620,height=760') } catch (e) { toast('err', errText(e)) }
  }
  const savePost = async () => {
    const body = { ...editing, scheduled_at: editing.scheduled_at ? new Date(editing.scheduled_at).toISOString() : null }
    try { editing.id ? await api.put(`/api/publish/posts/${editing.id}`, body) : await api.post('/api/publish/posts', body); setEditing(null); reload(); toast('ok', 'Draft saved') }
    catch (e) { toast('err', errText(e)) }
  }
  const doAction = async () => {
    if (!confirm) return
    const { post, action } = confirm
    try {
      if (action === 'schedule') await api.post(`/api/publish/posts/${post.id}/schedule`, { confirm: true, scheduled_at: new Date(when).toISOString() })
      else await api.post(`/api/publish/posts/${post.id}/${action}`, { confirm: true })
      toast('ok', action === 'schedule' ? 'Scheduled' : 'Upload started'); setConfirm(null); reload()
    } catch (e) { toast('err', errText(e)) }
  }
  const applyDraft = (id: number) => {
    const d = drafts?.find(x => x.id === id)?.data
    if (!d) return
    const plat = accounts?.find(a => a.id === editing.account_id)?.platform
    setEditing((e: any) => ({ ...e, title: d.youtube_titles?.[0] || e.title,
      description: plat === 'instagram' ? d.instagram_caption : plat === 'facebook' ? d.facebook_caption : plat === 'tiktok' ? d.reels_description : d.youtube_description,
      hashtags: (d.hashtags || []).join(' ') }))
  }

  return (
    <div className="page">
      <PageHead title="Publishing Manager" sub="Connect accounts through each platform's official OAuth. Nothing is posted until you confirm.">
        <button className="btn primary" disabled={!accounts?.length} onClick={() => setEditing({ account_id: accounts![0].id, asset_id: null, title: '', description: '', hashtags: '', privacy: 'private', scheduled_at: '', options: {} })}><Plus size={15} />New post</button>
      </PageHead>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        {Object.entries(PLAT).map(([k, p]) => {
          const conf = platforms?.[k]
          const accs = accounts?.filter(a => a.platform === k) || []
          return (
            <div key={k} className="card col" style={{ borderTop: `3px solid ${p.color}` }}>
              <b>{p.label}</b>
              {accs.map(a => <div key={a.id} className="row small"><span className="badge ok">connected</span><span className="ellipsis" style={{ flex: 1 }}>{a.account_name}</span>
                <button className="btn ghost sm icon" title="Disconnect" onClick={async () => { if (window.confirm(`Disconnect ${a.account_name}?`)) { try { await api.del(`/api/publish/accounts/${a.id}`); reloadAcc() } catch (e) { toast('err', errText(e)) } } }}><Unlink size={12} /></button></div>)}
              {conf?.configured ? <button className="btn sm" onClick={() => connect(k)}><Link2 size={13} />{accs.length ? 'Connect another' : 'Connect'}</button>
                : <div className="small muted">Not configured. Add app credentials to <code>backend/.env</code> — see docs/API_SETUP.md.<div className="faint" style={{ wordBreak: 'break-all' }}>Redirect URI: {conf?.redirect_uri}</div></div>}
            </div>)
        })}
      </div>
      <div className="card">
        <div className="card-head"><h2>Posts & history</h2></div>
        {!posts?.length ? <div className="empty"><Send size={26} /><div>No posts yet. Connect an account, then create a post.</div></div> : (
          <div className="table-wrap"><table className="tbl"><thead><tr><th></th><th>Title</th><th>Account</th><th>Status</th><th>When</th><th>Attempts</th><th></th></tr></thead><tbody>
            {posts.map(p => <tr key={p.id}>
              <td><div className="thumb" style={{ width: 80, backgroundImage: `url(${p.thumb_url})` }} /></td>
              <td><b className="ellipsis" style={{ display: 'block', maxWidth: 260 }}>{p.title || '(untitled)'}</b>
                {p.last_error && <div className="small" style={{ color: '#ffa3ad', maxWidth: 360 }}>{p.last_error}</div>}
                {p.external_url && <a className="small" href={p.external_url} target="_blank" rel="noreferrer"><ExternalLink size={11} /> View on platform</a>}</td>
              <td className="small">{PLAT[p.account?.platform]?.label}<div className="muted">{p.account?.account_name}</div></td>
              <td><span className={`badge ${STATUS_CLS[p.status] || ''}`}>{p.status.replace(/_/g, ' ')}</span></td>
              <td className="small muted">{p.scheduled_at ? new Date(p.scheduled_at).toLocaleString() : '–'}</td>
              <td>{p.attempts}</td>
              <td><div className="row nowrap">
                {['draft', 'failed'].includes(p.status) && <button className="btn sm" onClick={() => setEditing({ ...p, account_id: p.account.id, scheduled_at: p.scheduled_at ? p.scheduled_at.slice(0, 16) : '' })}>Edit</button>}
                {p.status === 'draft' && <button className="btn sm primary" onClick={() => setConfirm({ post: p, action: 'publish' })}><Send size={12} />Publish</button>}
                {p.status === 'draft' && <button className="btn sm" onClick={() => { setWhen(''); setConfirm({ post: p, action: 'schedule' }) }}><CalendarClock size={12} />Schedule</button>}
                {p.status === 'failed' && <button className="btn sm" onClick={() => setConfirm({ post: p, action: 'retry' })}><RotateCcw size={12} />Retry</button>}
                {p.status === 'scheduled' && <button className="btn sm" onClick={async () => { await api.post(`/api/publish/posts/${p.id}/cancel`); reload() }}>Unschedule</button>}
                {!['queued', 'uploading'].includes(p.status) && <button className="btn ghost sm icon" onClick={async () => { if (window.confirm('Delete this post record?')) { await api.del(`/api/publish/posts/${p.id}`); reload() } }}><Trash2 size={12} /></button>}
              </div></td>
            </tr>)}
          </tbody></table></div>)}
      </div>

      {editing && <Modal title={editing.id ? 'Edit post' : 'New post (saved as draft)'} onClose={() => setEditing(null)}>
        <div className="col">
          <label className="field">Account<select value={editing.account_id} onChange={e => setEditing({ ...editing, account_id: Number(e.target.value) })}>
            {accounts?.map(a => <option key={a.id} value={a.id}>{PLAT[a.platform]?.label} — {a.account_name}</option>)}</select></label>
          <AssetSelect value={editing.asset_id} onChange={(a: Asset | null) => setEditing({ ...editing, asset_id: a?.id ?? null })} kind="video" label="Finished video" />
          <AssetSelect value={editing.thumbnail_asset_id ?? null} onChange={(a: Asset | null) => setEditing({ ...editing, thumbnail_asset_id: a?.id ?? null })} kind="image" role="thumbnail" label="Thumbnail (YouTube)" allowEmpty />
          {!!drafts?.length && <label className="field">Fill from AI content draft<select defaultValue="" onChange={e => e.target.value && applyDraft(Number(e.target.value))}>
            <option value="">Choose…</option>{drafts.map(d => <option key={d.id} value={d.id}>#{d.id} {d.data.topic || d.data.youtube_titles?.[0]} ({d.language})</option>)}</select></label>}
          <label className="field">Title<input value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })} maxLength={100} /></label>
          <label className="field">Description / caption<textarea rows={5} value={editing.description} onChange={e => setEditing({ ...editing, description: e.target.value })} /></label>
          <label className="field">Hashtags<input value={editing.hashtags} onChange={e => setEditing({ ...editing, hashtags: e.target.value })} placeholder="#SovaMart #Dhupguri" /></label>
          <label className="field">Visibility<select value={editing.privacy} onChange={e => setEditing({ ...editing, privacy: e.target.value })}>
            <option value="private">Private / only me</option><option value="unlisted">Unlisted</option><option value="public">Public</option></select></label>
          <div className="row"><span className="spacer" /><button className="btn" onClick={() => setEditing(null)}>Cancel</button>
            <button className="btn primary" disabled={!editing.asset_id} onClick={savePost}>Save draft</button></div>
        </div>
      </Modal>}

      {confirm && <Modal title="Confirm" onClose={() => setConfirm(null)}>
        <div className="col">
          <div className="alert warn">
            {confirm.action === 'schedule' ? 'This will publish' : 'This will upload and publish'} <b>“{confirm.post.title}”</b> to <b>{confirm.post.account?.account_name}</b> ({PLAT[confirm.post.account?.platform]?.label}) with visibility <b>{confirm.post.privacy}</b>.
          </div>
          {confirm.action === 'schedule' && <label className="field">Publish at (your local time)<input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></label>}
          <div className="row"><span className="spacer" /><button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
            <button className="btn primary" disabled={confirm.action === 'schedule' && !when} onClick={doAction}>Yes, {confirm.action}</button></div>
        </div>
      </Modal>}
    </div>
  )
}
