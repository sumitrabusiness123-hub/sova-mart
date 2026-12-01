// Sova Video Studio – browser editor.
import {
  normalizeSpec, outputDuration, sourceToOutput, outputToSource, splitAt, formatTime, parseSrt,
  outputSize, round3, MIN_SEGMENT,
} from './lib/spec.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const el = (tag, props = {}, ...children) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    // Through CSSOM, not a style="" attribute: the Content-Security-Policy blocks inline style attributes.
    else if (k === 'style') n.style.cssText = v;
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
};
const fmtBytes = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
const TEXT_SCALE = { small: 0.045, medium: 0.062, large: 0.085 };

const state = {
  health: null,
  mediaTab: 'video',
  media: [],
  projects: [],
  project: null,
  source: null, // media record of the open project
  spec: null,
  renders: [],
  undo: [],
  redo: [],
  liveBase: null, // spec before a slider drag started (for undo)
  sel: 0,
  view: 'edit', // edit | source | render
  playIdx: 0,
  saveTimer: null,
  saving: false,
  saveQueued: false,
  lastAi: null,
};

// ---------------- API ----------------
async function api(method, url, body) {
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try { res = await fetch(url, opts); } catch { throw new Error('Cannot reach the studio server. Is it still running?'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

let toastTimer;
function toast(msg, isErr = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('err', isErr);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, isErr ? 7000 : 4000);
}
const fail = (err) => toast(err.message || String(err), true);

// ---------------- health ----------------
async function loadHealth() {
  try {
    state.health = await api('GET', '/api/health');
    const pill = $('#healthPill');
    if (state.health.ffmpeg.ok) {
      pill.textContent = `FFmpeg ${state.health.ffmpeg.version.split('-')[0]} · AI ${state.health.ai ? 'on' : 'off'}`;
      pill.className = 'status-pill ok';
      pill.title = state.health.ai ? `AI assistant: ${state.health.aiModel}` : 'AI assistant off: set ANTHROPIC_API_KEY on the server to enable it';
    } else {
      pill.textContent = 'FFmpeg missing';
      pill.className = 'status-pill bad';
      pill.title = state.health.ffmpeg.error;
      $('#welcomeHint').textContent = `FFmpeg is not installed on the server: ${state.health.ffmpeg.error}`;
    }
    renderAiStatus();
  } catch (err) {
    $('#healthPill').textContent = 'Offline';
    $('#healthPill').className = 'status-pill bad';
  }
}

// ---------------- library ----------------
async function refreshMedia() {
  const { media } = await api('GET', '/api/media');
  state.media = media;
  renderMediaList();
  renderAssetSelects();
  if (state.source) {
    const fresh = media.find((m) => m.id === state.source.id);
    if (fresh && fresh.status !== state.source.status) {
      state.source = fresh;
      loadSourceVideo();
      renderAll();
    } else if (fresh) state.source = fresh;
  }
}

async function refreshProjects() {
  const { projects } = await api('GET', '/api/projects');
  state.projects = projects;
  renderProjectList();
}

function mediaSub(m) {
  const parts = [];
  if (m.probe?.duration && m.kind !== 'image') parts.push(formatTime(m.probe.duration, false));
  if (m.probe?.video) parts.push(`${m.probe.video.displayWidth}×${m.probe.video.displayHeight}`);
  parts.push(fmtBytes(m.size));
  return parts.join(' · ');
}

function renderMediaList() {
  const list = $('#mediaList');
  const items = state.media.filter((m) => m.kind === state.mediaTab);
  list.replaceChildren(...items.map((m) => {
    const thumb = el('div', { class: 'thumb' });
    if (m.kind === 'video' && m.hasThumbs) thumb.style.backgroundImage = `url(/api/media/${m.id}/file/poster)`;
    else if (m.kind === 'image' && m.hasThumbs) thumb.style.backgroundImage = `url(/api/media/${m.id}/file/thumbs)`;
    else thumb.textContent = m.kind === 'audio' ? '♪' : '🎞';
    const badges = [];
    if (m.status === 'processing') badges.push(el('span', { class: 'badge processing' }, m.error || 'Processing…'));
    if (m.status === 'failed') badges.push(el('span', { class: 'badge failed', title: m.error || '' }, 'Failed'));
    if (m.probe?.video?.hdr) badges.push(el('span', { class: 'badge hdr', title: 'HDR video – converted to normal colours on export' }, 'HDR'));
    const actions = el('div', { class: 'actions' });
    if (m.kind === 'video') actions.append(el('button', { class: 'btn tiny', onclick: () => newProject(m) }, 'Edit'));
    if (m.kind === 'image' && state.project) actions.append(el('button', { class: 'btn tiny', disabled: m.status !== 'ready', onclick: () => useAsLogo(m.id) }, 'Use as logo'));
    if (m.kind === 'audio' && state.project) actions.append(el('button', { class: 'btn tiny', disabled: m.status !== 'ready', onclick: () => useAsMusic(m.id) }, 'Use as music'));
    if (m.status === 'failed') actions.append(el('button', { class: 'btn tiny', onclick: () => retryMedia(m) }, 'Retry'));
    actions.append(el('a', { class: 'btn tiny', href: `/api/media/${m.id}/file/original?download=1`, title: 'Download original' }, '⬇'));
    actions.append(el('button', { class: 'btn tiny danger', 'aria-label': `Delete ${m.name}`, onclick: () => deleteMedia(m) }, '✕'));
    return el('li', { class: `card${state.source?.id === m.id ? ' active' : ''}` },
      thumb,
      el('div', { class: 'meta' },
        el('span', { class: 'name', title: m.name }, m.name),
        el('span', { class: 'sub' }, mediaSub(m)),
        badges.length ? el('div', {}, ...badges) : null,
        actions));
  }));
  $('#mediaEmpty').hidden = items.length > 0;
}

function renderProjectList() {
  const list = $('#projectList');
  list.replaceChildren(...state.projects.map((p) => {
    const thumb = el('div', { class: 'thumb' });
    if (p.thumbs) thumb.style.backgroundImage = `url(/api/media/${p.media_id}/file/poster)`;
    return el('li', { class: `card${state.project?.id === p.id ? ' active' : ''}` },
      thumb,
      el('div', { class: 'meta' },
        el('span', { class: 'name', title: p.name }, p.name),
        el('span', { class: 'sub' }, `Edited ${new Date(p.updated_at).toLocaleString()}`),
        el('div', { class: 'actions' },
          el('button', { class: 'btn tiny', onclick: () => openProject(p.id) }, 'Open'),
          el('button', { class: 'btn tiny danger', 'aria-label': `Delete project ${p.name}`, onclick: () => deleteProject(p) }, '✕'))));
  }));
  $('#projectEmpty').hidden = state.projects.length > 0;
}

function renderAssetSelects() {
  const fill = (select, kind, current, none) => {
    const ready = state.media.filter((m) => m.kind === kind && m.status === 'ready');
    select.replaceChildren(el('option', { value: '' }, none), ...ready.map((m) => el('option', { value: m.id }, m.name)));
    if (current && !ready.some((m) => m.id === current)) select.append(el('option', { value: current }, '(missing file)'));
    select.value = current || '';
  };
  fill($('#logoSelect'), 'image', state.spec?.logo?.mediaId, 'No logo');
  fill($('#musicSelect'), 'audio', state.spec?.music?.mediaId, 'No music');
}

// ---------------- uploads ----------------
const uploadQueue = [];
let uploading = false;

function queueUploads(files) {
  for (const f of files) {
    const row = el('li', {}, el('div', {}, f.name), el('div', { class: 'bar' }, el('i')), el('div', { class: 'small muted' }, 'Waiting…'));
    $('#uploads').append(row);
    uploadQueue.push({ file: f, row });
  }
  pumpUploads();
}

async function pumpUploads() {
  if (uploading) return;
  uploading = true;
  while (uploadQueue.length) {
    const { file, row } = uploadQueue.shift();
    const bar = $('.bar i', row);
    const note = $('.small', row);
    const max = state.health?.maxUploadBytes;
    if (max && file.size > max) {
      note.textContent = `Too large (limit ${fmtBytes(max)})`;
      note.className = 'small st-failed';
      continue;
    }
    try {
      const media = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/media');
        xhr.setRequestHeader('X-Filename', encodeURIComponent(file.name));
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            bar.style.width = `${(e.loaded / e.total) * 100}%`;
            note.textContent = `Uploading ${Math.round((e.loaded / e.total) * 100)}% of ${fmtBytes(e.total)}`;
          }
        };
        xhr.upload.onload = () => { note.textContent = 'Checking file…'; };
        xhr.onload = () => {
          let data = {};
          try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
          if (xhr.status >= 200 && xhr.status < 300) resolve(data.media);
          else reject(new Error(data.error || `Upload failed (${xhr.status})`));
        };
        xhr.onerror = () => reject(new Error('Upload failed: connection lost'));
        xhr.send(file);
      });
      bar.style.width = '100%';
      note.textContent = media.kind === 'video' ? 'Uploaded – preparing preview…' : 'Uploaded';
      setTimeout(() => row.remove(), 4000);
      state.mediaTab = media.kind;
      selectMediaTab(media.kind);
      await refreshMedia();
    } catch (err) {
      note.textContent = err.message;
      note.className = 'small st-failed';
    }
  }
  uploading = false;
}

