// SQLite storage (built into Node 22.5+) for media, projects and renders.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

export const newId = () => crypto.randomBytes(9).toString('base64url');
const now = () => new Date().toISOString();

export function openDb(file) {
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL CHECK (kind IN ('video','image','audio')),
      name TEXT NOT NULL,
      file TEXT NOT NULL,
      size INTEGER NOT NULL,
      probe TEXT,
      status TEXT NOT NULL DEFAULT 'processing',
      error TEXT,
      proxy TEXT,
      thumbs TEXT,
      waveform TEXT,
      analysis TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      spec TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS renders (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('preview','export')),
      status TEXT NOT NULL,
      progress REAL NOT NULL DEFAULT 0,
      file TEXT,
      filename TEXT,
      size INTEGER,
      duration REAL,
      error TEXT,
      spec TEXT NOT NULL,
      created_at TEXT NOT NULL,
      finished_at TEXT
    );
    CREATE INDEX IF NOT EXISTS renders_project ON renders(project_id, created_at);
  `);
  // Anything that was mid-flight when the server stopped cannot resume.
  db.prepare(`UPDATE renders SET status='failed', error='Server restarted during render' WHERE status IN ('queued','running')`).run();
  db.prepare(`UPDATE media SET status='failed', error='Server restarted while processing' WHERE status='processing'`).run();

  const parse = (row, ...cols) => {
    if (!row) return row;
    const out = { ...row };
    for (const c of cols) out[c] = row[c] ? JSON.parse(row[c]) : null;
    return out;
  };

  return {
    raw: db,
    close: () => db.close(),

    insertMedia(m) {
      db.prepare(`INSERT INTO media (id, kind, name, file, size, probe, status, created_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(m.id, m.kind, m.name, m.file, m.size, JSON.stringify(m.probe), m.status, now());
    },
    updateMedia(id, fields) {
      const cols = Object.keys(fields);
      if (!cols.length) return;
      const vals = cols.map((c) => (fields[c] !== null && typeof fields[c] === 'object' ? JSON.stringify(fields[c]) : fields[c]));
      db.prepare(`UPDATE media SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...vals, id);
    },
    getMedia: (id) => parse(db.prepare('SELECT * FROM media WHERE id = ?').get(id), 'probe', 'analysis'),
    listMedia: (kind) => (kind
      ? db.prepare('SELECT * FROM media WHERE kind = ? ORDER BY created_at DESC').all(kind)
      : db.prepare('SELECT * FROM media ORDER BY created_at DESC').all()).map((r) => parse(r, 'probe', 'analysis')),
    deleteMedia: (id) => db.prepare('DELETE FROM media WHERE id = ?').run(id),

    insertProject(p) {
      const t = now();
      db.prepare('INSERT INTO projects (id, media_id, name, spec, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(p.id, p.media_id, p.name, JSON.stringify(p.spec), t, t);
    },
    updateProject(id, { name, spec }) {
      const cur = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
      if (!cur) return;
      db.prepare('UPDATE projects SET name = ?, spec = ?, updated_at = ? WHERE id = ?')
        .run(name ?? cur.name, spec ? JSON.stringify(spec) : cur.spec, now(), id);
    },
    getProject: (id) => parse(db.prepare('SELECT * FROM projects WHERE id = ?').get(id), 'spec'),
    listProjects: () => db.prepare(`SELECT p.id, p.media_id, p.name, p.created_at, p.updated_at, m.name AS media_name, m.thumbs
                                    FROM projects p JOIN media m ON m.id = p.media_id ORDER BY p.updated_at DESC`).all(),
    projectsForMedia: (mediaId) => db.prepare('SELECT id FROM projects WHERE media_id = ?').all(mediaId),
    deleteProject: (id) => db.prepare('DELETE FROM projects WHERE id = ?').run(id),

    insertRender(r) {
      db.prepare(`INSERT INTO renders (id, project_id, kind, status, progress, spec, created_at)
                  VALUES (?, ?, ?, 'queued', 0, ?, ?)`).run(r.id, r.project_id, r.kind, JSON.stringify(r.spec), now());
    },
    updateRender(id, fields) {
      const cols = Object.keys(fields);
      if (!cols.length) return;
      db.prepare(`UPDATE renders SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => fields[c]), id);
    },
    finishRender(id, fields) {
      this.updateRender(id, { ...fields, finished_at: now() });
    },
    getRender: (id) => parse(db.prepare('SELECT * FROM renders WHERE id = ?').get(id), 'spec'),
    rendersForProject: (pid) => db.prepare(`SELECT id, project_id, kind, status, progress, filename, size, duration, error, created_at, finished_at
                                            FROM renders WHERE project_id = ? ORDER BY created_at DESC LIMIT 50`).all(pid),
    rendersFilesForProject: (pid) => db.prepare('SELECT file FROM renders WHERE project_id = ? AND file IS NOT NULL').all(pid),
    deleteRender: (id) => db.prepare('DELETE FROM renders WHERE id = ?').run(id),
  };
}
