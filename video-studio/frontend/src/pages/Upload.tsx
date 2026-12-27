import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles, Scissors } from 'lucide-react'
import type { Asset, Project } from '../api'
import { AssetGrid, PageHead, Uploader, useFetch } from '../components'

export default function UploadPage() {
  const { data: projects } = useFetch<Project[]>('/api/projects')
  const [projectId, setProjectId] = useState<number | null>(null)
  const [role, setRole] = useState('original')
  const [uploaded, setUploaded] = useState<Asset[]>([])
  return (
    <div className="page">
      <PageHead title="Video Upload" sub="Upload one or many files. Uploads are chunked and resumable — if the connection drops, press Resume and only the missing parts are sent." />
      <div className="split">
        <div className="col">
          <Uploader projectId={projectId} role={role} onUploaded={a => setUploaded(x => [a, ...x])} />
          {uploaded.length > 0 && (
            <div className="card">
              <div className="card-head"><h2>Uploaded in this session</h2>
                <div className="row"><Link className="btn sm" to="/editor"><Scissors size={13} />Edit</Link><Link className="btn sm primary" to="/auto"><Sparkles size={13} />AI Auto Edit</Link></div></div>
              <AssetGrid assets={uploaded} />
              <p className="muted small" style={{ marginTop: 8 }}>A low-resolution preview proxy, thumbnail and waveform are generated in the background (see Rendering Queue).</p>
            </div>
          )}
        </div>
        <div className="card col">
          <h2>Upload options</h2>
          <label className="field">Add to project
            <select value={projectId ?? ''} onChange={e => setProjectId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">— Library only —</option>
              {projects?.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="field">File purpose
            <select value={role} onChange={e => setRole(e.target.value)}>
              <option value="original">Footage (original)</option>
              <option value="music">Background music (licensed)</option>
              <option value="background">Background image / video</option>
              <option value="logo">Logo / watermark</option>
            </select>
          </label>
          <div className="hr" />
          <ul className="muted small" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.8 }}>
            <li>Original footage is stored read-only and is <b>never deleted</b> by any edit.</li>
            <li>Every file is checked (type, content signature, FFprobe) before it is accepted.</li>
            <li>Upload limit is set by the administrator (default 10 GB per file).</li>
            <li>3 chunks upload in parallel; failed chunks retry automatically.</li>
          </ul>
        </div>
      </div>
    </div>
  )
}
