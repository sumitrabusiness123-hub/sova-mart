import { useEffect, useState } from 'react'
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import {
  AudioLines, Captions, FolderOpen, Github, Home, Image as ImageIcon, LayoutDashboard, ListVideo, LogOut, Menu, PenLine,
  Scissors, Send, Settings as SettingsIcon, Smartphone, Sparkles, UploadCloud, Wand2, Layers,
} from 'lucide-react'
import { api, getToken, setToken, type Job, type User } from './api'
import { ToastProvider } from './components'
import Login from './pages/Login'
import HomePage from './pages/Home'
import UploadPage from './pages/Upload'
import AutoEditor from './pages/AutoEditor'
import ProEditor from './pages/ProEditor'
import TimelinePage from './pages/Timeline'
import AudioStudio from './pages/AudioStudio'
import SubtitleStudio from './pages/SubtitleStudio'
import BackgroundStudio from './pages/BackgroundStudio'
import ContentWriter from './pages/ContentWriter'
import ThumbnailMaker from './pages/ThumbnailMaker'
import SocialResizer from './pages/SocialResizer'
import Publishing from './pages/Publishing'
import Repos from './pages/Repos'
import RenderQueue from './pages/RenderQueue'
import Library from './pages/Library'
import Settings from './pages/Settings'

const NAV: { group: string; items: { to: string; label: string; bn: string; icon: any }[] }[] = [
  { group: 'Workspace', items: [
    { to: '/', label: 'Home Dashboard', bn: 'হোম', icon: Home },
    { to: '/upload', label: 'Video Upload', bn: 'আপলোড', icon: UploadCloud },
    { to: '/library', label: 'Project Library', bn: 'লাইব্রেরি', icon: FolderOpen },
  ] },
  { group: 'Edit', items: [
    { to: '/auto', label: 'AI Auto Editor', bn: 'AI এডিট', icon: Sparkles },
    { to: '/editor', label: 'Professional Editor', bn: 'এডিটর', icon: Scissors },
    { to: '/timeline', label: 'Video Timeline', bn: 'টাইমলাইন', icon: LayoutDashboard },
  ] },
  { group: 'Studios', items: [
    { to: '/audio', label: 'AI Audio Studio', bn: 'অডিও', icon: AudioLines },
    { to: '/subtitles', label: 'Subtitle Studio', bn: 'সাবটাইটেল', icon: Captions },
    { to: '/background', label: 'Background Studio', bn: 'ব্যাকগ্রাউন্ড', icon: Layers },
    { to: '/content', label: 'AI Content Writer', bn: 'কনটেন্ট', icon: PenLine },
    { to: '/thumbnails', label: 'Thumbnail Maker', bn: 'থাম্বনেইল', icon: ImageIcon },
    { to: '/resize', label: 'Social Media Resizer', bn: 'সাইজ', icon: Smartphone },
  ] },
  { group: 'Output', items: [
    { to: '/render', label: 'Rendering Queue', bn: 'রেন্ডার', icon: ListVideo },
    { to: '/publish', label: 'Publishing Manager', bn: 'পাবলিশ', icon: Send },
  ] },
  { group: 'System', items: [
    { to: '/repos', label: 'GitHub Repositories', bn: 'রিপো', icon: Github },
    { to: '/settings', label: 'Settings', bn: 'সেটিংস', icon: SettingsIcon },
  ] },
]

function Shell({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const [running, setRunning] = useState(0)
  const loc = useLocation()
  useEffect(() => setOpen(false), [loc.pathname])
  useEffect(() => {
    let alive = true
    const tick = () => api.get<Job[]>('/api/jobs?status=running,queued&limit=50').then(j => alive && setRunning(j.length)).catch(() => {})
    tick()
    const t = setInterval(tick, 4000)
    return () => { alive = false; clearInterval(t) }
  }, [])
  return (
    <div className="app">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-logo"><Wand2 size={17} color="#fff" /></div>
          <div><b>Sova Studio</b><small>AI video editor & publisher</small></div>
        </div>
        <nav className="nav">
          {NAV.map(g => (
            <div key={g.group}>
              <div className="nav-group">{g.group}</div>
              {g.items.map(it => (
                <NavLink key={it.to} to={it.to} end={it.to === '/'}>
                  <it.icon size={16} />{it.label}
                  {it.to === '/render' && running > 0 ? <span className="count">{running}</span> : <span className="bn">{it.bn}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="avatar">{(user.name || user.email)[0].toUpperCase()}</div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="ellipsis small"><b>{user.name || user.email}</b></div>
            <div className="faint small">{user.role}</div>
          </div>
          <button className="btn ghost icon" title="Sign out" onClick={onLogout}><LogOut size={15} /></button>
        </div>
      </aside>
      <main className="main">
        <div className="mobile-bar">
          <button className="btn icon" onClick={() => setOpen(o => !o)} aria-label="Menu"><Menu size={17} /></button>
          <b>Sova Studio</b>
        </div>
        <Routes>
          <Route path="/" element={<HomePage user={user} />} />
          <Route path="/upload" element={<UploadPage />} />
          <Route path="/auto" element={<AutoEditor />} />
          <Route path="/editor" element={<ProEditor />} />
          <Route path="/timeline" element={<TimelinePage />} />
          <Route path="/timeline/:id" element={<TimelinePage />} />
          <Route path="/audio" element={<AudioStudio />} />
          <Route path="/subtitles" element={<SubtitleStudio />} />
          <Route path="/background" element={<BackgroundStudio />} />
          <Route path="/content" element={<ContentWriter />} />
          <Route path="/thumbnails" element={<ThumbnailMaker />} />
          <Route path="/resize" element={<SocialResizer />} />
          <Route path="/render" element={<RenderQueue />} />
          <Route path="/publish" element={<Publishing />} />
          <Route path="/repos" element={<Repos />} />
          <Route path="/library" element={<Library />} />
          <Route path="/settings" element={<Settings user={user} />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [checked, setChecked] = useState(false)
  useEffect(() => {
    const onLogout = () => setUser(null)
    window.addEventListener('vs-logout', onLogout)
    if (getToken()) api.get<User>('/api/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setChecked(true))
    else setChecked(true)
    return () => window.removeEventListener('vs-logout', onLogout)
  }, [])
  if (!checked) return null
  return (
    <ToastProvider>
      <BrowserRouter>
        {user ? <Shell user={user} onLogout={() => { setToken(null); setUser(null) }} /> : <Login onLogin={(t, u) => { setToken(t); setUser(u) }} />}
      </BrowserRouter>
    </ToastProvider>
  )
}
