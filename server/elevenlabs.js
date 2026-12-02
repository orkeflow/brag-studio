const API = 'https://api.elevenlabs.io';
export const DEFAULT_MODEL = 'eleven_multilingual_v2';

export class ElevenLabsError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ElevenLabsError';
    this.status = status;
  }
}

function messageFor(status, body) {
  const detailStatus = typeof body?.detail === 'object' ? body.detail?.status : null;
  if (detailStatus === 'quota_exceeded') return 'ElevenLabs karakter kotan doldu. Planını yükselt ya da kotanın yenilenmesini bekle.';
  if (detailStatus === 'missing_permissions') return 'ElevenLabs API anahtarının gerekli izinleri yok (Text to Speech ve Voices okuma izni gerekli).';
  if (status === 401) return 'ElevenLabs API anahtarı geçersiz ya da gerekli izinlere sahip değil.';
  if (status === 402) return 'Bu ses ya da işlem ücretli bir ElevenLabs planı gerektiriyor.';
  if (status === 429) return 'ElevenLabs kota ya da oran sınırına takıldı. Biraz sonra tekrar dene veya planını kontrol et.';
  if (status === 404) return 'Seçilen ses ElevenLabs hesabında bulunamadı.';
  const detail = typeof body?.detail === 'string' ? body.detail : body?.detail?.message;
  return `ElevenLabs hatası (${status})${detail ? `: ${detail}` : ''}`;
}

async function request(fetchImpl, apiKey, pathAndQuery, init = {}) {
  let res;
  try {
    res = await fetchImpl(`${API}${pathAndQuery}`, {
      ...init,
      headers: { 'xi-api-key': apiKey, ...(init.headers ?? {}) },
    });
  } catch (e) {
    throw new ElevenLabsError(0, `ElevenLabs'e ulaşılamadı: ${e.message}`);
  }
  if (!res.ok) {
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    throw new ElevenLabsError(res.status, messageFor(res.status, body));
  }
  return res;
}

export function mapVoice(v) {
  const labels = v.labels ?? {};
  return {
    voiceId: v.voice_id,
    name: v.name,
    category: v.category ?? null,
    gender: labels.gender ?? null,
    age: labels.age ?? null,
    accent: labels.accent ?? null,
    useCase: labels.use_case ?? null,
    description: v.description ?? labels.description ?? null,
    previewUrl: v.preview_url ?? null,
    languages: [...new Set((v.verified_languages ?? []).map(x => x.language).filter(Boolean))],
  };
}

export function createElevenLabsClient({ fetchImpl = fetch } = {}) {
  return {
    async validateKey(apiKey) {
      await request(fetchImpl, apiKey, '/v2/voices?page_size=1');
      return true;
    },

    async listVoices(apiKey, { maxPages = 5 } = {}) {
      const voices = [];
      let token = null;
      for (let page = 0; page < maxPages; page++) {
        const query = new URLSearchParams({ page_size: '100' });
        if (token) query.set('next_page_token', token);
        const body = await (await request(fetchImpl, apiKey, `/v2/voices?${query}`)).json();
        voices.push(...(body.voices ?? []).map(mapVoice));
        if (!body.has_more || !body.next_page_token) break;
        token = body.next_page_token;
      }
      return voices;
    },

    async synthesize(apiKey, { voiceId, text, modelId = DEFAULT_MODEL }) {
      const res = await request(
        fetchImpl,
        apiKey,
        `/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          body: JSON.stringify({ text, model_id: modelId }),
        },
      );
      return Buffer.from(await res.arrayBuffer());
    },
  };
}
