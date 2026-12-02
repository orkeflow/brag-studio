import { describe, it, expect } from 'vitest';
import { verifyOutput } from '../server/verify.js';

const probe = (width, height, { audio = true, duration = 18 } = {}) => async () => ({
  ok: true,
  stdout: JSON.stringify({
    streams: [{ codec_type: 'video', width, height }, ...(audio ? [{ codec_type: 'audio' }] : [])],
    format: { duration: String(duration) },
  }),
  stderr: '',
  output: '',
});
const all = () => true;

describe('verifyOutput', () => {
  it('passes for the requested size with audio', async () => {
    const r = await verifyOutput('/out', { width: 720, height: 1080 }, { run: probe(720, 1080), exists: all });
    expect(r.ok).toBe(true);
    expect(r.info).toMatchObject({ width: 720, height: 1080, durationSec: 18 });
    expect(r.info.files).toEqual(['brag.mp4', 'brag.jpg', 'share-copy.txt', 'brag-plan.md']);
  });
  it('fails when the agent rendered a preset size instead', async () => {
    const r = await verifyOutput('/out', { width: 720, height: 1080 }, { run: probe(1080, 1920), exists: all });
    expect(r.errors).toContain('Video boyutu 1080×1920, beklenen 720×1080.');
  });
  it('fails without an audio stream or with a strange duration', async () => {
    expect((await verifyOutput('/out', { width: 720, height: 1080 }, { run: probe(720, 1080, { audio: false }), exists: all })).ok).toBe(false);
    expect((await verifyOutput('/out', { width: 720, height: 1080 }, { run: probe(720, 1080, { duration: 4 }), exists: all })).ok).toBe(false);
  });
  it('fails when the ElevenLabs voiceover is missing (agent used another voice)', async () => {
    const exists = p => !p.endsWith('voiceover.wav');
    const r = await verifyOutput('/out', { width: 720, height: 1080 }, { run: probe(720, 1080), exists });
    expect(r.errors.join(' ')).toMatch(/voiceover\.wav/);
  });
  it('fails fast when brag.mp4 is missing', async () => {
    const r = await verifyOutput('/out', { width: 720, height: 1080 }, { run: probe(720, 1080), exists: () => false });
    expect(r).toEqual({ ok: false, errors: ['brag.mp4 oluşmadı.'], info: null });
  });
});