function selectMediaTab(kind) {
  state.mediaTab = kind;
  for (const b of $$('#mediaTabs button')) b.setAttribute('aria-selected', String(b.dataset.kind === kind));
  renderMediaList();
}

async function retryMedia(m) {
  try { await api('POST', `/api/media/${m.id}/retry`); await refreshMedia(); } catch (err) { fail(err); }
}

async function deleteMedia(m) {
  const used = state.projects.filter((p) => p.media_id === m.id).length;
  const msg = used ? `Delete “${m.name}” and its ${used} project(s) and renders?` : `Delete “${m.name}”?`;
  if (!confirm(msg)) return;
  try {
    await api('DELETE', `/api/media/${m.id}`);
    if (state.source?.id === m.id) closeProject();
    await Promise.all([refreshMedia(), refreshProjects()]);
  } catch (err) { fail(err); }
}

async function newProject(m) {
  try {
    const { project } = await api('POST', '/api/projects', { mediaId: m.id });
    await refreshProjects();
    await openProject(project.id);
  } catch (err) { fail(err); }
}

async function deleteProject(p) {
  if (!confirm(`Delete the project “${p.name}” and its renders? The original video stays in your library.`)) return;
  try {
    await api('DELETE', `/api/projects/${p.id}`);
    if (state.project?.id === p.id) closeProject();
    await refreshProjects();
  } catch (err) { fail(err); }
}

// ---------------- project ----------------
async function openProject(id) {
  await flushSave();
  try {
    const data = await api('GET', `/api/projects/${id}`);
    state.project = data.project;
    state.source = data.media;
    state.renders = data.renders;
    state.spec = normalizeSpec(data.project.spec, data.media.probe.duration);
    state.undo = [];
    state.redo = [];
    state.sel = 0;
    state.playIdx = 0;
    state.lastAi = null;
    $('#aiResult').hidden = true;
    location.hash = `project=${id}`;
    $('#welcome').hidden = true;
    $('#workspace').hidden = false;
    $('#tools').hidden = false;
    $('#projectTitleWrap').hidden = false;
    $('#projectName').value = data.project.name;
    setSaveState('Saved');
    setView('edit');
    loadSourceVideo();
    renderAll();
    renderProjectList();
    renderMediaList();
    if (window.matchMedia('(max-width: 980px)').matches) $('#library').classList.add('collapsed');
  } catch (err) {
    fail(err);
    if (location.hash.includes(id)) history.replaceState(null, '', location.pathname);
  }
}

function closeProject() {
  state.project = null;
  state.source = null;
  state.spec = null;
  const v = $('#video');
  v.pause();
  v.removeAttribute('src');
  v.load();
  $('#workspace').hidden = true;
  $('#tools').hidden = true;
  $('#projectTitleWrap').hidden = true;
  $('#welcome').hidden = false;
  history.replaceState(null, '', location.pathname);
  renderProjectList();
  renderMediaList();
}

function loadSourceVideo() {
  const v = $('#video');
  const m = state.source;
  const note = $('#stageNote');
  if (!m) return;
  if (m.status === 'ready' && m.hasProxy) {
    const src = `/api/media/${m.id}/file/proxy`;
    if (!v.src.endsWith(src)) {
      v.src = src;
      v.currentTime = state.spec.segments[0]?.start || 0;
    }
    note.hidden = true;
    $('#stageBg').style.backgroundImage = `url(/api/media/${m.id}/file/poster)`;
  } else if (m.status === 'failed') {
    note.textContent = `This video could not be prepared: ${m.error || 'unknown error'}`;
    note.hidden = false;
  } else {
    note.textContent = m.error || 'Preparing the video…';
    note.hidden = false;
  }
  const thumbs = $('#thumbs');
  thumbs.style.backgroundImage = m.hasThumbs ? `url(/api/media/${m.id}/file/thumbs)` : '';
  const wave = $('#wave');
  if (m.hasWaveform) { wave.src = `/api/media/${m.id}/file/waveform`; wave.hidden = false; } else wave.hidden = true;
}

// ---------------- spec changes, undo, saving ----------------
const duration = () => state.source?.probe?.duration || 0;
const clone = (o) => structuredClone(o);

function commit(next, { record = true } = {}) {
  const prev = state.liveBase || state.spec;
  const clean = normalizeSpec(next, duration());
  if (record && JSON.stringify(prev) !== JSON.stringify(clean)) {
    state.undo.push(prev);
    if (state.undo.length > 150) state.undo.shift();
    state.redo = [];
  }
  state.liveBase = null;
  state.spec = clean;
  if (state.sel >= clean.segments.length) state.sel = clean.segments.length - 1;
  scheduleSave();
  renderAll();
}

// Applies a change while a slider is being dragged, without filling the undo history.
function live(mutate) {
  if (!state.spec) return;
  if (!state.liveBase) state.liveBase = clone(state.spec);
  const next = clone(state.spec);
  mutate(next);
  state.spec = normalizeSpec(next, duration());
  scheduleSave();
  renderControls();
  renderStage();
  renderExportSummary();
}
function endLive() {
  if (!state.liveBase) return;
  const base = state.liveBase;
  state.liveBase = null;
  if (JSON.stringify(base) !== JSON.stringify(state.spec)) {
    state.undo.push(base);
    state.redo = [];
  }
  renderUndo();
}
const update = (mutate) => {
  const next = clone(state.spec);
  mutate(next);
  commit(next);
};

