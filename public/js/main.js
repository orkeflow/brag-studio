import { api, apiBlob } from './api.js';
import { filterVoices, renderVoices } from './voices.js';
import { blocksImplicitSubmit } from './keys.js';
import { SIZE_PRESETS, validateSize, aspectLabel } from '/shared/sizes.js';
import { LANGUAGES, TONES, DURATION_CHOICES } from '/shared/options.js';
import { STAGES, stageIndex } from '/shared/stages.js';

const $ = id => document.getElementById(id);
const STATUS_TR = { queued: 'Sırada', running: 'Çalışıyor', done: 'Tamamlandı', failed: 'Hata', canceled: 'İptal edildi' };
const ACTIVE = new Set(['queued', 'running']);
const FILE_LABELS = { 'brag.mp4': 'Video (mp4)', 'brag.jpg': 'Poster (jpg)', 'share-copy.txt': 'Paylaşım metni', 'brag-plan.md': 'Plan' };
const state = { health: null, voices: [], voiceId: null, voiceName: null, jobStatus: null, source: null };
const audio = new Audio();

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function showError(node, message) {
  node.textContent = message ?? '';
  node.hidden = !message;
}

function remember(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    // depolama kapalı olabilir
  }
  return null;
}

// ---- Ortam ----
async function loadHealth(refresh = false) {
  const box = $('health');
  box.className = 'panel';
  box.textContent = 'Ortam kontrol ediliyor…';
  try {
    state.health = await api(`/api/health${refresh ? '?refresh=1' : ''}`);
  } catch (e) {
    box.className = 'panel warn';
    box.textContent = e.message;
    return;
  }
  const failing = state.health.checks.filter(c => !c.ok);
  box.replaceChildren();
  if (!failing.length) {
    box.className = 'panel ok';
    box.textContent = 'Ortam hazır ✓';
  } else {
    box.className = 'panel warn';
    const list = el('ul');
    for (const c of failing) {
      list.append(el('li', {}, el('strong', { textContent: c.label }), ` — ${c.detail}. Çözüm: `, el('code', { textContent: c.fix })));
    }
    const again = el('button', { type: 'button', className: 'ghost', textContent: 'Tekrar kontrol et' });
    again.addEventListener('click', () => loadHealth(true));
    box.append(el('p', { textContent: 'Video oluşturmadan önce şunları tamamla:' }), list, again);
  }
  updateCreateButton();
}

// ---- API anahtarı ----
async function loadSettings() {
  const { elevenLabs } = await api('/api/settings');
  $('key-status').textContent = elevenLabs.configured ? `Kayıtlı anahtar: ${elevenLabs.masked}` : 'Henüz anahtar girilmedi.';
  $('clear-key').hidden = !elevenLabs.configured;
  await loadVoices();
}

async function saveKey() {
  showError($('key-error'));
  const apiKey = $('api-key').value.trim();
  if (!apiKey) return showError($('key-error'), 'Anahtarı yapıştır.');
  $('save-key').disabled = true;
  try {
    await api('/api/settings/elevenlabs-key', { method: 'PUT', body: { apiKey } });
    $('api-key').value = '';
    await loadSettings();
    await loadHealth();
  } catch (e) {
    showError($('key-error'), e.message);
  } finally {
    $('save-key').disabled = false;
  }
}

async function clearKey() {
  await api('/api/settings/elevenlabs-key', { method: 'DELETE' });
  state.voiceId = null;
  state.voiceName = null;
  await loadSettings();
  await loadHealth();
}

// ---- Sesler ----
async function loadVoices(refresh = false) {
  showError($('voice-error'));
  $('voices').textContent = 'Sesler yükleniyor…';
  try {
    state.voices = await api(`/api/voices${refresh ? '?refresh=1' : ''}`);
  } catch (e) {
    state.voices = [];
    $('voices').textContent = e.message;
    return;
  }
  if (!state.voices.some(v => v.voiceId === state.voiceId)) {
    state.voiceId = null;
    state.voiceName = null;
  }
  drawVoices();
}

function drawVoices() {
  const list = filterVoices(state.voices, { query: $('voice-search').value, gender: $('voice-gender').value });
  renderVoices($('voices'), list, {
    selectedId: state.voiceId,
    emptyText: state.voices.length ? 'Filtreye uyan ses yok.' : 'Ses bulunamadı.',
    onSelect: v => {
      state.voiceId = v.voiceId;
      state.voiceName = v.name;
      drawVoices();
      updateCreateButton();
    },
    onPreview: v => play(v.previewUrl),
    onSample: async v => {
      showError($('voice-error'));
      try {
        const blob = await apiBlob(`/api/voices/${encodeURIComponent(v.voiceId)}/sample`, { language: $('language').value });
        play(URL.createObjectURL(blob));
      } catch (e) {
        showError($('voice-error'), e.message);
      }
    },
  });
  updateCreateButton();
}

