import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { ElevenLabsError } from './elevenlabs.js';
import { validateJobRequest, isVoiceId } from './job-config.js';
import { inspectProject } from './project.js';
import { findLanguage } from '../shared/options.js';

const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;
const TOOL_TTL_MS = 60_000;
const VOICE_TTL_MS = 10 * 60_000;

export function createApp({ settings, eleven, jobs, checkTools, paths, mock = false, mockVoices = [] }) {
  const app = express();

  app.use((req, res, next) => {
    if (!LOCAL_HOST.test(req.headers.host ?? '')) {
      return res.status(403).json({ error: 'Brag Studio yalnızca localhost üzerinden kullanılabilir.' });
    }
    next();
  });
  app.use(express.json({ limit: '100kb' }));

  let toolCache = null;
  async function health(refresh = false) {
    if (refresh || !toolCache || Date.now() - toolCache.at > TOOL_TTL_MS) {
      toolCache = { at: Date.now(), checks: await checkTools() };
    }
    const hasKey = Boolean(await settings.getApiKey());
    const keyCheck = {
      id: 'elevenlabs',
      label: 'ElevenLabs API anahtarı',
      ok: hasKey || mock,
      detail: hasKey ? 'kayıtlı' : mock ? 'mock modunda gerekmez' : 'girilmedi',
      fix: 'Sayfadaki 1. adımda kendi ElevenLabs API anahtarını gir.',
    };
    const checks = [...toolCache.checks, keyCheck];
    return { checks, canRun: checks.every(c => c.ok) };
  }

  let voiceCache = null;
  const noKey = res => res.status(409).json({ error: 'Önce ElevenLabs API anahtarını gir.' });

  app.get('/api/health', async (req, res) => {
    res.json(await health(req.query.refresh === '1'));
  });

  app.get('/api/settings', async (req, res) => {
    res.json(await settings.publicView());
  });

  app.put('/api/settings/elevenlabs-key', async (req, res) => {
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    if (apiKey.length < 10 || apiKey.length > 200 || /\s/.test(apiKey)) {
      return res.status(400).json({ error: 'Geçerli bir ElevenLabs API anahtarı yapıştır.' });
    }
    await eleven.validateKey(apiKey);
    await settings.setApiKey(apiKey);
    voiceCache = null;
    res.json(await settings.publicView());
  });

  app.delete('/api/settings/elevenlabs-key', async (req, res) => {
    await settings.clearApiKey();
    voiceCache = null;
    res.json(await settings.publicView());
  });

  app.get('/api/voices', async (req, res) => {
    const key = await settings.getApiKey();
    if (!key) return mock ? res.json(mockVoices) : noKey(res);
    const stale = !voiceCache || voiceCache.key !== key || Date.now() - voiceCache.at > VOICE_TTL_MS;
    if (stale || req.query.refresh === '1') {
      voiceCache = { at: Date.now(), key, voices: await eleven.listVoices(key) };
    }
    res.json(voiceCache.voices);
  });

  app.post('/api/voices/:voiceId/sample', async (req, res) => {
    const { voiceId } = req.params;
    const language = findLanguage(req.body?.language);
    if (!isVoiceId(voiceId) || !language) return res.status(400).json({ error: 'Geçersiz ses ya da dil.' });
    const key = await settings.getApiKey();
    if (!key) return noKey(res);
    const file = path.join(paths.samples, `${voiceId}-${language.code}.mp3`);
    if (!fs.existsSync(file)) {
      const audio = await eleven.synthesize(key, { voiceId, text: language.sample });
      fs.mkdirSync(paths.samples, { recursive: true });
      fs.writeFileSync(file, audio);
    }
    res.type('audio/mpeg').sendFile(file);
  });

  app.post('/api/project/inspect', (req, res) => {
    res.json(inspectProject(req.body?.projectPath));
  });

  app.get('/api/jobs', (req, res) => {
    res.json(jobs.list());
  });

  app.post('/api/jobs', async (req, res) => {
    const h = await health(false);
    if (!h.canRun) {
      const missing = h.checks.filter(c => !c.ok).map(c => c.label).join(', ');
      return res.status(409).json({ error: `Ortam hazır değil: ${missing}` });
    }
    const v = validateJobRequest(req.body, { appRoot: paths.root });
    if (!v.ok) return res.status(400).json({ error: v.errors.join(' '), details: v.errors });
    res.status(201).json(jobs.create(v.job));
  });

  app.get('/api/jobs/:id', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: 'İş bulunamadı.' });
    res.json(job);
  });

  app.post('/api/jobs/:id/cancel', async (req, res) => {
    const job = await jobs.cancel(req.params.id);
    if (!job) return res.status(404).json({ error: 'İş bulunamadı.' });
    res.json(job);
  });

  app.get('/api/jobs/:id/events', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: 'İş bulunamadı.' });
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    send('state', { job, log: jobs.getLog(job.id) ?? [] });
    const off = jobs.subscribe(job.id, e => (e.type === 'state' ? send('state', { job: e.job }) : send('log', { line: e.line })));
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      off();
      clearInterval(ping);
    });
  });

  app.use('/shared', express.static(paths.shared));
  app.use('/outputs', express.static(paths.outputs));
  app.use(express.static(paths.public));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof ElevenLabsError) {
      const status = [401, 404, 429].includes(err.status) ? err.status : 502;
      return res.status(status).json({ error: err.message });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Geçersiz JSON.' });
    console.error(err);
    res.status(500).json({ error: `Sunucu hatası: ${err.message}` });
  });

  return app;
}
