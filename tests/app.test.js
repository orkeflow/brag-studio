import { describe, it, expect } from 'vitest';
import request from 'supertest';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { createSettingsStore } from '../server/settings.js';
import { ElevenLabsError } from '../server/elevenlabs.js';

const KEY = 'sk_test_1234567890abcd';

function setup({ toolsOk = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-app-'));
  const projectDir = path.join(root, 'Tanıtım video');
  fs.mkdirSync(projectDir);
  fs.writeFileSync(path.join(projectDir, 'index.html'), '<h1>x</h1>');
  const paths = { samples: path.join(root, 'samples'), outputs: path.join(root, 'outputs'), public: path.join(root, 'public'), shared: path.resolve('shared') };
  fs.mkdirSync(paths.outputs);
  fs.mkdirSync(paths.public);
  const settings = createSettingsStore(path.join(root, 'settings.json'));
  const calls = { listVoices: 0, synthesize: 0, create: [] };
  const eleven = {
    validateKey: async key => {
      if (key === 'sk_bad_key_000000') throw new ElevenLabsError(401, 'ElevenLabs API anahtarı geçersiz ya da gerekli izinlere sahip değil.');
      return true;
    },
    listVoices: async () => { calls.listVoices++; return [{ voiceId: 'voice00000001', name: 'Deniz' }]; },
    synthesize: async () => { calls.synthesize++; return Buffer.from([1, 2, 3]); },
  };
  const jobs = {
    list: () => [],
    get: id => (id === 'j1' ? { id: 'j1', status: 'running', stage: 'plan', config: {} } : null),
    getLog: () => ['satır 1'],
    create: cfg => { calls.create.push(cfg); return { id: 'j1', status: 'queued', config: cfg }; },
    cancel: async id => (id === 'j1' ? { id: 'j1', status: 'canceled' } : null),
    subscribe: () => () => {},
  };
  const checkTools = async () => [{ id: 'node', label: 'Node.js 22+', ok: toolsOk, detail: 'v22', fix: '-' }];
  return { app: createApp({ settings, eleven, jobs, checkTools, paths }), calls, settings, projectDir, root };
}

const body = projectDir => ({ projectPath: projectDir, voiceId: 'voice00000001', voiceName: 'Deniz', language: 'tr', width: 720, height: 1080, tone: 'auto', durationSec: null, music: true, sfx: true });

describe('security', () => {
  it('rejects requests whose Host is not localhost', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/settings').set('Host', 'evil.example:4317');
    expect(res.status).toBe(403);
  });
});

describe('settings', () => {
  it('validates, stores and masks the key', async () => {
    const { app, settings } = setup();
    expect((await request(app).get('/api/settings')).body).toEqual({ elevenLabs: { configured: false, masked: null } });
    expect((await request(app).put('/api/settings/elevenlabs-key').send({ apiKey: 'kısa' })).status).toBe(400);
    const bad = await request(app).put('/api/settings/elevenlabs-key').send({ apiKey: 'sk_bad_key_000000' });
    expect(bad.status).toBe(401);
    expect(bad.body.error).toMatch(/geçersiz/);
    const ok = await request(app).put('/api/settings/elevenlabs-key').send({ apiKey: KEY });
    expect(ok.body).toEqual({ elevenLabs: { configured: true, masked: 'sk_…abcd' } });
    expect(JSON.stringify((await request(app).get('/api/settings')).body)).not.toContain(KEY);
    expect(await settings.getApiKey()).toBe(KEY);
    await request(app).delete('/api/settings/elevenlabs-key');
    expect(await settings.getApiKey()).toBeNull();
  });
});

describe('voices', () => {
  it('needs a key, then caches the list', async () => {
    const { app, calls, settings } = setup();
    expect((await request(app).get('/api/voices')).status).toBe(409);
    await settings.setApiKey(KEY);
    expect((await request(app).get('/api/voices')).body).toEqual([{ voiceId: 'voice00000001', name: 'Deniz' }]);
    await request(app).get('/api/voices');
    expect(calls.listVoices).toBe(1);
  });

  it('synthesizes a sample once and serves it from disk afterwards', async () => {
    const { app, calls, settings } = setup();
    await settings.setApiKey(KEY);
    const first = await request(app).post('/api/voices/voice00000001/sample').send({ language: 'tr' });
    expect(first.status).toBe(200);
    expect(first.headers['content-type']).toMatch(/audio\/mpeg/);
    await request(app).post('/api/voices/voice00000001/sample').send({ language: 'tr' });
    expect(calls.synthesize).toBe(1);
    expect((await request(app).post('/api/voices/..%2Fx/sample').send({ language: 'tr' })).status).toBe(400);
  });
});

describe('jobs', () => {
  it('refuses to start when the environment is not ready', async () => {
    const { app, projectDir } = setup({ toolsOk: false });
    const res = await request(app).post('/api/jobs').send(body(projectDir));
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Ortam hazır değil/);
  });

  it('returns every validation error', async () => {
    const { app, settings } = setup();
    await settings.setApiKey(KEY);
    const res = await request(app).post('/api/jobs').send({ projectPath: 'x', width: 721 });
    expect(res.status).toBe(400);
    expect(res.body.details.length).toBeGreaterThan(2);
  });

  it('creates a job with the derived format', async () => {
    const { app, calls, settings, projectDir } = setup();
    await settings.setApiKey(KEY);
    const res = await request(app).post('/api/jobs').send(body(projectDir));
    expect(res.status).toBe(201);
    expect(calls.create[0]).toMatchObject({ format: 'vertical', width: 720, height: 1080, languageLabel: 'Türkçe' });
  });

  it('404s unknown jobs and cancels known ones', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/jobs/yok')).status).toBe(404);
    expect((await request(app).post('/api/jobs/j1/cancel')).body.status).toBe('canceled');
  });

  it('sends the current state first over SSE', async () => {
    const { app } = setup();
    const server = app.listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    const { port } = server.address();
    const chunk = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path: '/api/jobs/j1/events' }, res => {
        res.once('data', d => { resolve(String(d)); res.destroy(); });
      }).on('error', reject);
    });
    server.closeAllConnections();
    server.close();
    expect(chunk).toContain('event: state');
    expect(chunk).toContain('satır 1');
  });
});

describe('project + static', () => {
  it('inspects a project folder', async () => {
    const { app, projectDir } = setup();
    const res = await request(app).post('/api/project/inspect').send({ projectPath: projectDir });
    expect(res.body).toMatchObject({ ok: true, name: 'Tanıtım video', found: ['index.html'] });
  });
  it('serves shared modules to the browser', async () => {
    const { app } = setup();
    const res = await request(app).get('/shared/sizes.js');
    expect(res.status).toBe(200);
    expect(res.text).toContain('SIZE_PRESETS');
  });
});
