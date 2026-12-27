import { useEffect, useState } from 'react'
import { Wand2 } from 'lucide-react'
import { api, type User } from '../api'
import { errText } from '../components'

export default function Login({ onLogin }: { onLogin: (token: string, u: User) => void }) {
  const [status, setStatus] = useState<{ has_users: boolean; registration_open: boolean } | null>(null)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api.get<any>('/api/auth/status').then(s => { setStatus(s); if (!s.has_users) setMode('register') }).catch(e => setErr(errText(e)))
  }, [])
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      const r = await api.post<{ token: string; user: User }>(`/api/auth/${mode}`, mode === 'login' ? { email, password } : { email, password, name })
      onLogin(r.token, r.user)
    } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }
  return (
    <div className="login-wrap">
      <form className="card login col" style={{ gap: 14, padding: 24 }} onSubmit={submit}>
        <div className="row"><div className="brand-logo"><Wand2 size={17} color="#fff" /></div>
          <div><h2>Sova Studio</h2><div className="muted small">AI video editing & social publishing</div></div></div>
        {status && !status.has_users && <div className="alert ok">First start: create the administrator account.</div>}
        <h3>{mode === 'login' ? 'Sign in' : 'Create account'}</h3>
        {mode === 'register' && <label className="field">Name<input value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label>}
        <label className="field">Email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>
        <label className="field">Password<input type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>
        {mode === 'register' && <div className="faint small">At least 8 characters with letters and numbers.</div>}
        {err && <div className="alert err">{err}</div>}
        <button className="btn primary" disabled={busy}>{mode === 'login' ? 'Sign in' : 'Create account'}</button>
        {status?.has_users && status.registration_open && (
          <button type="button" className="btn ghost" onClick={() => setMode(m => m === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}
          </button>
        )}
      </form>
    </div>
  )
}
