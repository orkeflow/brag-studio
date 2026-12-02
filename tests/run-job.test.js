import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJobRunner } from '../server/run-job.js';

const KEY = 'sk_secret_abcdefgh1234';
const OK_VERIFY = { ok: true, errors: [], info: { width: 720, height: 1080, durationSec: 18, files: ['brag.mp4'] } };
const text = t => ({ type: 'assistant', message: { content: [{ type: 'text', text: t }] } });
const bash = c => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: c } }] } });

function setup({ events = [], exit = { code: 0 }, verifyResult = OK_VERIFY, apiKey = KEY } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-run-'));
  const paths = {
    overridesTemplate: path.resolve('agent/brag-overrides.md'),
    tools: '/app/tools',
    bragSkill: '/app/vendor/brag/skills/brag',
    bragDir: '/app/vendor/brag',
  };
  const seen = { agentOpts: null, logs: [], stages: [] };
  const agentImpl = opts => {
    seen.agentOpts = opts;
    for (const e of events) opts.onEvent({ type: 'line', line: JSON.stringify(e) });
    return { done: Promise.resolve(exit), cancel: async () => {} };
  };
  const startRun = createJobRunner({ paths, getApiKey: async () => apiKey, agentImpl, verify: async () => verifyResult, pollMs: 10 });
  const job = {
    id: 'j1',
    config: {
      projectPath: '/proj/Tanıtım video', voiceId: 'voice00000001', voiceName: 'Deniz', language: 'tr', languageLabel: 'Türkçe',
      width: 720, height: 1080, format: 'vertical', tone: 'auto', toneNote: '', durationSec: null, music: true, sfx: true,
    },
  };
  const ctx = { log: l => seen.logs.push(l), stage: s => seen.stages.push(s), dir };
  return { run: async () => (await startRun(job, ctx)).done, seen, dir };
}

describe('createJobRunner', () => {
  it('writes overrides and prompt and passes the key only through the environment', async () => {
    const { run, seen, dir } = setup();
    await run();
    const overrides = fs.readFileSync(path.join(dir, 'brag-overrides.md'), 'utf8');
    const prompt = fs.readFileSync(path.join(dir, 'prompt.txt'), 'utf8');
    expect(overrides).toContain('720x1080');
    expect(overrides).toContain('tts-elevenlabs.mjs');
    expect(prompt).toContain('/proj/Tanıtım video');
    expect(overrides + prompt).not.toContain(KEY);
    expect(seen.agentOpts.env.ELEVENLABS_API_KEY).toBe(KEY);
    expect(seen.agentOpts.cwd).toBe(dir);
    expect(seen.agentOpts.prompt).toBe(prompt);
    expect(seen.agentOpts.args.join(' ')).toContain('--add-dir /proj/Tanıtım video');
  });

  it('redacts the key from every log line', async () => {
    const { run, seen } = setup({ events: [text(`anahtar ${KEY} burada`)] });
    await run();
    expect(seen.logs).toContain('anahtar *** burada');
    expect(seen.logs.join('\n')).not.toContain(KEY);
  });

  it('advances stages from commands and reaches verify', async () => {
    const { run, seen } = setup({ events: [bash('node "/app/tools/tts-elevenlabs.mjs" --job x'), bash('npx hyperframes render --output ../brag.mp4')] });
    await run();
    expect(seen.stages).toEqual(expect.arrayContaining(['inspect', 'voice', 'render', 'verify']));
  });

  it('returns ok with the verification info and cost', async () => {
    const { run } = setup({ events: [{ type: 'result', subtype: 'success', is_error: false, result: 'tamam', total_cost_usd: 0.42 }] });
    expect(await run()).toEqual({ ok: true, result: { ...OK_VERIFY.info, costUsd: 0.42 } });
  });

  it('fails with the agent result text when claude fails', async () => {
    const { run } = setup({ events: [{ type: 'result', subtype: 'error_during_execution', is_error: true, result: 'Bir şey bozuldu' }], exit: { code: 1 } });
    expect(await run()).toEqual({ ok: false, error: 'Bir şey bozuldu' });
  });

  it('fails when verification fails even if claude exited 0', async () => {
    const { run } = setup({ verifyResult: { ok: false, errors: ['Video boyutu 1080×1920, beklenen 720×1080.'], info: null } });
    expect(await run()).toEqual({ ok: false, error: 'Video boyutu 1080×1920, beklenen 720×1080.' });
  });

  it('logs permission denials', async () => {
    const { run, seen } = setup({ events: [{ type: 'result', subtype: 'success', is_error: false, result: '', permission_denials: [{ tool_name: 'Bash', tool_input: { command: 'rm x' } }] }] });
    await run();
    expect(seen.logs.join('\n')).toContain('İzin verilmeyen araç çağrıları: Bash: rm x');
  });

  it('never starts the agent without a key', async () => {
    const { run, seen } = setup({ apiKey: null });
    expect(await run()).toEqual({ ok: false, error: 'ElevenLabs API anahtarı kayıtlı değil.' });
    expect(seen.agentOpts).toBeNull();
  });

  it('reports timeouts and spawn errors in Turkish', async () => {
    expect((await setup({ exit: { code: null, timedOut: true } }).run()).error).toMatch(/Zaman aşımı/);
    expect((await setup({ exit: { code: null, error: 'spawn claude ENOENT' } }).run()).error).toMatch(/Claude başlatılamadı/);
  });
});
