import { ExternalLink } from 'lucide-react'
import { PageHead, useFetch } from '../components'

const CLS: Record<string, string> = { integrated: 'ok', optional: 'info', evaluated: '' }

export default function Repos() {
  const { data } = useFetch<any[]>('/api/repos')
  const groups = ['integrated', 'optional', 'evaluated']
  return (
    <div className="page">
      <PageHead title="GitHub Repository Manager" sub="Open-source projects reviewed for this studio: licence, commercial-use notes, what they power, and the version installed on this server." />
      {groups.map(g => (
        <div key={g} className="card" style={{ marginBottom: 14 }}>
          <div className="card-head"><h2 style={{ textTransform: 'capitalize' }}>{g === 'evaluated' ? 'Evaluated — not integrated' : g}</h2></div>
          <div className="table-wrap"><table className="tbl"><thead><tr><th>Repository</th><th>Licence</th><th>Commercial use</th><th>Used for</th><th>Installed</th></tr></thead><tbody>
            {data?.filter(r => r.status === g).map(r => <tr key={r.name}>
              <td><a href={r.url} target="_blank" rel="noreferrer"><b>{r.name}</b> <ExternalLink size={11} /></a>{r.module && <div className="faint small mono">{r.module}</div>}</td>
              <td className="small">{r.license}</td>
              <td className="small muted" style={{ maxWidth: 260 }}>{r.commercial}</td>
              <td className="small" style={{ maxWidth: 360 }}>{r.used_for.join(' · ')}{r.notes && <div className="faint">{r.notes}</div>}</td>
              <td>{g === 'evaluated' ? <span className="badge">not used</span> : r.installed_version ? <span className={`badge ${CLS[g]}`}>{String(r.installed_version).slice(0, 28)}</span>
                : r.installed_version === null ? <span className="badge warn">missing</span> : <span className="badge ok">bundled</span>}</td>
            </tr>)}
          </tbody></table></div>
        </div>))}
    </div>
  )
}
