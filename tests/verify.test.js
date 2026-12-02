import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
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
const WAV = Buffer.from('elevenlabs-wav-bytes');
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
const CFG = { width: 720, height: 1080, voiceId: 'voice00000001' };

// voiceover.wav + the provenance file written by tools/tts-elevenlabs.mjs
function files({ wav = WAV, provenance = { voiceId: 'voice00000001', sha256: sha(WAV), durationSec: 17.2 } } = {}) {
  return p => {
    if (p.endsWith('voiceover.wav')) return wav;
    if (p.endsWith('voiceover.elevenlabs.json')) {
      if (!provenance) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return Buffer.from(JSON.stringify(provenance));
    }
    throw new Error(`unexpected read ${p}`);
  };
}

describe('verifyOutput', () => {
  it('passes for the requested size with audio and an ElevenLabs voiceover', async () => {
    const r = await verifyOutput('/out', CFG, { run: probe(720, 1080), exists: all, readFile: files() });
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.info).toMatchObject({ width: 720, height: 1080, durationSec: 18 });
    expect(r.info.files).toEqual(['brag.mp4', 'brag.jpg', 'share-copy.txt', 'brag-plan.md']);
  });
  it('fails when the agent rendered a preset size instead', async () => {
    const r = await verifyOutput('/out', CFG, { run: probe(1080, 1920), exists: all, readFile: files() });
    expect(r.errors).toContain('Video boyutu 1080×1920, beklenen 720×1080.');
  });
  it('fails without an audio stream or with a strange duration', async () => {
    expect((await verifyOutput('/out', CFG, { run: probe(720, 1080, { audio: false }), exists: all, readFile: files() })).ok).toBe(false);
    expect((await verifyOutput('/out', CFG, { run: probe(720, 1080, { duration: 4 }), exists: all, readFile: files() })).ok).toBe(false);
  });
  it('fails when the voiceover is missing', async () => {
    const exists = p => !p.endsWith('voiceover.wav');
    const r = await verifyOutput('/out', CFG, { run: probe(720, 1080), exists, readFile: files() });
    expect(r.errors.join(' ')).toMatch(/voiceover\.wav/);
  });
  it('fails when the wav was not produced by the ElevenLabs tool (e.g. Kokoro fallback)', async () => {
    const r = await verifyOutput('/out', CFG, { run: probe(720, 1080), exists: all, readFile: files({ provenance: null }) });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/ElevenLabs/);
  });
  it('fails when the wav was replaced after the ElevenLabs tool wrote it', async () => {
    const r = await verifyOutput('/out', CFG, { run: probe(720, 1080), exists: all, readFile: files({ wav: Buffer.from('kokoro-wav') }) });
    expect(r.ok).toBe(false);
    expect(r.errors.join(' ')).toMatch(/değiştirilmiş|ElevenLabs/);
  });
  it('fails when the voiceover used a different voice than the one selected', async () => {
    const provenance = { voiceId: 'otherVoice0001', sha256: sha(WAV), durationSec: 17 };
    const r = await verifyOutput('/out', CFG, { run: probe(720, 1080), exists: all, readFile: files({ provenance }) });
    expect(r.errors.join(' ')).toMatch(/otherVoice0001/);
  });
  it('fails fast when brag.mp4 is missing', async () => {
    const r = await verifyOutput('/out', CFG, { run: probe(720, 1080), exists: () => false, readFile: files() });
    expect(r).toEqual({ ok: false, errors: ['brag.mp4 oluşmadı.'], info: null });
  });
});