function play(url) {
  audio.pause();
  audio.src = url;
  audio.play().catch(() => {});
}

// ---- Proje ----
async function inspect() {
  const projectPath = $('project-path').value.trim();
  remember('projectPath', projectPath);
  const out = $('project-status');
  try {
    const r = await api('/api/project/inspect', { method: 'POST', body: { projectPath } });
    if (!r.ok) {
      out.className = 'error';
      out.textContent = r.error;
      return;
    }
    out.className = r.warning ? 'hint warn-text' : 'hint ok-text';
    out.textContent = `${r.name}: ${r.found.length ? r.found.join(', ') : 'tanıdık dosya yok'}${r.warning ? ` — ${r.warning}` : ''}`;
  } catch (e) {
    out.className = 'error';
    out.textContent = e.message;
  }
}

// ---- Boyut ----
function readSize() {
  return { width: Number($('width').value), height: Number($('height').value) };
}

function drawSizePresets() {
  $('size-presets').replaceChildren(
    ...SIZE_PRESETS.map(p => {
      const chip = el('button', { type: 'button', className: 'chip', textContent: `${p.label} · ${p.width}×${p.height}` });
      chip.dataset.size = `${p.width}x${p.height}`;
      chip.addEventListener('click', () => {
        $('width').value = p.width;
        $('height').value = p.height;
        onSizeChange();
      });
      return chip;
    }),
  );
}

function onSizeChange() {
  const { width, height } = readSize();
  const v = validateSize(width, height);
  showError($('size-error'), v.ok ? '' : v.errors.join(' '));
  if (v.ok) {
    $('aspect-preview').style.aspectRatio = `${width} / ${height}`;
    $('aspect-preview').firstElementChild.textContent = aspectLabel(width, height);
  }
  for (const chip of $('size-presets').children) chip.classList.toggle('active', chip.dataset.size === `${width}x${height}`);
  updateCreateButton();
}

// ---- Oluştur ----
function updateCreateButton() {
  const { width, height } = readSize();
  const hasProject = Boolean($('project-path').value.trim());
  const sizeOk = validateSize(width, height).ok;
  const ready = Boolean(state.health?.canRun) && Boolean(state.voiceId) && sizeOk && hasProject;
  $('create').disabled = !ready;
  $('create').textContent = ACTIVE.has(state.jobStatus) ? 'Sıraya ekle' : 'Videoyu oluştur';
  $('create-hint').textContent = ready
    ? ''
    : !state.health?.canRun ? 'Önce ortam eksiklerini tamamla.'
      : !hasProject ? 'Proje klasörünü gir.'
        : !state.voiceId ? 'Bir seslendirmen seç.'
          : 'Video boyutunu düzelt.';
}

async function submit(e) {
  e.preventDefault();
  showError($('form-error'));
  const { width, height } = readSize();
  const body = {
    projectPath: $('project-path').value.trim(),
    voiceId: state.voiceId,
    voiceName: state.voiceName,
    language: $('language').value,
    width,
    height,
    tone: $('tone').value,
    toneNote: $('tone-note').value,
    durationSec: $('duration').value ? Number($('duration').value) : null,
    music: $('music').checked,
    sfx: $('sfx').checked,
  };
  remember('projectPath', body.projectPath);
  try {
    const job = await api('/api/jobs', { method: 'POST', body });
    watchJob(job.id);
    loadHistory();
  } catch (err) {
    showError($('form-error'), err.message);
  }
}

// ---- İş takibi ----
function watchJob(id) {
  state.source?.close();
  $('job-empty').hidden = true;
  $('job-view').hidden = false;
  $('log').textContent = '';
  const source = new EventSource(`/api/jobs/${encodeURIComponent(id)}/events`);
  state.source = source;
  source.addEventListener('state', e => {
    const { job, log } = JSON.parse(e.data);
    if (log) $('log').textContent = log.length ? `${log.join('\n')}\n` : '';
    drawJob(job);
    if (!ACTIVE.has(job.status)) {
      source.close();
      loadHistory();
    }
  });
  source.addEventListener('log', e => {
    const logEl = $('log');
    const atBottom = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 8;
    logEl.textContent += `${JSON.parse(e.data).line}\n`;
    if (atBottom) logEl.scrollTop = logEl.scrollHeight;
  });
}

