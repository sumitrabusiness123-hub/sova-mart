import { Link } from 'react-router-dom'
import { AudioLines, Captions, Cpu, HardDrive, Layers, ListVideo, PenLine, Scissors, Send, Smartphone, Sparkles, UploadCloud } from 'lucide-react'
import { fmtBytes, fmtTime, type Job, type Project, type User } from '../api'
import { JobStatus, PageHead, useFetch } from '../components'

const QUICK = [
  { to: '/upload', icon: UploadCloud, t: 'Upload footage', d: 'Drag & drop large files' },
  { to: '/auto', icon: Sparkles, t: 'AI Auto Edit', d: 'Raw video → finished edit' },
  { to: '/editor', icon: Scissors, t: 'Professional Editor', d: 'Trim, speed, colour, crop' },
  { to: '/audio', icon: AudioLines, t: 'Audio Studio', d: 'Denoise, voice-over, dubbing' },
  { to: '/subtitles', icon: Captions, t: 'Subtitles', d: 'Bengali · Hindi · English' },
  { to: '/background', icon: Layers, t: 'Background', d: 'AI or green-screen removal' },
  { to: '/content', icon: PenLine, t: 'Content Writer', d: 'Titles, captions, hashtags' },
  { to: '/resize', icon: Smartphone, t: 'Social Resizer', d: 'Reels, Shorts, TikTok' },
]

export default function HomePage({ user }: { user: User }) {
  const { data: sys } = useFetch<any>('/api/system')
  const { data: projects } = useFetch<Project[]>('/api/projects')
  const { data: jobs } = useFetch<Job[]>('/api/jobs?limit=6')
  const c = sys?.counts || {}
  return (
    <div className="page">
      <PageHead title={`Welcome${user.name ? ', ' + user.name : ''}`} sub="Turn raw footage into polished, platform-ready videos.">
        <Link className="btn primary" to="/auto"><Sparkles size={15} />New AI edit</Link>
      </PageHead>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <div className="card stat"><b>{c.videos ?? '–'}</b><span>Uploaded videos</span></div>
        <div className="card stat"><b>{c.projects ?? '–'}</b><span>Projects</span></div>
        <div className="card stat"><b>{c.exports ?? '–'}</b><span>Rendered exports</span></div>
        <div className="card stat"><b>{(c.jobs_running ?? 0) + (c.jobs_queued ?? 0)}</b><span>Jobs running / queued{c.jobs_failed ? ` · ${c.jobs_failed} failed` : ''}</span></div>
      </div>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        {QUICK.map(q => (
          <Link key={q.to} to={q.to} className="card row nowrap" style={{ color: 'inherit', textDecoration: 'none' }}>
            <q.icon size={20} color="var(--accent-2)" /><div><b>{q.t}</b><div className="muted small">{q.d}</div></div>
          </Link>
        ))}
      </div>
      <div className="split">
        <div className="card">
          <div className="card-head"><h2>Recent projects</h2><Link to="/library" className="small">All projects →</Link></div>
          {!projects?.length ? <div className="empty">No projects yet. Start with <Link to="/auto">AI Auto Edit</Link> or the <Link to="/timeline">Timeline</Link>.</div> : (
            <div className="asset-grid">
              {projects.slice(0, 6).map(p => (
                <Link key={p.id} to={`/timeline/${p.id}`} className="asset-card" style={{ color: 'inherit' }}>
                  <div className="thumb" style={p.cover ? { backgroundImage: `url(${p.cover})` } : undefined}><span className="dur">{fmtTime(p.duration)}</span></div>
                  <div className="name ellipsis">{p.name}</div>
                  <div className="meta">{p.clip_count} clips{p.has_plan ? ' · AI plan' : ''}</div>
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="col">
          <div className="card">
            <div className="card-head"><h2>Activity</h2><Link to="/render" className="small"><ListVideo size={12} /> Queue</Link></div>
            <div className="col">{jobs?.length ? jobs.map(j => <JobStatus key={j.id} job={j} />) : <div className="muted small">No jobs yet.</div>}</div>
          </div>
          <div className="card">
            <div className="card-head"><h2>System</h2></div>
            <dl className="kv">
              <dt><Cpu size={12} /> Encoder</dt><dd>{sys ? (Object.values(sys.hw_encoders || {}).join(', ') || 'CPU (libx264)') : '…'}</dd>
              <dt><HardDrive size={12} /> Free disk</dt><dd>{sys ? fmtBytes(sys.disk.free) : '…'}</dd>
              <dt>Storage used</dt><dd>{fmtBytes(c.storage_bytes || 0)}</dd>
              <dt>AI writer</dt><dd>{sys ? (sys.llm_available ? <span className="badge ok">Claude connected</span> : <span className="badge warn">Templates (no API key)</span>) : '…'}</dd>
              <dt><Send size={12} /> Published</dt><dd>{c.posts_published ?? 0} · scheduled {c.posts_scheduled ?? 0}</dd>
            </dl>
          </div>
        </div>
      </div>
    </div>
  )
}