function undo() {
  if (!state.undo.length) return;
  state.redo.push(state.spec);
  state.spec = state.undo.pop();
  scheduleSave();
  renderAll();
}
function redo() {
  if (!state.redo.length) return;
  state.undo.push(state.spec);
  state.spec = state.redo.pop();
  scheduleSave();
  renderAll();
}

function setSaveState(text) { $('#saveState').textContent = text; }

function scheduleSave() {
  if (!state.project) return;
  setSaveState('Unsaved changes…');
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(save, 700);
}

async function save() {
  clearTimeout(state.saveTimer);
  state.saveTimer = null;
  if (!state.project) return;
  if (state.saving) { state.saveQueued = true; return; }
  state.saving = true;
  setSaveState('Saving…');
  const pid = state.project.id;
  try {
    const { project } = await api('PUT', `/api/projects/${pid}`, { spec: state.spec, name: $('#projectName').value });
    if (state.project?.id === pid) {
      state.project.name = project.name;
      setSaveState(`Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
    }
  } catch (err) {
    setSaveState('Not saved – retrying');
    state.saveTimer = setTimeout(save, 3000);
    fail(err);
  } finally {
    state.saving = false;
    if (state.saveQueued) { state.saveQueued = false; save(); }
  }
}

async function flushSave() {
  if (state.saveTimer) await save();
}

// ---------------- rendering the UI ----------------
function renderAll() {
  if (!state.spec) return;
  renderControls();
  renderTimeline();
  renderStage();
  renderTitles();
  renderCaptions();
  renderAnalysis();
  renderExportSummary();
  renderRenders();
  renderAssetSelects();
  renderUndo();
}

function renderUndo() {
  $('#undoBtn').disabled = !state.undo.length;
  $('#redoBtn').disabled = !state.redo.length;
}

function setVal(id, v) {
  const n = document.getElementById(id);
  if (!n || document.activeElement === n) return;
  if (n.type === 'checkbox') n.checked = Boolean(v);
  else n.value = v;
}

function renderControls() {
  const s = state.spec;
  setVal('aspect', s.aspect);
  setVal('fit', s.fit);
  $('#fitField').hidden = s.aspect === 'original';
  $('#focusFields').hidden = s.aspect === 'original' || s.fit !== 'crop';
  setVal('focusX', s.focusX);
  setVal('focusY', s.focusY);
  setVal('flipH', s.flipH);
  setVal('flipV', s.flipV);
  setVal('speed', s.speed);
  $('#speedOut').textContent = `${s.speed}×`;
  setVal('fadeIn', s.fadeIn);
  setVal('fadeOut', s.fadeOut);
  $('#fadeInOut').textContent = `${s.fadeIn} s`;
  $('#fadeOutOut').textContent = `${s.fadeOut} s`;
  for (const b of $$('#presetGrid .preset')) b.setAttribute('aria-pressed', String(b.dataset.preset === s.color.preset));
  setVal('brightness', s.color.brightness);
  setVal('contrast', s.color.contrast);
  setVal('saturation', s.color.saturation);
  $('#brightnessOut').textContent = s.color.brightness.toFixed(2);
  $('#contrastOut').textContent = s.color.contrast.toFixed(2);
  $('#saturationOut').textContent = s.color.saturation.toFixed(2);
  setVal('sharpen', s.color.sharpen);
  setVal('letterboxChk', s.color.letterbox);
  $('#logoFields').hidden = !s.logo;
  if (s.logo) {
    setVal('logoPos', s.logo.position);
    setVal('logoScale', s.logo.scale);
    setVal('logoOpacity', s.logo.opacity);
    $('#logoScaleOut').textContent = `${Math.round(s.logo.scale * 100)}% width`;
    $('#logoOpacityOut').textContent = `${Math.round(s.logo.opacity * 100)}%`;
  }
  setVal('volume', s.audio.volume);
  $('#volumeOut').textContent = `${Math.round(s.audio.volume * 100)}%`;
  setVal('mute', s.audio.mute);
  setVal('normalize', s.audio.normalize);
  setVal('denoise', s.audio.denoise);
  const hasAudio = Boolean(state.source?.probe?.audio);
  for (const id of ['volume', 'mute', 'normalize', 'denoise']) $(`#${id}`).disabled = !hasAudio && id !== 'normalize';
  $('#musicFields').hidden = !s.music;
  if (s.music) {
    setVal('musicVol', s.music.volume);
    $('#musicVolOut').textContent = `${Math.round(s.music.volume * 100)}%`;
    setVal('duck', s.music.duck);
    setVal('musicOffset', s.music.offset);
    const mp = $('#musicPreview');
    const src = `/api/media/${s.music.mediaId}/file/original`;
    if (!mp.src.endsWith(src)) mp.src = src;
  }
  setVal('capSize', s.captionStyle.size);
  setVal('capPos', s.captionStyle.position);
  setVal('capColor', s.captionStyle.color);
  setVal('capBox', s.captionStyle.box);
  setVal('resolution', s.export.resolution);
  setVal('quality', s.export.quality);
  setVal('fps', s.export.fps);
  setVal('filename', s.export.filename);
  $('#srtExport').href = `/api/projects/${state.project.id}/captions.srt`;
  const l = state.source?.analysis?.loudness;
  $('#loudnessInfo').textContent = !hasAudio ? 'This video has no sound.' : l ? `Measured loudness: ${l.integrated} LUFS (social media target is −14).` : '';
}

function renderAnalysis() {
  const a = state.source?.analysis;
  const box = $('#analysisInfo');
  if (state.source?.status !== 'ready') { box.textContent = 'Analysing the video…'; return; }
  const sil = a?.silences?.length || 0;
  const scn = a?.scenes?.length || 0;
  box.textContent = `Found ${sil} pause${sil === 1 ? '' : 's'} and ${scn} shot change${scn === 1 ? '' : 's'}. Edit length: ${formatTime(outputDuration(state.spec))}.`;
  for (const b of $$('[data-auto]')) b.disabled = state.source.status !== 'ready';
}

function renderAiStatus() {
  const on = state.health?.ai;
  $('#aiStatus').textContent = on
    ? 'Describe the edit you want. Claude changes the settings; you can undo it.'
    : 'Not set up: the server needs an Anthropic API key (ANTHROPIC_API_KEY). The automatic edits above still work.';
  $('#aiBtn').disabled = !on;
}

// ---------------- timeline ----------------
let tlZoom = 1;
function renderTimeline() {
  const d = duration();
  const track = $('#track');
  const tl = $('#timeline');
  track.style.width = `${Math.max(tl.clientWidth, 200) * tlZoom}px`;
  const pct = (t) => `${(t / d) * 100}%`;

  // Ruler: about one label every 90 px.
  const widthPx = Math.max(tl.clientWidth, 200) * tlZoom;
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800];
  const step = steps.find((s) => (s / d) * widthPx >= 90) || 3600;
  const ticks = [];
  for (let t = 0; t <= d + 1e-6 && ticks.length < 400; t += step) ticks.push(el('span', { style: `left:${pct(t)}` }, formatTime(t, step < 1)));
  $('#ruler').replaceChildren(...ticks);

  const a = state.source?.analysis;
  const marks = [];
  for (const s of a?.silences || []) marks.push(el('div', { class: 'sil', style: `left:${pct(s.start)};width:${pct((s.end ?? d) - s.start)}`, title: 'Pause' }));
  for (const t of a?.scenes || []) marks.push(el('div', { class: 'scn', style: `left:${pct(t)}` }));
  $('#markers').replaceChildren(...marks);

  const segs = state.spec.segments.map((s, i) => {
    const n = el('div', { class: `seg${i === state.sel ? ' sel' : ''}`, style: `left:${pct(s.start)};width:${pct(s.end - s.start)}`, dataset: { i } },
      el('span', { class: 'num' }, String(i + 1)),
      el('div', { class: 'h l', dataset: { edge: 'start' }, title: 'Drag to trim the start' }),
      el('div', { class: 'h r', dataset: { edge: 'end' }, title: 'Drag to trim the end' }));
    n.title = `Clip ${i + 1}: ${formatTime(s.start)} – ${formatTime(s.end)} (${(s.end - s.start).toFixed(2)} s)`;
    return n;
  });
  $('#segments').replaceChildren(...segs);
  updatePlayhead();
  const many = state.spec.segments.length > 1;
  $('#deleteClipBtn').disabled = !many;
  $('#moveEarlierBtn').disabled = state.sel <= 0;
  $('#moveLaterBtn').disabled = state.sel >= state.spec.segments.length - 1;
}

function timeFromEvent(e) {
  const rect = $('#track').getBoundingClientRect();
  return Math.min(duration(), Math.max(0, ((e.clientX - rect.left) / rect.width) * duration()));
}

function initTimeline() {
  const track = $('#track');
  let drag = null;
  track.addEventListener('pointerdown', (e) => {
    if (!state.spec || e.button !== 0) return;
    const segEl = e.target.closest('.seg');
    const t = timeFromEvent(e);
    if (segEl) {
      state.sel = Number(segEl.dataset.i);
      if (e.target.dataset.edge) {
        drag = { i: state.sel, edge: e.target.dataset.edge };
        state.liveBase = clone(state.spec);
        track.setPointerCapture(e.pointerId);
        e.preventDefault();
        renderTimeline();
        return;
      }
    } else {
      const inside = state.spec.segments.findIndex((s) => t >= s.start && t <= s.end);
      if (inside >= 0) state.sel = inside;
    }
    seekSource(t);
    drag = { scrub: true };
    track.setPointerCapture(e.pointerId);
    renderTimeline();
  });
  track.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const t = timeFromEvent(e);
    if (drag.scrub) { seekSource(t); return; }
    const segs = state.spec.segments;
    const s = segs[drag.i];
    if (drag.edge === 'start') s.start = round3(Math.min(t, s.end - MIN_SEGMENT));
    else s.end = round3(Math.max(t, s.start + MIN_SEGMENT));
    seekSource(drag.edge === 'start' ? s.start : s.end);
    renderTimeline();
    renderExportSummary();
  });
  const end = () => {
    // commit() records state.liveBase (the spec before the drag) for undo.
    if (drag && !drag.scrub) commit(clone(state.spec));
    drag = null;
  };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  $('#zoom').addEventListener('input', (e) => {
    const tl = $('#timeline');
    const center = (tl.scrollLeft + tl.clientWidth / 2) / tl.scrollWidth;
    tlZoom = Number(e.target.value);
    renderTimeline();
    tl.scrollLeft = center * tl.scrollWidth - tl.clientWidth / 2;
  });
  new ResizeObserver(() => { if (state.spec) { renderTimeline(); layoutStage(); } }).observe($('#timeline'));
}