function drawJob(job) {
  state.jobStatus = job.status;
  const c = job.config;
  const queue = job.status === 'queued' && job.queuePosition ? ` (${job.queuePosition}. sırada)` : '';
  $('job-title').textContent = `${STATUS_TR[job.status]}${queue} · ${c.voiceName} · ${c.width}×${c.height} · ${c.languageLabel}`;

  const current = stageIndex(job.stage);
  $('stages').replaceChildren(
    ...STAGES.map((s, i) => {
      let cls = 'pending';
      if (job.status === 'done' || i < current) cls = 'done';
      else if (i === current && job.status === 'running') cls = 'active';
      else if (i === current && job.status === 'failed') cls = 'failed';
      return el('li', { className: cls, textContent: s.label });
    }),
  );

  $('cancel').hidden = !ACTIVE.has(job.status);
  $('cancel').onclick = () => api(`/api/jobs/${encodeURIComponent(job.id)}/cancel`, { method: 'POST' }).catch(err => showError($('job-error'), err.message));
  showError($('job-error'), job.status === 'failed' ? job.error : '');

  if (job.status === 'done') {
    const base = `/outputs/${encodeURIComponent(job.id)}/`;
    const files = job.result?.files ?? ['brag.mp4'];
    const video = $('player');
    video.style.aspectRatio = `${c.width} / ${c.height}`;
    video.poster = files.includes('brag.jpg') ? `${base}brag.jpg` : '';
    video.src = `${base}brag.mp4`;
    $('downloads').replaceChildren(...files.map(f => el('a', { href: base + f, download: f, className: 'button', textContent: FILE_LABELS[f] ?? f })));
    $('result').hidden = false;
  } else {
    $('result').hidden = true;
  }
  updateCreateButton();
}

async function loadHistory() {
  const jobs = await api('/api/jobs');
  const items = jobs.slice(0, 20).map(j => {
    const b = el('button', {
      type: 'button',
      className: 'history-item ghost',
      textContent: `${new Date(j.createdAt).toLocaleString('tr-TR')} · ${j.config.voiceName} · ${j.config.width}×${j.config.height} · ${STATUS_TR[j.status]}`,
    });
    b.addEventListener('click', () => watchJob(j.id));
    return el('li', {}, b);
  });
  $('history').replaceChildren(...(items.length ? items : [el('li', { className: 'hint', textContent: 'Henüz video yok.' })]));
  return jobs;
}

// ---- Başlat ----
function initForm() {
  $('language').replaceChildren(...LANGUAGES.map(l => el('option', { value: l.code, textContent: l.label })));
  $('tone').replaceChildren(...TONES.map(t => el('option', { value: t.id, textContent: t.label })));
  $('duration').replaceChildren(
    el('option', { value: '', textContent: 'Otomatik (15–25 sn)' }),
    ...DURATION_CHOICES.map(d => el('option', { value: String(d), textContent: `${d} sn` })),
  );
  $('project-path').value = remember('projectPath') ?? '';

  $('tone').addEventListener('change', () => {
    $('tone-note').hidden = $('tone').value !== 'custom';
  });
  $('save-key').addEventListener('click', saveKey);
  $('clear-key').addEventListener('click', clearKey);
  $('inspect').addEventListener('click', inspect);
  $('project-path').addEventListener('input', updateCreateButton);
  $('voice-search').addEventListener('input', drawVoices);
  $('voice-gender').addEventListener('change', drawVoices);
  $('refresh-voices').addEventListener('click', () => loadVoices(true));
  $('width').addEventListener('input', onSizeChange);
  $('height').addEventListener('input', onSizeChange);
  $('job-form').addEventListener('submit', submit);
  $('job-form').addEventListener('keydown', e => {
    if (!blocksImplicitSubmit(e)) return;
    e.preventDefault();
    if (e.target.id === 'api-key') saveKey();
    if (e.target.id === 'project-path') inspect();
  });
}

initForm();
drawSizePresets();
onSizeChange();
loadSettings().catch(e => showError($('key-error'), e.message));
loadHealth();
loadHistory()
  .then(jobs => {
    const active = jobs.find(j => ACTIVE.has(j.status));
    if (active) watchJob(active.id);
  })
  .catch(() => {});
