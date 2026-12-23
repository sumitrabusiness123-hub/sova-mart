import { useEffect, useState } from 'react'
import { Database, Save, Shield, Store, UserPlus } from 'lucide-react'
import { api, fmtBytes, type User } from '../api'
import { PageHead, errText, useFetch, useToast } from '../components'

export default function Settings({ user }: { user: User }) {
  const toast = useToast()
  const { data: s } = useFetch<any>('/api/settings')
  const { data: sys } = useFetch<any>('/api/system')
  const [brand, setBrand] = useState<any>({})
  const [pw, setPw] = useState({ current_password: '', new_password: '' })
  useEffect(() => { if (s) setBrand(s.brand) }, [s])
  const isAdmin = user.role === 'admin'
  return (
    <div className="page">
      <PageHead title="Settings" sub="Brand profile, account security, users, backups and system status." />
      <div className="grid g2">
        <div className="card col">
          <h2><Store size={15} /> Brand profile</h2>
          <p className="small muted">Used by the AI content writer, end cards and thumbnails.</p>
          {['name', 'location', 'category', 'website', 'phone', 'tone'].map(k => <label key={k} className="field" style={{ textTransform: 'capitalize' }}>{k}
            <input value={brand[k] || ''} onChange={e => setBrand({ ...brand, [k]: e.target.value })} /></label>)}
          <button className="btn primary" onClick={async () => { try { setBrand(await api.put('/api/settings/brand', brand)); toast('ok', 'Brand saved') } catch (e) { toast('err', errText(e)) } }}><Save size={14} />Save brand</button>
        </div>
        <div className="col">
          <div className="card col">
            <h2><Shield size={15} /> Password</h2>
            <label className="field">Current password<input type="password" value={pw.current_password} onChange={e => setPw({ ...pw, current_password: e.target.value })} /></label>
            <label className="field">New password<input type="password" value={pw.new_password} onChange={e => setPw({ ...pw, new_password: e.target.value })} /></label>
            <button className="btn" onClick={async () => { try { await api.post('/api/auth/password', pw); setPw({ current_password: '', new_password: '' }); toast('ok', 'Password changed') } catch (e) { toast('err', errText(e)) } }}>Change password</button>
          </div>
          <div className="card">
            <h2 style={{ marginBottom: 10 }}>System</h2>
            <dl className="kv small">
              <dt>FFmpeg</dt><dd className="ellipsis">{sys?.ffmpeg}</dd>
              <dt>GPU encoders</dt><dd>{sys && (Object.entries(sys.hw_encoders).map(([k, v]) => `${k}: ${v}`).join(', ') || 'none — using CPU (libx264)')}</dd>
              <dt>CUDA GPUs (AI)</dt><dd>{sys?.cuda_devices ?? 0}</dd>
              <dt>Free disk</dt><dd>{sys && fmtBytes(sys.disk.free)} of {sys && fmtBytes(sys.disk.total)}</dd>
              <dt>Upload limit</dt><dd>{s?.max_upload_mb} MB per file · {s?.chunk_size_mb} MB chunks</dd>
              <dt>Speech model</dt><dd>{s?.whisper_model} (Bengali uses large-v3-turbo)</dd>
              <dt>AI writer</dt><dd>{s?.llm_available ? `Claude (${s.anthropic_model})` : 'Template engine (set ANTHROPIC_API_KEY)'}</dd>
              <dt>Offline voices</dt><dd>{sys && Object.entries(sys.voices).map(([k, v]) => `${k}: ${v}`).join(' · ')}</dd>
              <dt>Publishing</dt><dd>{s && Object.entries(s.publishing).map(([k, v]) => `${k} ${v ? '✓' : '✗'}`).join(' · ')}</dd>
            </dl>
          </div>
        </div>
        {isAdmin && <Users />}
        {isAdmin && <Backups />}
      </div>
    </div>
  )
}

function Users() {
  const toast = useToast()
  const { data, reload } = useFetch<User[]>('/api/auth/users')
  const [n, setN] = useState({ email: '', password: '', name: '', role: 'editor' })
  return (
    <div className="card col">
      <h2><UserPlus size={15} /> Users & roles</h2>
      <p className="small muted">Admin: everything. Editor: edit, render, publish. Viewer: read-only.</p>
      {data?.map(u => <div key={u.id} className="list-item small">
        <div style={{ flex: 1 }}><b>{u.name || u.email}</b><div className="muted">{u.email}</div></div>
        <select style={{ width: 110 }} value={u.role} onChange={async e => { try { await api.patch(`/api/auth/users/${u.id}`, { role: e.target.value }); reload() } catch (er) { toast('err', errText(er)) } }}>
          <option>viewer</option><option>editor</option><option>admin</option></select>
        <label className="check"><input type="checkbox" checked={u.is_active} onChange={async e => { try { await api.patch(`/api/auth/users/${u.id}`, { is_active: e.target.checked }); reload() } catch (er) { toast('err', errText(er)) } }} />active</label>
      </div>)}
      <div className="hr" />
      <div className="grid g2">
        <input placeholder="Email" value={n.email} onChange={e => setN({ ...n, email: e.target.value })} />
        <input placeholder="Name" value={n.name} onChange={e => setN({ ...n, name: e.target.value })} />
        <input placeholder="Temporary password" type="password" value={n.password} onChange={e => setN({ ...n, password: e.target.value })} />
        <select value={n.role} onChange={e => setN({ ...n, role: e.target.value })}><option>viewer</option><option>editor</option><option>admin</option></select>
      </div>
      <button className="btn" onClick={async () => { try { await api.post('/api/auth/users', n); setN({ email: '', password: '', name: '', role: 'editor' }); reload(); toast('ok', 'User created') } catch (e) { toast('err', errText(e)) } }}>Add user</button>
    </div>
  )
}

function Backups() {
  const toast = useToast()
  const { data, reload } = useFetch<any[]>('/api/admin/backups')
  return (
    <div className="card col">
      <h2><Database size={15} /> Database backups</h2>
      <p className="small muted">Automatic daily backup; the last 14 are kept in data/backups. Media files are not included — back up the data folder separately.</p>
      <div className="row">
        <button className="btn" onClick={async () => { try { await api.post('/api/admin/backups'); reload(); toast('ok', 'Backup created') } catch (e) { toast('err', errText(e)) } }}>Back up now</button>
        <button className="btn ghost" onClick={async () => { const r: any = await api.post('/api/admin/cleanup'); toast('ok', `Removed ${r.temp_removed} temp items, expired ${r.uploads_expired} stale uploads`) }}>Clean temporary files</button>
      </div>
      {data?.slice(0, 8).map(b => <div key={b.name} className="list-item small"><span className="mono" style={{ flex: 1 }}>{b.name}</span><span className="muted">{fmtBytes(b.size)}</span></div>)}
    </div>
  )
}