function updatePlayhead() {
  const d = duration();
  if (!d) return;
  const t = $('#video').currentTime || 0;
  $('#playhead').style.left = `${(t / d) * 100}%`;
  const out = sourceToOutput(state.spec, t);
  $('#tcOut').textContent = out === null ? '(cut)' : formatTime(out);
  $('#tcTotal').textContent = formatTime(outputDuration(state.spec));
  $('#tcSrc').textContent = formatTime(t);
}

// ---------------- player ----------------
const video = () => $('#video');

function setView(view) {
  state.view = view;
  $('#viewEditBtn').setAttribute('aria-selected', String(view === 'edit'));
  $('#viewSourceBtn').setAttribute('aria-selected', String(view === 'source'));
  $('#viewRenderBtn').setAttribute('aria-selected', String(view === 'render'));
  const rv = $('#renderVideo');
  $('#stage').hidden = view === 'render';
  rv.hidden = view !== 'render';
  if (view !== 'render') rv.pause(); else video().pause();
  renderStage();
}

function showRender(r) {
  const rv = $('#renderVideo');
  rv.src = `/api/renders/${r.id}/file`;
  $('#viewRenderBtn').disabled = false;
  setView('render');
  rv.play().catch(() => {});
}

function seekSource(t) {
  const v = video();
  v.currentTime = Math.max(0, Math.min(duration(), t));
  const idx = state.spec.segments.findIndex((s) => t >= s.start && t < s.end);
  if (idx >= 0) state.playIdx = idx;
  updatePlayhead();
  renderStage();
}

function seekOutput(t) {
  const total = outputDuration(state.spec);
  const pos = outputToSource(state.spec, Math.max(0, Math.min(total, t)));
  if (pos.index >= 0) state.playIdx = pos.index;
  seekSource(pos.time);
}

function currentOutput() {
  const t = video().currentTime;
  const out = sourceToOutput(state.spec, t);
  if (out !== null) return out;
  // In a cut part: the output position of the next kept clip.
  let acc = 0;
  for (const s of state.spec.segments) {
    if (s.start > t) return acc / state.spec.speed;
    acc += s.end - s.start;
  }
  return outputDuration(state.spec);
}

async function togglePlay() {
  if (state.view === 'render') {
    const rv = $('#renderVideo');
    if (rv.paused) rv.play(); else rv.pause();
    return;
  }
  const v = video();
  if (!v.src) return;
  if (!v.paused) { v.pause(); return; }
  if (state.view === 'edit') {
    const segs = state.spec.segments;
    const t = v.currentTime;
    let idx = segs.findIndex((s) => t >= s.start && t < s.end - 0.05);
    if (idx < 0) {
      idx = segs.findIndex((s) => s.start > t);
      if (idx < 0) idx = 0;
      v.currentTime = segs[idx].start;
    }
    state.playIdx = idx;
  }
  try { await v.play(); } catch { /* user gesture or decode error */ }
}

function playLoop() {
  const v = video();
  if (state.spec && !v.paused && state.view === 'edit') {
    const segs = state.spec.segments;
    let seg = segs[state.playIdx];
    const t = v.currentTime;
    if (!seg || t < seg.start - 0.3 || t > seg.end + 0.3) {
      const idx = segs.findIndex((s) => t >= s.start && t < s.end);
      if (idx >= 0) { state.playIdx = idx; seg = segs[idx]; }
    }
    if (seg && t >= seg.end - 0.04) {
      state.playIdx += 1;
      if (state.playIdx < segs.length) v.currentTime = segs[state.playIdx].start;
      else { v.pause(); state.playIdx = 0; v.currentTime = segs[segs.length - 1].end; }
    }
  }
  if (state.spec) {
    updatePlayhead();
    renderOverlays();
  }
  requestAnimationFrame(playLoop);
}

