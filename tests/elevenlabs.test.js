import { describe, it, expect } from 'vitest';
import { createElevenLabsClient, ElevenLabsError, mapVoice, DEFAULT_MODEL } from '../server/elevenlabs.js';

function fakeFetch(responses) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, init });
    const r = responses.shift();
    if (r instanceof Error) throw r;
    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      json: async () => r.json,
      arrayBuffer: async () => (r.bytes ?? new Uint8Array()).buffer,
    };
  };
  return { impl, calls };
}

const RAW = {
  voice_id: 'abc123def456',
  name: 'Deniz',
  category: 'premade',
  description: 'Sıcak anlatıcı',
  preview_url: 'https://example.test/p.mp3',
  labels: { gender: 'female', age: 'young', accent: 'turkish', use_case: 'narration' },
  verified_languages: [{ language: 'tr' }, { language: 'en' }, { language: 'tr' }],
};

describe('mapVoice', () => {
  it('normalizes fields and de-duplicates languages', () => {
    expect(mapVoice(RAW)).toEqual({
      voiceId: 'abc123def456', name: 'Deniz', category: 'premade', gender: 'female', age: 'young',
      accent: 'turkish', useCase: 'narration', description: 'Sıcak anlatıcı',
      previewUrl: 'https://example.test/p.mp3', languages: ['tr', 'en'],
    });
  });
  it('tolerates missing labels', () => {
    const v = mapVoice({ voice_id: 'x1x1x1x1', name: 'X' });
    expect(v.gender).toBeNull();
    expect(v.languages).toEqual([]);
  });
});

describe('ElevenLabs client', () => {
  it('lists voices across pages with the key header', async () => {
    const { impl, calls } = fakeFetch([
      { status: 200, json: { voices: [RAW], has_more: true, next_page_token: 't2' } },
      { status: 200, json: { voices: [{ ...RAW, voice_id: 'zzz999zzz999', name: 'Atlas' }], has_more: false } },
    ]);
    const voices = await createElevenLabsClient({ fetchImpl: impl }).listVoices('KEY');
    expect(voices.map(v => v.name)).toEqual(['Deniz', 'Atlas']);
    expect(calls[0].url).toContain('/v2/voices?page_size=100');
    expect(calls[1].url).toContain('next_page_token=t2');
    expect(calls[0].init.headers['xi-api-key']).toBe('KEY');
  });

  it('validates a key with a 1-item request', async () => {
    const { impl, calls } = fakeFetch([{ status: 200, json: { voices: [] } }]);
    await expect(createElevenLabsClient({ fetchImpl: impl }).validateKey('KEY')).resolves.toBe(true);
    expect(calls[0].url).toContain('page_size=1');
  });

  it('turns 401 and 429 into Turkish errors', async () => {
    const c401 = createElevenLabsClient({ fetchImpl: fakeFetch([{ status: 401, json: { detail: { message: 'invalid' } } }]).impl });
    await expect(c401.validateKey('bad')).rejects.toMatchObject({ status: 401, message: expect.stringMatching(/geçersiz/) });
    const c429 = createElevenLabsClient({ fetchImpl: fakeFetch([{ status: 429, json: {} }]).impl });
    await expect(c429.listVoices('k')).rejects.toMatchObject({ status: 429, message: expect.stringMatching(/kota/) });
  });

  it('tells an exhausted quota (401 quota_exceeded) apart from an invalid key', async () => {
    const quota = createElevenLabsClient({ fetchImpl: fakeFetch([{ status: 401, json: { detail: { status: 'quota_exceeded', message: 'This request exceeds your quota.' } } }]).impl });
    const err = await quota.validateKey('k').catch(e => e);
    expect(err.status).toBe(401);
    expect(err.message).toMatch(/kota/);
    expect(err.message).not.toMatch(/geçersiz/);
    const perms = createElevenLabsClient({ fetchImpl: fakeFetch([{ status: 401, json: { detail: { status: 'missing_permissions' } } }]).impl });
    expect((await perms.validateKey('k').catch(e => e)).message).toMatch(/izin/);
    const paid = createElevenLabsClient({ fetchImpl: fakeFetch([{ status: 402, json: {} }]).impl });
    expect((await paid.validateKey('k').catch(e => e)).message).toMatch(/plan/);
  });

  it('reports network failures with status 0', async () => {
    const c = createElevenLabsClient({ fetchImpl: fakeFetch([new Error('ECONNRESET')]).impl });
    const err = await c.validateKey('k').catch(e => e);
    expect(err).toBeInstanceOf(ElevenLabsError);
    expect(err.status).toBe(0);
    expect(err.message).toMatch(/ulaşılamadı/);
  });

  it('synthesizes mp3 bytes with the multilingual model', async () => {
    const { impl, calls } = fakeFetch([{ status: 200, bytes: new Uint8Array([1, 2, 3]) }]);
    const buf = await createElevenLabsClient({ fetchImpl: impl }).synthesize('KEY', { voiceId: 'abc123def456', text: 'Merhaba' });
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBe(3);
    expect(calls[0].url).toContain('/v1/text-to-speech/abc123def456?output_format=mp3_44100_128');
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(calls[0].init.body)).toEqual({ text: 'Merhaba', model_id: DEFAULT_MODEL });
  });
});