function layoutStage() {
  const s = state.spec;
  const m = state.source;
  if (!s || !m?.probe?.video) return;
  const { ratio } = outputSize(s, m.probe.video.displayWidth, m.probe.video.displayHeight);
  const r = state.view === 'source' ? m.probe.video.displayWidth / m.probe.video.displayHeight : ratio;
  const wrap = $('#stageWrap');
  const W = wrap.clientWidth;
  const H = wrap.clientHeight;
  let w = W;
  let h = W / r;
  if (h > H) { h = H; w = H * r; }
  const stage = $('#stage');
  stage.style.width = `${Math.floor(w)}px`;
  stage.style.height = `${Math.floor(h)}px`;
  stage.style.aspectRatio = 'auto';
}

const PRESET_CSS = {
  none: '',
  cinematic: 'contrast(1.08) saturate(0.85) sepia(0.08) hue-rotate(-6deg)',
  warm: 'sepia(0.22) saturate(1.15)',
  cool: 'hue-rotate(10deg) saturate(0.95) brightness(1.02)',
  bw: 'grayscale(1) contrast(1.12)',
  vintage: 'sepia(0.45) contrast(0.9) brightness(1.05)',
  vivid: 'saturate(1.35) contrast(1.05)',
};

function renderStage() {
  const s = state.spec;
  if (!s) return;
  layoutStage();
  const v = video();
  const src = state.view === 'source';
  const c = s.color;
  const filters = src ? '' : [PRESET_CSS[c.preset], c.brightness ? `brightness(${(1 + c.brightness * 1.4).toFixed(3)})` : '',
    c.contrast !== 1 ? `contrast(${c.contrast})` : '', c.saturation !== 1 ? `saturate(${c.saturation})` : ''].filter(Boolean).join(' ');
  v.style.filter = filters;
  $('#stageBg').style.filter = `blur(22px) brightness(.85) ${filters}`;

  const rot = src ? 0 : s.rotate;
  const swap = rot === 90 || rot === 270;
  const flip = `scale(${!src && s.flipH ? -1 : 1}, ${!src && s.flipV ? -1 : 1})`;
  v.style.width = swap ? '100cqh' : '100%';
  v.style.height = swap ? '100cqw' : '100%';
  v.style.left = '50%';
  v.style.top = '50%';
  v.style.transform = `translate(-50%, -50%) rotate(${rot}deg) ${flip}`;
  const fit = src || s.aspect === 'original' ? 'contain' : s.fit === 'crop' ? 'cover' : 'contain';
  v.style.objectFit = fit;
  v.style.objectPosition = s.fit === 'crop' && !src ? `${s.focusX * 100}% ${s.focusY * 100}%` : '50% 50%';
  $('#stageBg').hidden = src || s.aspect === 'original' || s.fit !== 'blur';
  $('#vignette').hidden = src || !['cinematic', 'vintage'].includes(c.preset);
  const lb = $('#letterbox');
  lb.hidden = src || !c.letterbox;
  if (!lb.hidden) {
    const stage = $('#stage');
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    lb.style.setProperty('--bar', `${Math.max(0, (H - W / 2.39) / 2)}px`);
  }
  const logo = $('#logoPreview');
  if (!src && s.logo) {
    const want = `/api/media/${s.logo.mediaId}/file/original`;
    if (!logo.src.endsWith(want)) logo.src = want;
    const stage = $('#stage');
    const m = Math.round(Math.min(stage.clientWidth, stage.clientHeight) * 0.03);
    logo.style.width = `${s.logo.scale * 100}%`;
    logo.style.opacity = s.logo.opacity;
    logo.style.left = logo.style.right = logo.style.top = logo.style.bottom = 'auto';
    logo.style.transform = '';
    const p = s.logo.position;
    if (p === 'center') { logo.style.left = '50%'; logo.style.top = '50%'; logo.style.transform = 'translate(-50%,-50%)'; } else {
      logo.style[p[1] === 'l' ? 'left' : 'right'] = `${m}px`;
      logo.style[p[0] === 't' ? 'top' : 'bottom'] = `${m}px`;
    }
    logo.hidden = false;
  } else logo.hidden = true;
  v.playbackRate = src ? 1 : s.speed;
  v.muted = $('#previewMute').checked || (!src && s.audio.mute);
  v.volume = src ? 1 : Math.min(1, s.audio.volume);
  renderOverlays();
}

let lastOverlayKey = '';
function renderOverlays() {
  const s = state.spec;
  const box = $('#overlayTexts');
  const mask = $('#fadeMask');
  if (!s || state.view !== 'edit') {
    if (lastOverlayKey) { box.replaceChildren(); lastOverlayKey = ''; }
    mask.style.opacity = 0;
    return;
  }
  const t = currentOutput();
  const total = outputDuration(s);
  let fade = 0;
  if (s.fadeIn > 0 && t < s.fadeIn) fade = 1 - t / s.fadeIn;
  if (s.fadeOut > 0 && t > total - s.fadeOut) fade = Math.max(fade, (t - (total - s.fadeOut)) / s.fadeOut);
  mask.style.opacity = Math.min(1, Math.max(0, fade)).toFixed(3);

  const stage = $('#stage');
  const W = stage.clientWidth;
  const H = stage.clientHeight;
  const active = [];
  s.texts.forEach((x, i) => { if (t >= x.start && t <= x.end) active.push({ ...x, kind: 't', i }); });
  const cs = s.captionStyle;
  s.captions.forEach((x, i) => { if (t >= x.start && t <= x.end) active.push({ ...x, ...cs, kind: 'c', i }); });
  const key = `${W}x${H}|${JSON.stringify(active)}`;
  if (key === lastOverlayKey) return;
  lastOverlayKey = key;
  box.replaceChildren(...active.map((x) => {
    const size = Math.round(Math.min(W, H) * TEXT_SCALE[x.size]);
    const n = el('div', { class: `ot ${x.box ? 'box' : 'nobox'}` }, el('span', {}, x.text));
    n.style.fontSize = `${size}px`;
    n.style.color = x.color;
    if (x.position === 'top') n.style.top = `${H * 0.08}px`;
    else if (x.position === 'center') { n.style.top = '50%'; n.style.transform = 'translateY(-50%)'; } else n.style.bottom = `${H * 0.1}px`;
    return n;
  }));
}

// ---------------- titles & captions ----------------
function playheadOut() { return round3(currentOutput()); }

function renderTitles() {
  const list = $('#titleList');
  if (list.contains(document.activeElement) && list.children.length === state.spec.texts.length) return;
  const tpl = $('#tplTitle');
  list.replaceChildren(...state.spec.texts.map((t, i) => {
    const li = tpl.content.firstElementChild.cloneNode(true);
    $('.t-text', li).value = t.text;
    $('.t-start', li).value = t.start;
    $('.t-end', li).value = t.end;
    $('.t-pos', li).value = t.position;
    $('.t-size', li).value = t.size;
    $('.t-color', li).value = t.color;
    $('.t-box', li).checked = t.box;
    const set = (k, v, rec = false) => {
      if (rec) update((s) => { s.texts[i][k] = v; });
      else live((s) => { s.texts[i][k] = v; });
    };
    $('.t-text', li).addEventListener('input', (e) => set('text', e.target.value));
    $('.t-text', li).addEventListener('change', endLive);
    $('.t-start', li).addEventListener('change', (e) => set('start', Number(e.target.value), true));
    $('.t-end', li).addEventListener('change', (e) => set('end', Number(e.target.value), true));
    $('.t-start-here', li).addEventListener('click', () => set('start', playheadOut(), true));
    $('.t-end-here', li).addEventListener('click', () => set('end', playheadOut(), true));
    $('.t-pos', li).addEventListener('change', (e) => set('position', e.target.value, true));
    $('.t-size', li).addEventListener('change', (e) => set('size', e.target.value, true));
    $('.t-color', li).addEventListener('change', (e) => set('color', e.target.value, true));
    $('.t-box', li).addEventListener('change', (e) => set('box', e.target.checked, true));
    $('.t-del', li).addEventListener('click', () => update((s) => { s.texts.splice(i, 1); }));
    return li;
  }));
  $('#titleEmpty').hidden = state.spec.texts.length > 0;
}

function renderCaptions() {
  const list = $('#captionList');
  if (list.contains(document.activeElement) && list.children.length === state.spec.captions.length) return;
  const tpl = $('#tplCaption');
  const items = state.spec.captions.slice(0, 400);
  list.replaceChildren(...items.map((c, i) => {
    const li = tpl.content.firstElementChild.cloneNode(true);
    $('.c-start', li).value = c.start;
    $('.c-end', li).value = c.end;
    $('.c-text', li).value = c.text;
    $('.c-text', li).addEventListener('input', (e) => live((s) => { s.captions[i].text = e.target.value; }));
    $('.c-text', li).addEventListener('change', endLive);
    $('.c-start', li).addEventListener('change', (e) => update((s) => { s.captions[i].start = Number(e.target.value); }));
    $('.c-end', li).addEventListener('change', (e) => update((s) => { s.captions[i].end = Number(e.target.value); }));
    $('.c-go', li).addEventListener('click', () => seekOutput(c.start + 0.01));
    $('.c-del', li).addEventListener('click', () => update((s) => { s.captions.splice(i, 1); }));
    return li;
  }));
  if (state.spec.captions.length > items.length) list.append(el('li', { class: 'small muted' }, `…and ${state.spec.captions.length - items.length} more (all are kept and rendered).`));
  $('#captionEmpty').hidden = state.spec.captions.length > 0;
}

// ---------------- renders ----------------
function renderRenders() {
  const list = $('#renderList');
  list.replaceChildren(...state.renders.map((r) => {
    const status = { queued: 'Waiting…', running: `Rendering ${Math.round(r.progress * 100)}%`, done: 'Ready', failed: 'Failed', canceled: 'Canceled' }[r.status] || r.status;
    const row = el('div', { class: 'row' },
      el('b', {}, r.kind === 'preview' ? 'Preview' : 'Export'),
      el('span', { class: `st-${r.status}` }, status),
      r.status === 'done' ? el('span', { class: 'muted' }, `${formatTime(r.duration, false)} · ${fmtBytes(r.size)}`) : null);
    const actions = el('div', { class: 'row' });
    if (r.status === 'done') {
      actions.append(el('button', { class: 'btn tiny', onclick: () => showRender(r) }, '▶ Play'));
      actions.append(el('a', { class: 'btn tiny primary', href: `/api/renders/${r.id}/file?download=1`, download: r.filename }, '⬇ Download MP4'));
    }
    if (r.status === 'queued' || r.status === 'running') actions.append(el('button', { class: 'btn tiny', onclick: () => cancelRender(r) }, 'Cancel'));
    else actions.append(el('button', { class: 'btn tiny danger', 'aria-label': 'Delete render', onclick: () => deleteRender(r) }, '✕'));
    const bar = r.status === 'running' || r.status === 'queued' ? el('div', { class: 'bar' }, el('i', { style: `width:${Math.round(r.progress * 100)}%` })) : null;
    return el('li', {}, row, bar, r.error ? el('div', { class: 'err' }, r.error) : null, actions,
      el('div', { class: 'muted' }, new Date(r.created_at).toLocaleString()));
  }));
  $('#renderEmpty').hidden = state.renders.length > 0;
  const lastDone = state.renders.find((r) => r.status === 'done');
  $('#viewRenderBtn').disabled = !lastDone;
}

async function startRender(kind) {
  await flushSave();
  try {
    const { render } = await api('POST', `/api/projects/${state.project.id}/render`, { kind });
    state.renders.unshift(render);
    renderRenders();
    selectToolTab('export');
    toast(kind === 'preview' ? 'Rendering a quick preview…' : 'Export started. It will appear below when ready.');
  } catch (err) { fail(err); }
}

async function cancelRender(r) {
  try { await api('POST', `/api/renders/${r.id}/cancel`); await refreshRenders(); } catch (err) { fail(err); }
}
async function deleteRender(r) {
  try {
    await api('DELETE', `/api/renders/${r.id}`);
    state.renders = state.renders.filter((x) => x.id !== r.id);
    renderRenders();
  } catch (err) { fail(err); }
}

async function refreshRenders() {
  if (!state.project) return;
  const before = new Map(state.renders.map((r) => [r.id, r.status]));
  const { renders } = await api('GET', `/api/projects/${state.project.id}`);
  state.renders = renders;
  renderRenders();
  for (const r of renders) {
    const was = before.get(r.id);
    if (was && was !== 'done' && r.status === 'done') {
      if (r.kind === 'preview') showRender(r);
      toast(r.kind === 'preview' ? 'Preview ready.' : `Export ready: ${r.filename}`);
    }
    if (was && was !== 'failed' && r.status === 'failed') toast(`Render failed: ${r.error}`, true);
  }
}

function renderExportSummary() {
  const s = state.spec;
  const v = state.source?.probe?.video;
  if (!s || !v) return;
  const { width, height } = outputSize(s, v.displayWidth, v.displayHeight);
  const parts = [`Output: ${width}×${height}`, `${formatTime(outputDuration(s))} long`, `${s.segments.length} clip${s.segments.length === 1 ? '' : 's'}`];
  if (v.hdr) parts.push('HDR → normal colours');
  $('#exportSummary').textContent = parts.join(' · ');
}

// ---------------- AI & automatic edits ----------------
async function runAuto(action) {
  await flushSave();
  try {
    const body = { action };
    if (action === 'short') body.maxSeconds = Number($('#shortLen').value) || 60;
    const { summary, spec } = await api('POST', `/api/projects/${state.project.id}/auto`, body);
    commit(spec);
    state.sel = 0;
    toast(summary);
  } catch (err) { fail(err); }
}

async function runAi() {
  const instruction = $('#aiPrompt').value.trim();
  if (!instruction) { $('#aiPrompt').focus(); return; }
  const btn = $('#aiBtn');
  const out = $('#aiResult');
  btn.disabled = true;
  btn.textContent = 'Claude is editing…';
  out.hidden = true;
  try {
    const before = clone(state.spec);
    const { summary, spec } = await api('POST', `/api/projects/${state.project.id}/ai`, { instruction, spec: state.spec });
    commit(spec);
    state.lastAi = before;
    out.className = 'ai-result';
    out.replaceChildren(el('div', {}, summary || 'Done.'), el('div', { class: 'btn-row' },
      el('button', { class: 'btn small', onclick: () => { if (state.lastAi) { commit(state.lastAi); state.lastAi = null; out.hidden = true; } } }, 'Undo this change'),
      el('button', { class: 'btn small', onclick: () => startRender('preview') }, 'Render preview')));
    out.hidden = false;
  } catch (err) {
    out.className = 'ai-result err';
    out.textContent = err.message;
    out.hidden = false;
  } finally {
    btn.textContent = 'Apply with AI';
    renderAiStatus();
  }
}

function useAsLogo(id) {
  if (!state.spec) return;
  update((s) => { s.logo = { mediaId: id, position: s.logo?.position || 'tr', scale: s.logo?.scale || 0.15, opacity: s.logo?.opacity ?? 0.9 }; });
  selectToolTab('look');
}
function useAsMusic(id) {
  if (!state.spec) return;
  update((s) => { s.music = { mediaId: id, volume: s.music?.volume ?? 0.35, duck: s.music?.duck ?? true, offset: 0 }; });
  selectToolTab('audio');
}

function selectToolTab(tab) {
  for (const b of $$('#toolTabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const p of $$('.tool-panel')) p.hidden = p.dataset.panel !== tab;
}

// ---------------- clip operations ----------------
function splitClip() {
  const t = video().currentTime;
  const before = state.spec.segments.length;
  const segments = splitAt(state.spec.segments, t);
  if (segments.length === before) { toast('Move the playhead inside a clip (at least 0.1 s from its edges) to split it.'); return; }
  const idx = segments.findIndex((s) => Math.abs(s.start - round3(t)) < 1e-6);
  update((s) => { s.segments = segments; });
  state.sel = Math.max(0, idx);
  renderTimeline();
}
function deleteClip() {
  if (state.spec.segments.length <= 1) { toast('A video needs at least one clip.'); return; }
  const i = state.sel;
  update((s) => { s.segments.splice(i, 1); });
  state.sel = Math.min(i, state.spec.segments.length - 1);
  renderTimeline();
}
function setEdge(edge) {
  const t = round3(video().currentTime);
  const i = state.sel;
  const seg = state.spec.segments[i];
  if (!seg) return;
  if (edge === 'start' && t > seg.end - MIN_SEGMENT) { toast('The playhead is after the end of the selected clip.'); return; }
  if (edge === 'end' && t < seg.start + MIN_SEGMENT) { toast('The playhead is before the start of the selected clip.'); return; }
  update((s) => { s.segments[i][edge] = t; });
}
function moveClip(dir) {
  const i = state.sel;
  const j = i + dir;
  if (j < 0 || j >= state.spec.segments.length) return;
  update((s) => { [s.segments[i], s.segments[j]] = [s.segments[j], s.segments[i]]; });
  state.sel = j;
  renderTimeline();
}
function restoreGap() {
  const t = video().currentTime;
  const segs = state.spec.segments;
  if (segs.some((s) => t >= s.start && t <= s.end)) { toast('Move the playhead into a dark (cut) part of the timeline to restore it.'); return; }
  // The cut-out gap around the playhead, in source time.
  const start = Math.max(0, ...segs.filter((s) => s.end <= t).map((s) => s.end));
  const end = Math.min(duration(), ...segs.filter((s) => s.start >= t).map((s) => s.start));
  if (end - start < MIN_SEGMENT) return;
  update((s) => {
    // Play the restored part right after the clip that ends where the gap starts
    // (or before the clip that starts where it ends), then join touching neighbours.
    let at = s.segments.findIndex((x) => Math.abs(x.end - start) < 1e-6);
    if (at >= 0) at += 1;
    else {
      at = s.segments.findIndex((x) => Math.abs(x.start - end) < 1e-6);
      if (at < 0) at = s.segments.length;
    }
    s.segments.splice(at, 0, { start, end });
    const merged = [];
    for (const seg of s.segments) {
      const last = merged[merged.length - 1];
      if (last && Math.abs(last.end - seg.start) < 1e-6) last.end = seg.end;
      else merged.push({ ...seg });
    }
    s.segments = merged;
  });
  toast(`Restored ${(end - start).toFixed(1)} s.`);
}

// ---------------- events ----------------
function bind() {
  $('#fileInput').addEventListener('change', (e) => { queueUploads([...e.target.files]); e.target.value = ''; });
  const dz = $('#dropzone');
  for (const ev of ['dragenter', 'dragover']) dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); });
  for (const ev of ['dragleave', 'drop']) dz.addEventListener(ev, () => dz.classList.remove('drag'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); queueUploads([...e.dataTransfer.files]); });
  for (const b of $$('#mediaTabs button')) b.addEventListener('click', () => selectMediaTab(b.dataset.kind));
  $('#libraryToggle').addEventListener('click', () => $('#library').classList.toggle('collapsed'));
  // On a phone-sized screen, keep the editor in view while a project is open.
  window.matchMedia('(max-width: 980px)').addEventListener('change', (e) => {
    if (e.matches && state.project) $('#library').classList.add('collapsed');
  });

  $('#projectName').addEventListener('input', scheduleSave);
  $('#projectName').addEventListener('change', async () => { await save(); refreshProjects(); });
  $('#undoBtn').addEventListener('click', undo);
  $('#redoBtn').addEventListener('click', redo);

  $('#viewEditBtn').addEventListener('click', () => setView('edit'));
  $('#viewSourceBtn').addEventListener('click', () => setView('source'));
  $('#viewRenderBtn').addEventListener('click', () => {
    const r = state.renders.find((x) => x.status === 'done');
    if (r) showRender(r);
  });
  $('#playBtn').addEventListener('click', togglePlay);
  $('#backBtn').addEventListener('click', () => (state.view === 'source' ? seekSource(video().currentTime - 1) : seekOutput(currentOutput() - 1)));
  $('#fwdBtn').addEventListener('click', () => (state.view === 'source' ? seekSource(video().currentTime + 1) : seekOutput(currentOutput() + 1)));
  $('#previewMute').addEventListener('change', renderStage);
  const v = video();
  v.addEventListener('play', () => { $('#playBtn').textContent = '❚❚'; $('#playBtn').setAttribute('aria-label', 'Pause'); });
  v.addEventListener('pause', () => { $('#playBtn').textContent = '▶'; $('#playBtn').setAttribute('aria-label', 'Play'); });
  v.addEventListener('loadedmetadata', renderStage);
  v.addEventListener('error', () => { if (v.src) toast('The browser could not play the preview video.', true); });
  v.addEventListener('click', togglePlay);
  new ResizeObserver(() => { layoutStage(); renderStage(); }).observe($('#stageWrap'));

  $('#splitBtn').addEventListener('click', splitClip);
  $('#deleteClipBtn').addEventListener('click', deleteClip);
  $('#setInBtn').addEventListener('click', () => setEdge('start'));
  $('#setOutBtn').addEventListener('click', () => setEdge('end'));
  $('#moveEarlierBtn').addEventListener('click', () => moveClip(-1));
  $('#moveLaterBtn').addEventListener('click', () => moveClip(1));
  $('#restoreGapBtn').addEventListener('click', restoreGap);

  for (const b of $$('#toolTabs button')) b.addEventListener('click', () => selectToolTab(b.dataset.tab));

  // Generic controls: [id, path setter, kind]
  const sliders = {
    focusX: (s, v) => { s.focusX = v; },
    focusY: (s, v) => { s.focusY = v; },
    speed: (s, v) => { s.speed = v; },
    fadeIn: (s, v) => { s.fadeIn = v; },
    fadeOut: (s, v) => { s.fadeOut = v; },
    brightness: (s, v) => { s.color.brightness = v; },
    contrast: (s, v) => { s.color.contrast = v; },
    saturation: (s, v) => { s.color.saturation = v; },
    logoScale: (s, v) => { if (s.logo) s.logo.scale = v; },
    logoOpacity: (s, v) => { if (s.logo) s.logo.opacity = v; },
    volume: (s, v) => { s.audio.volume = v; },
    musicVol: (s, v) => { if (s.music) s.music.volume = v; },
  };
  for (const [id, set] of Object.entries(sliders)) {
    const n = document.getElementById(id);
    n.addEventListener('input', () => live((s) => set(s, Number(n.value))));
    n.addEventListener('change', endLive);
  }
  const changes = {
    aspect: (s, n) => { s.aspect = n.value; },
    fit: (s, n) => { s.fit = n.value; },
    flipH: (s, n) => { s.flipH = n.checked; },
    flipV: (s, n) => { s.flipV = n.checked; },
    sharpen: (s, n) => { s.color.sharpen = n.checked; },
    letterboxChk: (s, n) => { s.color.letterbox = n.checked; },
    logoPos: (s, n) => { if (s.logo) s.logo.position = n.value; },
    mute: (s, n) => { s.audio.mute = n.checked; },
    normalize: (s, n) => { s.audio.normalize = n.checked; },
    denoise: (s, n) => { s.audio.denoise = n.checked; },
    duck: (s, n) => { if (s.music) s.music.duck = n.checked; },
    musicOffset: (s, n) => { if (s.music) s.music.offset = Number(n.value) || 0; },
    capSize: (s, n) => { s.captionStyle.size = n.value; },
    capPos: (s, n) => { s.captionStyle.position = n.value; },
    capColor: (s, n) => { s.captionStyle.color = n.value; },
    capBox: (s, n) => { s.captionStyle.box = n.checked; },
    resolution: (s, n) => { s.export.resolution = n.value; },
    quality: (s, n) => { s.export.quality = n.value; },
    fps: (s, n) => { s.export.fps = n.value; },
    filename: (s, n) => { s.export.filename = n.value; },
    logoSelect: (s, n) => { s.logo = n.value ? { mediaId: n.value, position: s.logo?.position || 'tr', scale: s.logo?.scale || 0.15, opacity: s.logo?.opacity ?? 0.9 } : null; },
    musicSelect: (s, n) => { s.music = n.value ? { mediaId: n.value, volume: s.music?.volume ?? 0.35, duck: s.music?.duck ?? true, offset: 0 } : null; },
  };
  for (const [id, set] of Object.entries(changes)) {
    const n = document.getElementById(id);
    n.addEventListener('change', () => update((s) => set(s, n)));
  }
  for (const b of $$('#speedPresets button')) b.addEventListener('click', () => update((s) => { s.speed = Number(b.dataset.speed); }));
  $('#rotLeft').addEventListener('click', () => update((s) => { s.rotate = (s.rotate + 270) % 360; }));
  $('#rotRight').addEventListener('click', () => update((s) => { s.rotate = (s.rotate + 90) % 360; }));
  for (const b of $$('#presetGrid .preset')) b.addEventListener('click', () => update((s) => { s.color.preset = b.dataset.preset; }));
  $('#resetLook').addEventListener('click', () => update((s) => { s.color = { preset: 'none', brightness: 0, contrast: 1, saturation: 1, sharpen: false, letterbox: false }; }));

  $('#addTitle').addEventListener('click', () => {
    const t = playheadOut();
    const total = outputDuration(state.spec);
    update((s) => { s.texts.push({ text: 'Your title', start: Math.min(t, Math.max(0, total - 0.5)), end: Math.min(total, t + 3), position: 'center', size: 'large', color: '#ffffff', box: true }); });
    const last = $('#titleList').lastElementChild;
    $('.t-text', last)?.select();
  });
  $('#addCaption').addEventListener('click', () => {
    const t = playheadOut();
    const total = outputDuration(state.spec);
    update((s) => { s.captions.push({ text: 'Caption', start: Math.min(t, Math.max(0, total - 0.5)), end: Math.min(total, t + 2.5) }); });
    const i = state.spec.captions.findIndex((c) => c.text === 'Caption' && Math.abs(c.start - Math.min(t, Math.max(0, total - 0.5))) < 0.01);
    const li = $('#captionList').children[i];
    $('.c-text', li)?.select();
  });
  $('#srtInput').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const caps = parseSrt(await f.text());
    if (!caps.length) { toast('No captions found in that file.', true); return; }
    update((s) => { s.captions = caps; });
    toast(`Imported ${state.spec.captions.length} captions.`);
  });
  $('#clearCaptions').addEventListener('click', () => { if (state.spec.captions.length && confirm('Remove all captions?')) update((s) => { s.captions = []; }); });

  for (const b of $$('[data-auto]')) b.addEventListener('click', () => runAuto(b.dataset.auto));
  $('#aiBtn').addEventListener('click', runAi);
  $('#aiPrompt').addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) runAi(); });
  for (const c of $$('#aiChips .chip')) c.addEventListener('click', () => { $('#aiPrompt').value = c.textContent; $('#aiPrompt').focus(); });

  $('#previewRenderBtn').addEventListener('click', () => startRender('preview'));
  $('#exportBtn').addEventListener('click', () => startRender('export'));

  document.addEventListener('keydown', (e) => {
    if (!state.spec) return;
    const tag = document.activeElement?.tagName;
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && document.activeElement.type !== 'range' && document.activeElement.type !== 'checkbox';
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
    if (typing || mod || e.altKey) return;
    switch (e.key) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 's': case 'S': splitClip(); break;
      case 'Delete': case 'Backspace': if (document.activeElement === $('#timeline') || document.activeElement === document.body) { e.preventDefault(); deleteClip(); } break;
      case '[': setEdge('start'); break;
      case ']': setEdge('end'); break;
      case 'ArrowLeft': e.preventDefault(); seekSource(video().currentTime - (e.shiftKey ? 1 : 0.1)); break;
      case 'ArrowRight': e.preventDefault(); seekSource(video().currentTime + (e.shiftKey ? 1 : 0.1)); break;
      default:
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (state.saveTimer || state.saving) { save(); e.preventDefault(); }
  });
}

// Polls while files are being prepared or renders are running.
async function poll() {
  try {
    if (state.media.some((m) => m.status === 'processing')) await refreshMedia();
    if (state.renders.some((r) => r.status === 'queued' || r.status === 'running')) await refreshRenders();
  } catch { /* offline; try again */ }
  setTimeout(poll, 1500);
}

async function init() {
  bind();
  initTimeline();
  selectToolTab('ai');
  await loadHealth();
  try {
    await Promise.all([refreshMedia(), refreshProjects()]);
  } catch (err) { fail(err); }
  const m = /project=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) await openProject(m[1]);
  requestAnimationFrame(playLoop);
  poll();
}

init();
