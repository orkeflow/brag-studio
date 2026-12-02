# Brag Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kullanıcının kendi ElevenLabs anahtarı ve seçtiği sesle, yerel bir proje klasöründen, seçilen tam boyutta (ör. 720×1080) brag tanıtım videosu üreten, localhost'ta çalışan bir web uygulaması.

**Architecture:** Express 5 sunucusu (yalnızca 127.0.0.1) tek sayfalık vanilla JS arayüzünü sunar. ElevenLabs ses listesini/TTS'i kendisi çağırır ve her video işi için `outputs/<id>/` klasöründe `claude -p` (Claude Code CLI, headless) başlatır. Ajan, değiştirilmemiş brag skill'ini (`vendor/brag`, sabit commit) bir override dosyasıyla birlikte izler; sesi `tools/tts-elevenlabs.mjs` ile üretir, Hyperframes ile render eder. Sunucu ilerlemeyi dosya + komut işaretlerinden çıkarır, SSE ile yayınlar ve bitince `ffprobe` ile çıktıyı doğrular.

**Tech Stack:** Node.js 22+ (ESM), Express 5, cross-spawn, tree-kill, vitest, supertest; tarayıcıda build'siz ES modules; harici: Claude Code CLI, Hyperframes CLI, FFmpeg/ffprobe, ElevenLabs REST API.

**Spec:** `docs/superpowers/specs/2026-12-02-brag-studio-design.md`

## Global Constraints

- Node.js `>=22`, `"type": "module"`; tüm kaynak dosyalar ESM.
- Çalışma zamanı bağımlılıkları yalnızca: `express@^5.1.0`, `cross-spawn@^7.0.6`, `tree-kill@^1.2.2`. Geliştirme: `vitest@^3.2.4`, `supertest@^7.1.4`. Frontend framework'ü ve build adımı yok.
- Sunucu yalnızca `127.0.0.1`'e bağlanır, varsayılan port `4317` (`PORT` ile değişir); `Host` başlığı `localhost` / `127.0.0.1` değilse 403.
- Arayüz metinleri ve hata mesajları Türkçe; kod tanımlayıcıları İngilizce.
- ElevenLabs anahtarı yalnızca `data/settings.json` içinde; `job.json`, `prompt.txt`, `brag-overrides.md`, loglar ve HTTP yanıtlarında asla açık metin yok (yanıtta maskeli `sk_…a1b2`, logda `***`). Ajana yalnızca `ELEVENLABS_API_KEY` ortam değişkeniyle geçer.
- brag sabit commit: `06379432a9243c951dfcc051153be18d2d261044` (`https://github.com/latent-spaces/brag.git`), `vendor/brag` altında; asla değiştirilmez. `vendor/`, `data/`, `outputs/` git'e girmez.
- Video boyutu: tam sayı, çift, 240–3840, `genişlik × yükseklik ≤ 3840 × 2160`.
- ElevenLabs: model `eleven_multilingual_v2`, `output_format=mp3_44100_128`, başlık `xi-api-key`.
- Aynı anda tek iş; iş zaman aşımı 30 dakika.
- Windows birinci hedef (yollarda boşluk ve Türkçe karakter: ör. `C:\Users\x\Desktop\d\Tanıtım video`); macOS/Linux'ta da çalışır. Alt süreçler `cross-spawn` ile, shell olmadan başlatılır.
- DOM'a dış veri yalnızca `textContent` / `createElement` ile yazılır (`innerHTML` yok).

## Review Focus

- **Boşluklu ve Türkçe karakterli yollar** (`…\Tanıtım video`): doğrulama, ajan `cwd`'si, prompt ve Bash komutundaki yollar bozulmadan çalışmalı → Task 4 (`inspectProject`), Task 5 (`overridesVars` tırnaklı `/` ayraçlı yollar), Task 7 (`runAgent` Türkçe `cwd`) testleri.
- **Ajanın override'lara uymaması** (Kokoro kullanması, yanlış boyutta render etmesi): iş "Tamamlandı" görünmemeli → Task 4 (`verifyOutput` boyut uyuşmazlığı ve eksik `voiceover.wav`) ve Task 9 (doğrulama hatası işi düşürür) testleri.
- **Geçersiz / kotası dolmuş anahtar** (iş ortasında 401/429): Türkçe, anlaşılır mesajla durmalı → Task 2 (401/429 mesajları), Task 3 (`runTts` hatayı iletir) testleri.
- **Sunucu yeniden başlatılması / sekmenin kapanması**: yarım iş sonsuza kadar "Çalışıyor" kalmamalı, yeniden açılan sekme durumu almalı → Task 8 (`loadExisting`) ve Task 10 (SSE ilk `state` olayı) testleri.
- **Anahtarın sızması** (ajan çıktısında, prompt'ta, iş dosyalarında): → Task 9 (log redaksiyonu, prompt/override'da anahtar yok) ve Task 10 (`GET /api/settings` tam anahtarı döndürmez) testleri.

---

## Dosya haritası

| Dosya | Sorumluluk |
|---|---|
| `package.json`, `.gitignore` | proje tanımı, script'ler, git dışı klasörler |
| `scripts/setup.mjs` | brag'i sabit commit'te `vendor/brag`'e indirir, `data/` ve `outputs/` açar |
| `shared/sizes.js` | boyut hazır ayarları, doğrulama, format eşleme, oran etiketi (tarayıcı + sunucu) |
| `shared/options.js` | diller (+ örnek cümle), tonlar, süre sınırları |
| `shared/stages.js` | aşama listesi, `stageIndex`, monoton `advance` |
| `server/paths.js` | tüm mutlak yollar |
| `server/settings.js` | `data/settings.json` okuma/yazma, maskeleme |
| `server/elevenlabs.js` | ElevenLabs istemcisi: anahtar doğrulama, ses listesi, TTS, hata mesajları |
| `tools/tts-elevenlabs.mjs` | ajanın çalıştırdığı TTS komutu (mp3 → wav, süre JSON) |
| `server/health.js` | `runCommand`, ortam kontrolleri |
| `server/project.js` | proje klasörü kontrolü |
| `server/verify.js` | render sonrası `ffprobe` doğrulaması |
| `server/job-config.js` | iş isteği doğrulama, brag çağrısı, override değişkenleri, ajan prompt'u |
| `agent/brag-overrides.md` | override şablonu |
| `server/stream.js` | `claude` stream-json ayrıştırma, aşama işaretleri |
| `server/agent-runner.js` | `claude` argümanları, spawn, zaman aşımı, iptal |
| `server/mock-agent.js` | token harcamayan sahte ajan + sahte sesler |
| `server/jobs.js` | iş kuyruğu, durum kalıcılığı, loglar, olay yayını, iptal |
| `server/run-job.js` | tek bir işi uçtan uca çalıştırır (override + prompt + ajan + doğrulama) |
| `server/app.js` | Express rotaları |
| `server/index.js` | bağımlılıkları kurar, sunucuyu başlatır |
| `public/index.html`, `public/styles.css`, `public/js/{api,voices,main}.js` | Türkçe tek sayfa arayüz |
| `tests/*.test.js` | vitest testleri |

---

### Task 1: İskelet, ortak modüller ve brag kurulumu

**Files:**
- Create: `package.json`, `scripts/setup.mjs`, `server/paths.js`, `shared/sizes.js`, `shared/options.js`, `shared/stages.js`
- Verify (repoda zaten var): `.gitignore`
- Test: `tests/shared.test.js`

**Interfaces:**
- Consumes: —
- Produces:
  - `SIZE_PRESETS: {id,label,width,height}[]`, `SIZE_LIMITS`, `validateSize(width, height) → {ok:boolean, errors:string[]}`, `formatFor(width, height) → 'landscape'|'vertical'|'square'`, `aspectLabel(width, height) → string`
  - `LANGUAGES: {code,label,sample}[]`, `TONES: {id,label}[]`, `DURATION: {min:15,max:25}`, `DURATION_CHOICES: number[]`, `findLanguage(code) → language|null`
  - `STAGES: {id,label}[]`, `stageIndex(id) → number`, `advance(current, next) → string`
  - `paths` nesnesi: `root, data, settingsFile, samples, outputs, bragDir, bragSkill, tools, overridesTemplate, public, shared`

- [ ] **Step 1: `package.json` oluştur ve bağımlılıkları kur**

```json
{
  "name": "brag-studio",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "description": "Yerel proje klasöründen, kendi ElevenLabs sesinle brag + Hyperframes tanıtım videosu üreten web arayüzü",
  "engines": { "node": ">=22" },
  "scripts": {
    "setup": "node scripts/setup.mjs",
    "start": "node server/index.js",
    "mock": "node server/index.js --mock",
    "test": "vitest run"
  },
  "dependencies": {
    "cross-spawn": "^7.0.6",
    "express": "^5.1.0",
    "tree-kill": "^1.2.2"
  },
  "devDependencies": {
    "supertest": "^7.1.4",
    "vitest": "^3.2.4"
  }
}
```

Run: `npm install`
Expected: `node_modules/` oluşur, hata yok. `.gitignore` içinde `node_modules/`, `vendor/`, `data/`, `outputs/` satırlarının olduğunu doğrula.

- [ ] **Step 2: Başarısız testi yaz — `tests/shared.test.js`**

```js
import { describe, it, expect } from 'vitest';
import { SIZE_PRESETS, validateSize, formatFor, aspectLabel } from '../shared/sizes.js';
import { LANGUAGES, TONES, DURATION_CHOICES, findLanguage } from '../shared/options.js';
import { STAGES, stageIndex, advance } from '../shared/stages.js';

describe('validateSize', () => {
  it('accepts 720x1080', () => {
    expect(validateSize(720, 1080)).toEqual({ ok: true, errors: [] });
  });
  it('accepts every preset', () => {
    for (const p of SIZE_PRESETS) expect(validateSize(p.width, p.height).ok).toBe(true);
  });
  it('rejects odd numbers', () => {
    expect(validateSize(721, 1080).errors.join(' ')).toMatch(/çift/);
  });
  it('rejects out-of-range values', () => {
    expect(validateSize(100, 1080).ok).toBe(false);
    expect(validateSize(720, 4000).ok).toBe(false);
  });
  it('rejects strings and decimals', () => {
    expect(validateSize('720', 1080).ok).toBe(false);
    expect(validateSize(720.5, 1080).ok).toBe(false);
  });
  it('rejects more pixels than 4K', () => {
    expect(validateSize(3840, 3840).errors.join(' ')).toMatch(/4K/);
  });
});

describe('formatFor / aspectLabel', () => {
  it('maps orientation to a brag format', () => {
    expect(formatFor(1920, 1080)).toBe('landscape');
    expect(formatFor(720, 1080)).toBe('vertical');
    expect(formatFor(1080, 1080)).toBe('square');
  });
  it('reduces the ratio', () => {
    expect(aspectLabel(720, 1080)).toBe('2:3');
    expect(aspectLabel(1920, 1080)).toBe('16:9');
  });
});

describe('options', () => {
  it('lists Turkish first, with a sample sentence', () => {
    expect(LANGUAGES[0].code).toBe('tr');
    expect(findLanguage('tr').sample.length).toBeGreaterThan(10);
    expect(findLanguage('xx')).toBeNull();
    expect(findLanguage(undefined)).toBeNull();
  });
  it('has auto first and a custom tone', () => {
    const ids = TONES.map(t => t.id);
    expect(ids[0]).toBe('auto');
    expect(ids).toEqual(expect.arrayContaining(['default', 'polished', 'yc-parody', 'chaotic', 'deadpan', 'cinematic', 'app-store', 'custom']));
  });
  it('keeps duration choices inside 15–25', () => {
    expect(DURATION_CHOICES.every(d => d >= 15 && d <= 25)).toBe(true);
  });
});

describe('stages', () => {
  it('advance never goes backwards', () => {
    expect(advance('plan', 'inspect')).toBe('plan');
    expect(advance('plan', 'render')).toBe('render');
    expect(advance('plan', null)).toBe('plan');
    expect(advance('plan', 'unknown')).toBe('plan');
  });
  it('ends with verify then done', () => {
    expect(STAGES.at(-1).id).toBe('done');
    expect(stageIndex('verify')).toBe(STAGES.length - 2);
  });
});
```

- [ ] **Step 3: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/shared.test.js`
Expected: FAIL — `Failed to load url ../shared/sizes.js`

- [ ] **Step 4: `shared/sizes.js` yaz**

```js
export const SIZE_PRESETS = [
  { id: 'landscape-16-9', label: 'Yatay 16:9', width: 1920, height: 1080 },
  { id: 'vertical-9-16', label: 'Dikey 9:16', width: 1080, height: 1920 },
  { id: 'square-1-1', label: 'Kare 1:1', width: 1080, height: 1080 },
  { id: 'portrait-4-5', label: 'Portre 4:5', width: 1080, height: 1350 },
  { id: 'portrait-2-3', label: 'Portre 2:3', width: 720, height: 1080 },
];

export const SIZE_LIMITS = { min: 240, max: 3840, maxPixels: 3840 * 2160 };

export function validateSize(width, height) {
  const errors = [];
  for (const [name, value] of [['Genişlik', width], ['Yükseklik', height]]) {
    if (!Number.isInteger(value)) {
      errors.push(`${name} tam sayı olmalı.`);
      continue;
    }
    if (value < SIZE_LIMITS.min || value > SIZE_LIMITS.max) {
      errors.push(`${name} ${SIZE_LIMITS.min}–${SIZE_LIMITS.max} piksel arasında olmalı.`);
    }
    if (value % 2 !== 0) errors.push(`${name} çift sayı olmalı (H.264 gereği).`);
  }
  if (errors.length === 0 && width * height > SIZE_LIMITS.maxPixels) {
    errors.push('Toplam piksel sayısı 4K (3840×2160) sınırını aşıyor.');
  }
  return { ok: errors.length === 0, errors };
}

export function formatFor(width, height) {
  if (width > height) return 'landscape';
  if (height > width) return 'vertical';
  return 'square';
}

function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b);
}

export function aspectLabel(width, height) {
  const g = gcd(width, height);
  return `${width / g}:${height / g}`;
}
```

- [ ] **Step 5: `shared/options.js` yaz**

```js
export const LANGUAGES = [
  { code: 'tr', label: 'Türkçe', sample: 'Merhaba! Tanıtım videonu bu ses anlatacak.' },
  { code: 'en', label: 'English', sample: 'Hi! This is the voice that will narrate your launch video.' },
  { code: 'de', label: 'Deutsch', sample: 'Hallo! Diese Stimme spricht dein Launch-Video.' },
  { code: 'fr', label: 'Français', sample: 'Bonjour ! Cette voix va raconter votre vidéo de lancement.' },
  { code: 'es', label: 'Español', sample: '¡Hola! Esta voz narrará tu video de lanzamiento.' },
  { code: 'it', label: 'Italiano', sample: 'Ciao! Questa voce racconterà il tuo video di lancio.' },
  { code: 'pt', label: 'Português', sample: 'Olá! Esta voz vai narrar o seu vídeo de lançamento.' },
  { code: 'ar', label: 'العربية', sample: 'مرحبًا! هذا هو الصوت الذي سيروي فيديو الإطلاق الخاص بك.' },
  { code: 'ru', label: 'Русский', sample: 'Привет! Этот голос озвучит ваше промо-видео.' },
  { code: 'ja', label: '日本語', sample: 'こんにちは！この声があなたのローンチ動画をナレーションします。' },
];

export const TONES = [
  { id: 'auto', label: 'Otomatik — brag seçsin' },
  { id: 'default', label: 'Varsayılan — eğlenceli, temiz' },
  { id: 'polished', label: 'Şık — ciddi, zarif' },
  { id: 'yc-parody', label: 'YC parodisi — ciddiyetle absürt' },
  { id: 'chaotic', label: 'Kaotik — hızlı, gürültülü' },
  { id: 'deadpan', label: 'Deadpan — sakin, kuru' },
  { id: 'cinematic', label: 'Sinematik — fragman havası' },
  { id: 'app-store', label: 'App Store — temiz özellik kartları' },
  { id: 'custom', label: 'Özel — kendi tarifim' },
];

export const DURATION = { min: 15, max: 25 };
export const DURATION_CHOICES = [15, 18, 20, 22, 25];

export function findLanguage(code) {
  return LANGUAGES.find(l => l.code === code) ?? null;
}
```

- [ ] **Step 6: `shared/stages.js` yaz**

```js
export const STAGES = [
  { id: 'inspect', label: 'Proje inceleniyor' },
  { id: 'plan', label: 'Plan ve storyboard' },
  { id: 'voice', label: 'Seslendirme (ElevenLabs)' },
  { id: 'compose', label: 'Kompozisyon' },
  { id: 'check', label: 'Kontrol' },
  { id: 'render', label: 'Render' },
  { id: 'verify', label: 'Doğrulama' },
  { id: 'done', label: 'Tamamlandı' },
];

export function stageIndex(id) {
  return STAGES.findIndex(s => s.id === id);
}

export function advance(current, next) {
  if (!next || stageIndex(next) === -1) return current;
  return stageIndex(next) > stageIndex(current) ? next : current;
}
```

- [ ] **Step 7: Testlerin geçtiğini gör**

Run: `npx vitest run tests/shared.test.js`
Expected: PASS (13 test)

- [ ] **Step 8: `server/paths.js` yaz**

```js
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const paths = {
  root: ROOT,
  data: path.join(ROOT, 'data'),
  settingsFile: path.join(ROOT, 'data', 'settings.json'),
  samples: path.join(ROOT, 'data', 'samples'),
  outputs: path.join(ROOT, 'outputs'),
  bragDir: path.join(ROOT, 'vendor', 'brag'),
  bragSkill: path.join(ROOT, 'vendor', 'brag', 'skills', 'brag'),
  tools: path.join(ROOT, 'tools'),
  overridesTemplate: path.join(ROOT, 'agent', 'brag-overrides.md'),
  public: path.join(ROOT, 'public'),
  shared: path.join(ROOT, 'shared'),
};
```

- [ ] **Step 9: `scripts/setup.mjs` yaz**

```js
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../server/paths.js';

export const BRAG_REPO = 'https://github.com/latent-spaces/brag.git';
export const BRAG_COMMIT = '06379432a9243c951dfcc051153be18d2d261044';

function git(args) {
  const r = spawnSync('git', args, { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`HATA: git ${args.join(' ')} başarısız oldu.`);
    process.exit(1);
  }
}

fs.mkdirSync(paths.data, { recursive: true });
fs.mkdirSync(paths.outputs, { recursive: true });

const gitDir = path.join(paths.bragDir, '.git');
const head = fs.existsSync(gitDir)
  ? spawnSync('git', ['-C', paths.bragDir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout.trim()
  : '';

if (head === BRAG_COMMIT) {
  console.log(`brag zaten sabit commit üzerinde (${BRAG_COMMIT.slice(0, 7)}).`);
} else {
  if (!fs.existsSync(gitDir)) git(['init', '--quiet', paths.bragDir]);
  console.log('brag indiriliyor (müzik ve SFX dosyaları yüzünden birkaç dakika sürebilir)…');
  git(['-C', paths.bragDir, 'fetch', '--depth', '1', BRAG_REPO, BRAG_COMMIT]);
  git(['-C', paths.bragDir, 'checkout', '--quiet', '--force', 'FETCH_HEAD']);
}

if (!fs.existsSync(path.join(paths.bragSkill, 'SKILL.md'))) {
  console.error('HATA: vendor/brag/skills/brag/SKILL.md bulunamadı.');
  process.exit(1);
}

console.log('Tamam. Sıradaki adımlar:');
console.log('  1) FFmpeg yoksa:          winget install Gyan.FFmpeg   (sonra terminali yeniden aç)');
console.log('  2) Hyperframes skill’leri: npx hyperframes skills');
console.log('  3) Claude Code girişi:     claude   (bir kez açıp giriş yap)');
console.log('  4) Uygulama:               npm start  →  http://localhost:4317');
```

Run: `npm run setup`
Expected: `Tamam. Sıradaki adımlar:` yazar; `vendor/brag/skills/brag/SKILL.md` mevcut. (Windows'ta brag reposundaki symlink'ler düz dosya olarak gelebilir; `skills/brag/` doğrudan kullanıldığı için sorun değil.) İkinci kez çalıştırınca `brag zaten sabit commit üzerinde` yazar.

- [ ] **Step 10: Commit**

```bash
git add package.json package-lock.json scripts/setup.mjs server/paths.js shared tests/shared.test.js
git commit -m "feat: scaffold project, shared size/option/stage modules, brag setup script"
```

---

### Task 2: Ayar deposu ve ElevenLabs istemcisi

**Files:**
- Create: `server/settings.js`, `server/elevenlabs.js`
- Test: `tests/settings.test.js`, `tests/elevenlabs.test.js`

**Interfaces:**
- Consumes: —
- Produces:
  - `maskKey(key) → string|null`
  - `createSettingsStore(file) → { getApiKey(): Promise<string|null>, setApiKey(key): Promise<void>, clearApiKey(): Promise<void>, publicView(): Promise<{elevenLabs:{configured:boolean, masked:string|null}}> }`
  - `class ElevenLabsError extends Error { status: number }` (ağ hatasında `status = 0`)
  - `DEFAULT_MODEL = 'eleven_multilingual_v2'`
  - `mapVoice(raw) → {voiceId,name,category,gender,age,accent,useCase,description,previewUrl,languages:string[]}`
  - `createElevenLabsClient({fetchImpl}) → { validateKey(apiKey): Promise<true>, listVoices(apiKey, {maxPages}): Promise<Voice[]>, synthesize(apiKey, {voiceId, text, modelId}): Promise<Buffer> }`

- [ ] **Step 1: Başarısız testi yaz — `tests/settings.test.js`**

```js
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSettingsStore, maskKey } from '../server/settings.js';

function tmpFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bs-settings-')), 'data', 'settings.json');
}

describe('settings store', () => {
  it('starts empty', async () => {
    const s = createSettingsStore(tmpFile());
    expect(await s.getApiKey()).toBeNull();
    expect(await s.publicView()).toEqual({ elevenLabs: { configured: false, masked: null } });
  });

  it('saves, masks and clears the key', async () => {
    const file = tmpFile();
    const s = createSettingsStore(file);
    await s.setApiKey('sk_live_1234567890abcd');
    expect(await s.getApiKey()).toBe('sk_live_1234567890abcd');
    const view = await s.publicView();
    expect(view.elevenLabs).toEqual({ configured: true, masked: 'sk_…abcd' });
    expect(JSON.stringify(view)).not.toContain('1234567890');
    await s.clearApiKey();
    expect(await s.getApiKey()).toBeNull();
  });

  it('treats a corrupt file as empty', async () => {
    const file = tmpFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{bozuk');
    expect(await createSettingsStore(file).getApiKey()).toBeNull();
  });

  it('masks short keys completely', () => {
    expect(maskKey('abc')).toBe('••••');
    expect(maskKey(null)).toBeNull();
  });
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/settings.test.js`
Expected: FAIL — `Failed to load url ../server/settings.js`

- [ ] **Step 3: `server/settings.js` yaz**

```js
import fs from 'node:fs/promises';
import path from 'node:path';

export function maskKey(key) {
  if (!key) return null;
  return key.length <= 8 ? '••••' : `${key.slice(0, 3)}…${key.slice(-4)}`;
}

export function createSettingsStore(file) {
  async function read() {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT' || e instanceof SyntaxError) return {};
      throw e;
    }
  }

  async function write(data) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(data, null, 2), { mode: 0o600 });
  }

  return {
    async getApiKey() {
      return (await read()).elevenLabsApiKey ?? null;
    },
    async setApiKey(key) {
      const data = await read();
      data.elevenLabsApiKey = key;
      await write(data);
    },
    async clearApiKey() {
      const data = await read();
      delete data.elevenLabsApiKey;
      await write(data);
    },
    async publicView() {
      const key = (await read()).elevenLabsApiKey ?? null;
      return { elevenLabs: { configured: Boolean(key), masked: maskKey(key) } };
    },
  };
}
```

- [ ] **Step 4: Testin geçtiğini gör**

Run: `npx vitest run tests/settings.test.js`
Expected: PASS (4 test)

- [ ] **Step 5: Başarısız testi yaz — `tests/elevenlabs.test.js`**

```js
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
```

- [ ] **Step 6: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/elevenlabs.test.js`
Expected: FAIL — `Failed to load url ../server/elevenlabs.js`

- [ ] **Step 7: `server/elevenlabs.js` yaz**

```js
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
  if (status === 401) return 'ElevenLabs API anahtarı geçersiz ya da gerekli izinlere sahip değil.';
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
```

- [ ] **Step 8: Testlerin geçtiğini gör**

Run: `npx vitest run tests/settings.test.js tests/elevenlabs.test.js`
Expected: PASS (11 test)

- [ ] **Step 9: Commit**

```bash
git add server/settings.js server/elevenlabs.js tests/settings.test.js tests/elevenlabs.test.js
git commit -m "feat: local settings store and ElevenLabs client with Turkish errors"
```

---

### Task 3: Ajanın çağırdığı TTS komutu

**Files:**
- Create: `tools/tts-elevenlabs.mjs`
- Test: `tests/tts-tool.test.js`

**Interfaces:**
- Consumes: `createElevenLabsClient`, `DEFAULT_MODEL` (Task 2)
- Produces:
  - CLI: `node tools/tts-elevenlabs.mjs --job <job.json> --text-file <voiceover.txt> --out <voiceover.wav>` → stdout'a tek satır JSON `{"durationSec":18.4,"out":"…","voiceId":"…"}`; hata olursa stderr'e `TTS HATASI: …` ve çıkış kodu 1. Anahtarı `ELEVENLABS_API_KEY` ortam değişkeninden okur.
  - `parseArgs(argv) → {job, 'text-file', out}`
  - `runTts({job, textFile, out, apiKey}, {synthesize, toWav, probeDuration}) → Promise<{durationSec, out, voiceId}>`

- [ ] **Step 1: Başarısız testi yaz — `tests/tts-tool.test.js`**

```js
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs, runTts } from '../tools/tts-elevenlabs.mjs';
import { ElevenLabsError } from '../server/elevenlabs.js';

function workspace(text = 'Merhaba dünya, bu bir tanıtım.') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-tts-'));
  fs.writeFileSync(path.join(dir, 'job.json'), JSON.stringify({ voiceId: 'voice00000001' }));
  fs.writeFileSync(path.join(dir, 'voiceover.txt'), text);
  return {
    dir,
    args: {
      job: path.join(dir, 'job.json'),
      textFile: path.join(dir, 'voiceover.txt'),
      out: path.join(dir, 'composition', 'assets', 'voiceover.wav'),
    },
  };
}

function fakeDeps() {
  const calls = [];
  return {
    calls,
    deps: {
      synthesize: async (key, opts) => { calls.push({ key, opts }); return Buffer.from([9, 9, 9]); },
      toWav: async (input, output) => { fs.writeFileSync(output, fs.readFileSync(input)); },
      probeDuration: async () => 3.21,
    },
  };
}

describe('parseArgs', () => {
  it('reads the three required flags', () => {
    expect(parseArgs(['--job', 'j.json', '--text-file', 't.txt', '--out', 'o.wav'])).toEqual({ job: 'j.json', 'text-file': 't.txt', out: 'o.wav' });
  });
  it('fails when a flag is missing', () => {
    expect(() => parseArgs(['--job', 'j.json', '--text-file', 't.txt'])).toThrow(/--out/);
  });
});

describe('runTts', () => {
  it('synthesizes with the job voice and returns the wav duration', async () => {
    const { args } = workspace();
    const { calls, deps } = fakeDeps();
    const result = await runTts({ ...args, apiKey: 'KEY' }, deps);
    expect(result).toEqual({ durationSec: 3.21, out: args.out, voiceId: 'voice00000001' });
    expect(calls[0]).toEqual({ key: 'KEY', opts: { voiceId: 'voice00000001', text: 'Merhaba dünya, bu bir tanıtım.', modelId: 'eleven_multilingual_v2' } });
    expect(fs.existsSync(args.out)).toBe(true);
  });

  it('refuses to run without a key', async () => {
    const { args } = workspace();
    await expect(runTts({ ...args, apiKey: undefined }, fakeDeps().deps)).rejects.toThrow(/ELEVENLABS_API_KEY/);
  });

  it('refuses empty narration', async () => {
    const { args } = workspace('   ');
    await expect(runTts({ ...args, apiKey: 'KEY' }, fakeDeps().deps)).rejects.toThrow(/boş/);
  });

  it('passes ElevenLabs errors through unchanged', async () => {
    const { args } = workspace();
    const { deps } = fakeDeps();
    deps.synthesize = async () => { throw new ElevenLabsError(429, 'ElevenLabs kota ya da oran sınırına takıldı.'); };
    await expect(runTts({ ...args, apiKey: 'KEY' }, deps)).rejects.toThrow(/kota/);
  });
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/tts-tool.test.js`
Expected: FAIL — `Failed to load url ../tools/tts-elevenlabs.mjs`

- [ ] **Step 3: `tools/tts-elevenlabs.mjs` yaz**

```js
#!/usr/bin/env node
// brag ajanı bu komutu Kokoro yerine çalıştırır. Anahtar ELEVENLABS_API_KEY ortam değişkeninden gelir.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createElevenLabsClient, DEFAULT_MODEL } from '../server/elevenlabs.js';

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    const value = argv[i + 1];
    if (!key?.startsWith('--') || value === undefined) throw new Error(`Geçersiz argüman: ${key}`);
    out[key.slice(2)] = value;
  }
  for (const required of ['job', 'text-file', 'out']) {
    if (!out[required]) throw new Error(`--${required} gerekli`);
  }
  return out;
}

export async function runTts({ job, textFile, out, apiKey }, { synthesize, toWav, probeDuration }) {
  if (!apiKey) throw new Error('ELEVENLABS_API_KEY ortam değişkeni tanımlı değil.');
  const config = JSON.parse(await fs.readFile(job, 'utf8'));
  const text = (await fs.readFile(textFile, 'utf8')).trim();
  if (!text) throw new Error('Anlatım metni boş.');
  if (text.length > 5000) throw new Error('Anlatım metni 5000 karakteri aşıyor.');
  const mp3 = await synthesize(apiKey, { voiceId: config.voiceId, text, modelId: config.modelId ?? DEFAULT_MODEL });
  await fs.mkdir(path.dirname(out), { recursive: true });
  const mp3Path = `${out.replace(/\.wav$/i, '')}.mp3`;
  await fs.writeFile(mp3Path, mp3);
  await toWav(mp3Path, out);
  const durationSec = await probeDuration(out);
  return { durationSec, out, voiceId: config.voiceId };
}

function ffmpegToWav(input, output) {
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, '-ar', '44100', '-ac', '2', output], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg dönüştürme hatası: ${r.stderr || r.error?.message}`);
}

function ffprobeDuration(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffprobe hatası: ${r.stderr || r.error?.message}`);
  return Math.round(parseFloat(r.stdout) * 100) / 100;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const client = createElevenLabsClient();
    const result = await runTts(
      { job: args.job, textFile: args['text-file'], out: args.out, apiKey: process.env.ELEVENLABS_API_KEY },
      {
        synthesize: client.synthesize,
        toWav: async (input, output) => ffmpegToWav(input, output),
        probeDuration: async file => ffprobeDuration(file),
      },
    );
    console.log(JSON.stringify(result));
  } catch (e) {
    console.error(`TTS HATASI: ${e.message}`);
    process.exit(1);
  }
}
```

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `npx vitest run tests/tts-tool.test.js`
Expected: PASS (6 test)

- [ ] **Step 5: CLI hata yolunu elle dene**

Run: `node tools/tts-elevenlabs.mjs --job x.json`
Expected: stderr `TTS HATASI: --text-file gerekli`, çıkış kodu 1.

- [ ] **Step 6: Commit**

```bash
git add tools/tts-elevenlabs.mjs tests/tts-tool.test.js
git commit -m "feat: ElevenLabs TTS command for the brag agent (mp3 -> wav + duration)"
```

---

### Task 4: Ortam kontrolleri, proje kontrolü, çıktı doğrulama

**Files:**
- Create: `server/health.js`, `server/project.js`, `server/verify.js`
- Test: `tests/health.test.js`, `tests/project.test.js`, `tests/verify.test.js`

**Interfaces:**
- Consumes: —
- Produces:
  - `runCommand(cmd, args, {timeoutMs=60000, cwd}) → Promise<{ok, stdout, stderr, output}>` (asla reject etmez)
  - `nodeCheck(nodeVersion) → Check`, `checkTools({run, exists, nodeVersion, home, bragSkill, claudeBin}) → Promise<Check[]>` (id'ler: `node, ffmpeg, hyperframes, claude, brag, hyperframes-skills`), `checkMockTools({run, nodeVersion}) → Promise<Check[]>` (id'ler: `node, ffmpeg`). `Check = {id, label, ok, detail, fix}`
  - `inspectProject(projectPath, {exists, stat}) → {ok:true, name, found:string[], warning:string|null} | {ok:false, error}`
  - `verifyOutput(outputDir, {width, height}, {run, exists}) → Promise<{ok, errors:string[], info:{width,height,durationSec,files:string[]}|null}>`

- [ ] **Step 1: Başarısız testleri yaz**

`tests/health.test.js`:

```js
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { runCommand, checkTools, checkMockTools } from '../server/health.js';

const okRun = async cmd => ({ ok: true, stdout: `${cmd} version 1.0\nmore`, stderr: '', output: '' });
const base = { run: okRun, exists: () => true, nodeVersion: '22.11.0', home: '/home/u', bragSkill: '/app/vendor/brag/skills/brag' };

describe('runCommand', () => {
  it('captures stdout of a real process', async () => {
    const r = await runCommand(process.execPath, ['-e', 'console.log("merhaba")']);
    expect(r).toMatchObject({ ok: true, stdout: 'merhaba' });
  });
  it('resolves ok:false for a missing binary', async () => {
    const r = await runCommand('bs-no-such-binary-xyz', ['--version']);
    expect(r.ok).toBe(false);
  });
});

describe('checkTools', () => {
  it('passes when everything is installed', async () => {
    const checks = await checkTools(base);
    expect(checks.map(c => c.id)).toEqual(['node', 'ffmpeg', 'hyperframes', 'claude', 'brag', 'hyperframes-skills']);
    expect(checks.every(c => c.ok)).toBe(true);
    expect(checks.find(c => c.id === 'ffmpeg').detail).toBe('ffmpeg version 1.0');
  });
  it('explains how to install a missing ffmpeg', async () => {
    const run = async cmd => ({ ok: cmd !== 'ffmpeg', stdout: '', stderr: '', output: '' });
    const ffmpeg = (await checkTools({ ...base, run })).find(c => c.id === 'ffmpeg');
    expect(ffmpeg.ok).toBe(false);
    expect(ffmpeg.fix).toMatch(/winget install Gyan\.FFmpeg/);
  });
  it('rejects Node 20', async () => {
    expect((await checkTools({ ...base, nodeVersion: '20.10.0' })).find(c => c.id === 'node').ok).toBe(false);
  });
  it('finds Hyperframes skills under ~/.agents too', async () => {
    const exists = p => !p.includes(`${path.sep}.claude${path.sep}`);
    expect((await checkTools({ ...base, exists })).find(c => c.id === 'hyperframes-skills').ok).toBe(true);
  });
  it('mock mode only needs node and ffmpeg', async () => {
    expect((await checkMockTools({ run: okRun, nodeVersion: '22.0.0' })).map(c => c.id)).toEqual(['node', 'ffmpeg']);
  });
});
```

`tests/project.test.js`:

```js
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inspectProject } from '../server/project.js';

function projectDir(files = []) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bs-proj-')), 'Tanıtım video');
  fs.mkdirSync(dir);
  for (const f of files) fs.writeFileSync(path.join(dir, f), 'x');
  return dir;
}

describe('inspectProject', () => {
  it('accepts a folder with spaces and Turkish letters', () => {
    const dir = projectDir(['index.html', 'README.md']);
    expect(inspectProject(dir)).toEqual({ ok: true, name: 'Tanıtım video', found: ['index.html', 'README.md'], warning: null });
  });
  it('warns when nothing familiar is inside', () => {
    const r = inspectProject(projectDir());
    expect(r.ok).toBe(true);
    expect(r.warning).toMatch(/malzeme/);
  });
  it('rejects relative and missing paths', () => {
    expect(inspectProject('projem').ok).toBe(false);
    expect(inspectProject(path.join(os.tmpdir(), 'bs-yok-boyle-bir-klasor')).error).toMatch(/bulunamadı/);
    expect(inspectProject(undefined).ok).toBe(false);
  });
});
```

`tests/verify.test.js`:

```js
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
```

- [ ] **Step 2: Testlerin başarısız olduğunu gör**

Run: `npx vitest run tests/health.test.js tests/project.test.js tests/verify.test.js`
Expected: FAIL — modüller bulunamadı.

- [ ] **Step 3: `server/health.js` yaz**

```js
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import spawn from 'cross-spawn';

export function runCommand(cmd, args, { timeoutMs = 60_000, cwd } = {}) {
  return new Promise(resolve => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer = null;
    const finish = ok => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok, stdout: stdout.trim(), stderr: stderr.trim(), output: `${stdout}${stderr}`.trim() });
    };
    let child;
    try {
      child = spawn(cmd, args, { cwd, windowsHide: true });
    } catch (e) {
      stderr = e.message;
      finish(false);
      return;
    }
    timer = setTimeout(() => {
      stderr += '\nzaman aşımı';
      child.kill();
      finish(false);
    }, timeoutMs);
    child.stdout?.on('data', d => (stdout += d));
    child.stderr?.on('data', d => (stderr += d));
    child.on('error', e => {
      stderr += e.message;
      finish(false);
    });
    child.on('close', code => finish(code === 0));
  });
}

const firstLine = s => String(s ?? '').split(/\r?\n/)[0];

export function nodeCheck(nodeVersion) {
  const major = Number(String(nodeVersion).split('.')[0]);
  return {
    id: 'node',
    label: 'Node.js 22+',
    ok: major >= 22,
    detail: `v${nodeVersion}`,
    fix: 'https://nodejs.org adresinden Node.js 22 veya üstünü kur.',
  };
}

async function ffmpegCheck(run) {
  const [ffmpeg, ffprobe] = await Promise.all([run('ffmpeg', ['-version']), run('ffprobe', ['-version'])]);
  const ok = ffmpeg.ok && ffprobe.ok;
  return {
    id: 'ffmpeg',
    label: 'FFmpeg + ffprobe',
    ok,
    detail: ok ? firstLine(ffmpeg.stdout) : 'PATH üzerinde bulunamadı',
    fix: 'winget install Gyan.FFmpeg  (sonra terminali yeniden aç)',
  };
}

export async function checkTools({
  run = runCommand,
  exists = fs.existsSync,
  nodeVersion = process.versions.node,
  home = os.homedir(),
  bragSkill,
  claudeBin = 'claude',
} = {}) {
  const [ffmpeg, hyperframes, claude] = await Promise.all([
    ffmpegCheck(run),
    run('npx', ['--yes', 'hyperframes', '--version'], { timeoutMs: 180_000 }),
    run(claudeBin, ['--version']),
  ]);
  const skillFiles = [
    path.join(home, '.claude', 'skills', 'hyperframes-core', 'SKILL.md'),
    path.join(home, '.agents', 'skills', 'hyperframes-core', 'SKILL.md'),
  ];
  const hasSkills = skillFiles.some(p => exists(p));
  return [
    nodeCheck(nodeVersion),
    ffmpeg,
    {
      id: 'hyperframes',
      label: 'Hyperframes CLI',
      ok: hyperframes.ok,
      detail: hyperframes.ok ? firstLine(hyperframes.stdout) : 'çalıştırılamadı',
      fix: 'npx hyperframes doctor',
    },
    {
      id: 'claude',
      label: 'Claude Code CLI',
      ok: claude.ok,
      detail: claude.ok ? firstLine(claude.stdout) : 'bulunamadı',
      fix: 'npm install -g @anthropic-ai/claude-code  ardından  claude  komutuyla giriş yap',
    },
    {
      id: 'brag',
      label: 'brag skill (vendor/brag)',
      ok: exists(path.join(bragSkill, 'SKILL.md')),
      detail: bragSkill,
      fix: 'npm run setup',
    },
    {
      id: 'hyperframes-skills',
      label: 'Hyperframes skill’leri',
      ok: hasSkills,
      detail: hasSkills ? 'kurulu' : 'bulunamadı',
      fix: 'npx hyperframes skills',
    },
  ];
}

export async function checkMockTools({ run = runCommand, nodeVersion = process.versions.node } = {}) {
  return [nodeCheck(nodeVersion), await ffmpegCheck(run)];
}
```

- [ ] **Step 4: `server/project.js` yaz**

```js
import fs from 'node:fs';
import path from 'node:path';

const HINT_FILES = ['index.html', 'package.json', 'README.md', 'src', 'app', 'pages', 'public'];

export function inspectProject(projectPath, { exists = fs.existsSync, stat = fs.statSync } = {}) {
  const p = typeof projectPath === 'string' ? projectPath.trim() : '';
  if (!p || !path.isAbsolute(p)) {
    return { ok: false, error: 'Proje klasörü için tam yol gir, ör. C:\\projeler\\uygulamam' };
  }
  if (!exists(p) || !stat(p).isDirectory()) return { ok: false, error: 'Proje klasörü bulunamadı.' };
  const found = HINT_FILES.filter(f => exists(path.join(p, f)));
  return {
    ok: true,
    name: path.basename(p),
    found,
    warning: found.length
      ? null
      : 'Bu klasörde index.html, package.json ya da README yok; brag anlatacak malzeme bulamayabilir.',
  };
}
```

- [ ] **Step 5: `server/verify.js` yaz**

```js
import fs from 'node:fs';
import path from 'node:path';
import { runCommand } from './health.js';

const DELIVERABLES = ['brag.mp4', 'brag.jpg', 'share-copy.txt', 'brag-plan.md'];

export async function verifyOutput(outputDir, { width, height }, { run = runCommand, exists = fs.existsSync } = {}) {
  const mp4 = path.join(outputDir, 'brag.mp4');
  if (!exists(mp4)) return { ok: false, errors: ['brag.mp4 oluşmadı.'], info: null };

  const errors = [];
  if (!exists(path.join(outputDir, 'composition', 'assets', 'voiceover.wav'))) {
    errors.push('ElevenLabs seslendirmesi (composition/assets/voiceover.wav) bulunamadı.');
  }

  const r = await run('ffprobe', [
    '-v', 'error',
    '-show_entries', 'stream=codec_type,width,height',
    '-show_entries', 'format=duration',
    '-of', 'json',
    mp4,
  ]);
  let probe = null;
  try {
    probe = r.ok ? JSON.parse(r.stdout) : null;
  } catch {
    probe = null;
  }
  if (!probe) return { ok: false, errors: [...errors, `ffprobe çalışmadı: ${r.output}`], info: null };

  const video = probe.streams?.find(s => s.codec_type === 'video');
  const hasAudio = Boolean(probe.streams?.some(s => s.codec_type === 'audio'));
  const durationSec = Number(probe.format?.duration ?? 0);

  if (!video) errors.push('Videoda görüntü akışı yok.');
  else if (video.width !== width || video.height !== height) {
    errors.push(`Video boyutu ${video.width}×${video.height}, beklenen ${width}×${height}.`);
  }
  if (!hasAudio) errors.push('Videoda ses akışı yok.');
  if (!(durationSec >= 10 && durationSec <= 60)) errors.push(`Video süresi beklenmedik: ${durationSec.toFixed(1)} sn.`);

  return {
    ok: errors.length === 0,
    errors,
    info: {
      width: video?.width ?? null,
      height: video?.height ?? null,
      durationSec,
      files: DELIVERABLES.filter(f => exists(path.join(outputDir, f))),
    },
  };
}
```

- [ ] **Step 6: Testlerin geçtiğini gör**

Run: `npx vitest run tests/health.test.js tests/project.test.js tests/verify.test.js`
Expected: PASS (15 test)

- [ ] **Step 7: Commit**

```bash
git add server/health.js server/project.js server/verify.js tests/health.test.js tests/project.test.js tests/verify.test.js
git commit -m "feat: environment checks, project inspection and ffprobe output verification"
```

---

### Task 5: İş isteği doğrulama, override şablonu ve ajan prompt'u

**Files:**
- Create: `server/job-config.js`, `agent/brag-overrides.md`
- Test: `tests/job-config.test.js`

**Interfaces:**
- Consumes: `validateSize`, `formatFor` (Task 1), `findLanguage`, `TONES`, `DURATION` (Task 1), `inspectProject` (Task 4)
- Produces:
  - `isVoiceId(value) → boolean` (`^[A-Za-z0-9]{8,64}$`)
  - `validateJobRequest(body, deps) → {ok:true, job:JobConfig} | {ok:false, errors:string[]}`
  - `JobConfig = {projectPath, voiceId, voiceName, language, languageLabel, width, height, format, tone, toneNote, durationSec, music, sfx}`
  - `toPosixPath(p) → string`, `buildInvocation(job) → string`
  - `overridesVars({job, outputDir, toolsDir}) → {OUTPUT_DIR, WIDTH, HEIGHT, FORMAT, LANGUAGE_LABEL, LANGUAGE_CODE, TTS_COMMAND, DURATION_RULE}`
  - `renderOverrides(template, vars) → string` (bilinmeyen değişkende throw)
  - `buildAgentPrompt({job, outputDir, bragSkill, overridesPath}) → string`

- [ ] **Step 1: Başarısız testi yaz — `tests/job-config.test.js`**

```js
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  validateJobRequest, buildInvocation, toPosixPath, overridesVars, renderOverrides, buildAgentPrompt, isVoiceId,
} from '../server/job-config.js';

function projectDir() {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bs-job-')), 'Tanıtım video');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), '<h1>Merhaba</h1>');
  return dir;
}

const validBody = dir => ({
  projectPath: dir, voiceId: 'voice00000001', voiceName: 'Deniz', language: 'tr',
  width: 720, height: 1080, tone: 'auto', toneNote: '', durationSec: null, music: true, sfx: true,
});

const JOB = {
  projectPath: 'C:\\Users\\x\\Desktop\\d\\Tanıtım video', voiceId: 'voice00000001', voiceName: 'Deniz',
  language: 'tr', languageLabel: 'Türkçe', width: 720, height: 1080, format: 'vertical',
  tone: 'auto', toneNote: '', durationSec: null, music: true, sfx: true,
};

describe('validateJobRequest', () => {
  it('accepts a Turkish path with spaces and derives the format', () => {
    const dir = projectDir();
    const r = validateJobRequest(validBody(dir));
    expect(r.ok).toBe(true);
    expect(r.job).toMatchObject({ projectPath: path.resolve(dir), format: 'vertical', languageLabel: 'Türkçe', music: true, sfx: true, durationSec: null });
  });

  it('collects every problem at once', () => {
    const r = validateJobRequest({ projectPath: 'goreli/yol', voiceId: 'x', language: 'xx', width: 721, height: 1080, tone: 'custom', toneNote: '', durationSec: 30 });
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThanOrEqual(6);
  });

  it('keeps the custom tone note and treats missing music/sfx as on', () => {
    const body = { ...validBody(projectDir()), tone: 'custom', toneNote: '  2016 sahte Series A lansmanı ' };
    delete body.music;
    delete body.sfx;
    const r = validateJobRequest(body);
    expect(r.job.toneNote).toBe('2016 sahte Series A lansmanı');
    expect(r.job.music).toBe(true);
    expect(r.job.sfx).toBe(true);
  });

  it('validates voice ids', () => {
    expect(isVoiceId('21m00Tcm4TlvDq8ikWAM')).toBe(true);
    expect(isVoiceId('../etc')).toBe(false);
  });
});

describe('buildInvocation', () => {
  it('maps job options to brag flags', () => {
    expect(buildInvocation({ ...JOB, tone: 'chaotic', durationSec: 20, music: false })).toBe('/brag --voice --format vertical --tone chaotic --duration 20 --no-music');
    expect(buildInvocation(JOB)).toBe('/brag --voice --format vertical');
    expect(buildInvocation({ ...JOB, tone: 'custom', toneNote: 'müze "sergisi"' })).toBe(`/brag --voice --format vertical --tone "müze 'sergisi'"`);
  });
});

describe('overrides and prompt', () => {
  const outputDir = 'C:\\app\\outputs\\20261202-101500-ab12';
  const vars = overridesVars({ job: JOB, outputDir, toolsDir: 'C:\\app\\tools' });

  it('quotes forward-slash paths in the TTS command', () => {
    expect(toPosixPath('C:\\Users\\x\\Tanıtım video')).toBe('C:/Users/x/Tanıtım video');
    expect(vars.TTS_COMMAND).toBe(
      'node "C:/app/tools/tts-elevenlabs.mjs" --job "C:/app/outputs/20261202-101500-ab12/job.json" '
      + '--text-file "C:/app/outputs/20261202-101500-ab12/voiceover.txt" '
      + '--out "C:/app/outputs/20261202-101500-ab12/composition/assets/voiceover.wav"',
    );
  });

  it('renders the real template with no placeholders left', () => {
    const template = fs.readFileSync(path.resolve('agent/brag-overrides.md'), 'utf8');
    const text = renderOverrides(template, vars);
    expect(text).not.toMatch(/\{\{/);
    expect(text).toContain('720x1080');
    expect(text).toContain('Türkçe (tr)');
    expect(text).toContain(vars.TTS_COMMAND);
  });

  it('throws on an unknown placeholder', () => {
    expect(() => renderOverrides('{{NOPE}}', vars)).toThrow(/NOPE/);
  });

  it('builds a prompt with every path, the size and the language', () => {
    const prompt = buildAgentPrompt({ job: JOB, outputDir, bragSkill: 'C:\\app\\vendor\\brag\\skills\\brag', overridesPath: `${outputDir}\\brag-overrides.md` });
    expect(prompt).toContain('C:/app/vendor/brag/skills/brag/SKILL.md');
    expect(prompt).toContain('C:/app/outputs/20261202-101500-ab12/brag-overrides.md');
    expect(prompt).toContain('C:/Users/x/Desktop/d/Tanıtım video');
    expect(prompt).toContain('720x1080');
    expect(prompt).toContain('Türkçe (tr)');
    expect(prompt).toContain('/brag --voice --format vertical');
  });
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/job-config.test.js`
Expected: FAIL — `Failed to load url ../server/job-config.js`

- [ ] **Step 3: `agent/brag-overrides.md` yaz** (İngilizce; ajan talimatı olduğu için)

```markdown
# brag-studio overrides — these rules win over SKILL.md and its references

## 1. Non-interactive run
- No human is watching. Never ask questions, never wait for approval, never start `npx hyperframes preview`.
- Do not run the `hyperframes` entry-point intent interview, `npx hyperframes auth`, or any HeyGen / media-use sign-in preflight. The voice provider is already decided (section 4).
- After `npx hyperframes check` passes, render directly from inside the composition directory: `npx hyperframes render --quality high --output ../brag.mp4`.

## 2. Output directory
- `<output-dir>` is `{{OUTPUT_DIR}}`. Write brag-plan.md, composition-brief.md, composition/, brag.mp4, brag.jpg and share-copy.txt there. Do not create brag-output/.
- Never create, edit or delete anything inside the project you are bragging about.
- `job.json` in the output directory belongs to the app: read it if useful, never edit it.

## 3. Exact canvas size: {{WIDTH}}x{{HEIGHT}}
- Use the brag format `{{FORMAT}}` for planning, but the canvas is NOT a preset size: set `data-width="{{WIDTH}}"` and `data-height="{{HEIGHT}}"` on the root composition and design every scene for this exact aspect ratio.
- Write `Format: {{FORMAT}} — {{WIDTH}}x{{HEIGHT}}` in brag-plan.md and composition-brief.md.
- After rendering, run `ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 brag.mp4` in the output directory. It must print `{{WIDTH}},{{HEIGHT}}`. If it does not, fix the composition and render again.

## 4. Voice: ElevenLabs only (replaces Kokoro)
- Voiceover is ON for this run. Follow brag's narration guidance, but write the narration in {{LANGUAGE_LABEL}} ({{LANGUAGE_CODE}}).
- Put the script under `## Voiceover script` in brag-plan.md AND save the plain narration text (no headings, no stage directions, no timestamps) to `{{OUTPUT_DIR}}/voiceover.txt`.
- Generate the audio ONLY with this exact command (never `npx hyperframes tts`, never Kokoro, never another provider):

  {{TTS_COMMAND}}

- It prints one JSON line such as `{"durationSec":18.4,...}`. Use durationSec to flex scene durations exactly as brag's voiceover rules describe, and duck the music to 0.12–0.15 under the voice.
- {{DURATION_RULE}}
- Pace guide: roughly 2–2.5 words per second; a 20 s video holds about 40–48 words.
- If the command fails, stop the run and print its error. Do not fall back to any other voice.

## 5. Language of on-screen text
- Copy quoted verbatim from the project stays exactly as written.
- Every new line you write for the video (hook, captions, outro) is in {{LANGUAGE_LABEL}}.
- share-copy.txt is written in {{LANGUAGE_LABEL}}.

## 6. Secrets
- ELEVENLABS_API_KEY is in the environment only for the TTS command. Never print it, never echo or list environment variables, never write it to any file.
```

- [ ] **Step 4: `server/job-config.js` yaz**

```js
import path from 'node:path';
import { validateSize, formatFor } from '../shared/sizes.js';
import { findLanguage, TONES, DURATION } from '../shared/options.js';
import { inspectProject } from './project.js';

const VOICE_ID = /^[A-Za-z0-9]{8,64}$/;

export function isVoiceId(value) {
  return typeof value === 'string' && VOICE_ID.test(value);
}

export function validateJobRequest(body, deps = {}) {
  const b = body ?? {};
  const errors = [];

  const project = inspectProject(b.projectPath, deps);
  if (!project.ok) errors.push(project.error);
  if (!isVoiceId(b.voiceId)) errors.push('Bir seslendirmen seç.');
  const language = findLanguage(b.language);
  if (!language) errors.push('Geçerli bir dil seç.');
  errors.push(...validateSize(b.width, b.height).errors);
  if (!TONES.some(t => t.id === b.tone)) errors.push('Geçerli bir ton seç.');
  const toneNote = typeof b.toneNote === 'string' ? b.toneNote.trim() : '';
  if (b.tone === 'custom' && (toneNote.length < 1 || toneNote.length > 200)) {
    errors.push('Özel ton için 1–200 karakterlik bir tarif yaz.');
  }
  const durationSec = b.durationSec ?? null;
  if (durationSec !== null && !(Number.isInteger(durationSec) && durationSec >= DURATION.min && durationSec <= DURATION.max)) {
    errors.push(`Süre ${DURATION.min}–${DURATION.max} saniye arasında olmalı ya da otomatik bırakılmalı.`);
  }
  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    job: {
      projectPath: path.resolve(b.projectPath.trim()),
      voiceId: b.voiceId,
      voiceName: typeof b.voiceName === 'string' && b.voiceName.trim() ? b.voiceName.trim().slice(0, 100) : b.voiceId,
      language: language.code,
      languageLabel: language.label,
      width: b.width,
      height: b.height,
      format: formatFor(b.width, b.height),
      tone: b.tone,
      toneNote: b.tone === 'custom' ? toneNote : '',
      durationSec,
      music: b.music !== false,
      sfx: b.sfx !== false,
    },
  };
}

export function toPosixPath(p) {
  return String(p).replaceAll('\\', '/');
}

export function buildInvocation(job) {
  const parts = ['/brag', '--voice', `--format ${job.format}`];
  if (job.tone === 'custom') parts.push(`--tone "${job.toneNote.replaceAll('"', "'")}"`);
  else if (job.tone !== 'auto') parts.push(`--tone ${job.tone}`);
  if (job.durationSec) parts.push(`--duration ${job.durationSec}`);
  if (!job.music) parts.push('--no-music');
  if (!job.sfx) parts.push('--no-sfx');
  return parts.join(' ');
}

export function overridesVars({ job, outputDir, toolsDir }) {
  const out = toPosixPath(outputDir);
  return {
    OUTPUT_DIR: out,
    WIDTH: job.width,
    HEIGHT: job.height,
    FORMAT: job.format,
    LANGUAGE_LABEL: job.languageLabel,
    LANGUAGE_CODE: job.language,
    TTS_COMMAND:
      `node "${toPosixPath(toolsDir)}/tts-elevenlabs.mjs" --job "${out}/job.json" `
      + `--text-file "${out}/voiceover.txt" --out "${out}/composition/assets/voiceover.wav"`,
    DURATION_RULE: job.durationSec
      ? `Target total duration: ${job.durationSec} s. Keep the narration short enough to fit inside it.`
      : 'Duration is auto: stay within 15–25 s and let the voiceover length set the pace.',
  };
}

export function renderOverrides(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in vars)) throw new Error(`Şablon değişkeni eksik: ${key}`);
    return String(vars[key]);
  });
}

export function buildAgentPrompt({ job, outputDir, bragSkill, overridesPath }) {
  const skill = toPosixPath(bragSkill);
  return [
    'You are running the /brag workflow NON-INTERACTIVELY for a local web app. No human is watching: never ask questions and never wait for approval.',
    '',
    `1. Read and follow the brag skill: ${skill}/SKILL.md (and the reference files it links). <skill-dir> is ${skill}.`,
    `2. Then read ${toPosixPath(overridesPath)}. Every rule in that file takes precedence over SKILL.md and its references.`,
    '',
    `Project to brag about (read-only, never modify it): ${toPosixPath(job.projectPath)}`,
    `Output directory (use exactly this, do not create brag-output/): ${toPosixPath(outputDir)}`,
    `Equivalent invocation: ${buildInvocation(job)}`,
    `Exact video size: ${job.width}x${job.height} px.`,
    `Narration language: ${job.languageLabel} (${job.language}).`,
    '',
    'Finish only when brag.mp4, brag.jpg and share-copy.txt exist in the output directory, or stop with a clear error message.',
  ].join('\n');
}
```

- [ ] **Step 5: Testlerin geçtiğini gör**

Run: `npx vitest run tests/job-config.test.js`
Expected: PASS (9 test)

- [ ] **Step 6: Commit**

```bash
git add server/job-config.js agent/brag-overrides.md tests/job-config.test.js
git commit -m "feat: job validation, brag overrides template and agent prompt builder"
```

---

### Task 6: Claude stream-json ayrıştırma ve aşama işaretleri

**Files:**
- Create: `server/stream.js`
- Test: `tests/stream.test.js`

**Interfaces:**
- Consumes: —
- Produces:
  - `parseStreamLine(line) → Array<{kind:'log', text} | {kind:'command', command} | {kind:'result', ok, text, costUsd, denials:string[]}>`
  - `stageFromCommand(command) → 'voice'|'check'|'render'|null`
  - `stageFromFiles(has: (relPath) => boolean) → 'inspect'|'plan'|'voice'|'compose'|'render'`

- [ ] **Step 1: Başarısız testi yaz — `tests/stream.test.js`**

```js
import { describe, it, expect } from 'vitest';
import { parseStreamLine, stageFromCommand, stageFromFiles } from '../server/stream.js';

const line = obj => JSON.stringify(obj);

describe('parseStreamLine', () => {
  it('logs assistant text', () => {
    expect(parseStreamLine(line({ type: 'assistant', message: { content: [{ type: 'text', text: ' Plan yazılıyor ' }] } })))
      .toEqual([{ kind: 'log', text: 'Plan yazılıyor' }]);
  });
  it('logs and reports Bash commands', () => {
    const events = parseStreamLine(line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npx hyperframes check' } }] } }));
    expect(events).toEqual([{ kind: 'log', text: '$ npx hyperframes check' }, { kind: 'command', command: 'npx hyperframes check' }]);
  });
  it('logs other tools with their target', () => {
    expect(parseStreamLine(line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'brag-plan.md' } }] } })))
      .toEqual([{ kind: 'log', text: '[Write] brag-plan.md' }]);
  });
  it('reads the final result, cost and permission denials', () => {
    const [r] = parseStreamLine(line({
      type: 'result', subtype: 'success', is_error: false, result: 'Bitti', total_cost_usd: 0.42,
      permission_denials: [{ tool_name: 'Bash', tool_input: { command: 'rm -rf x' } }],
    }));
    expect(r).toEqual({ kind: 'result', ok: true, text: 'Bitti', costUsd: 0.42, denials: ['Bash: rm -rf x'] });
  });
  it('marks error results as not ok', () => {
    expect(parseStreamLine(line({ type: 'result', subtype: 'error_max_turns', is_error: true }))[0].ok).toBe(false);
  });
  it('passes plain text through and ignores blank lines and system messages', () => {
    expect(parseStreamLine('düz metin')).toEqual([{ kind: 'log', text: 'düz metin' }]);
    expect(parseStreamLine('   ')).toEqual([]);
    expect(parseStreamLine(line({ type: 'system', subtype: 'init' }))).toEqual([]);
  });
});

describe('stage markers', () => {
  it('maps commands', () => {
    expect(stageFromCommand('node "C:/app/tools/tts-elevenlabs.mjs" --job x')).toBe('voice');
    expect(stageFromCommand('cd composition && npx hyperframes check')).toBe('check');
    expect(stageFromCommand('npx hyperframes render --quality high --output ../brag.mp4')).toBe('render');
    expect(stageFromCommand('ls')).toBeNull();
  });
  it('maps files to the furthest stage reached', () => {
    const has = files => p => files.includes(p);
    expect(stageFromFiles(has([]))).toBe('inspect');
    expect(stageFromFiles(has(['brag-plan.md']))).toBe('plan');
    expect(stageFromFiles(has(['brag-plan.md', 'composition/assets/voiceover.wav']))).toBe('voice');
    expect(stageFromFiles(has(['brag-plan.md', 'composition/index.html']))).toBe('compose');
    expect(stageFromFiles(has(['brag.mp4']))).toBe('render');
  });
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/stream.test.js`
Expected: FAIL — `Failed to load url ../server/stream.js`

- [ ] **Step 3: `server/stream.js` yaz**

```js
export function parseStreamLine(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    const text = String(line).trim();
    return text ? [{ kind: 'log', text }] : [];
  }
  const events = [];
  if (msg.type === 'assistant') {
    for (const part of msg.message?.content ?? []) {
      if (part.type === 'text' && part.text?.trim()) events.push({ kind: 'log', text: part.text.trim() });
      if (part.type === 'tool_use') {
        const command = part.name === 'Bash' ? part.input?.command : null;
        if (command) {
          events.push({ kind: 'log', text: `$ ${command}` });
          events.push({ kind: 'command', command });
        } else {
          const target = part.input?.file_path ?? part.input?.pattern ?? part.input?.skill ?? '';
          events.push({ kind: 'log', text: `[${part.name}] ${target}`.trim() });
        }
      }
    }
  } else if (msg.type === 'result') {
    events.push({
      kind: 'result',
      ok: msg.subtype === 'success' && !msg.is_error,
      text: msg.result ?? '',
      costUsd: msg.total_cost_usd ?? null,
      denials: (msg.permission_denials ?? []).map(d => `${d.tool_name}${d.tool_input?.command ? `: ${d.tool_input.command}` : ''}`),
    });
  }
  return events;
}

export function stageFromCommand(command) {
  if (/hyperframes\s+render/.test(command)) return 'render';
  if (/hyperframes\s+check/.test(command)) return 'check';
  if (/tts-elevenlabs\.mjs/.test(command)) return 'voice';
  return null;
}

export function stageFromFiles(has) {
  if (has('brag.mp4')) return 'render';
  if (has('composition/index.html')) return 'compose';
  if (has('composition/assets/voiceover.wav')) return 'voice';
  if (has('brag-plan.md')) return 'plan';
  return 'inspect';
}
```

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `npx vitest run tests/stream.test.js`
Expected: PASS (8 test)

- [ ] **Step 5: Commit**

```bash
git add server/stream.js tests/stream.test.js
git commit -m "feat: parse claude stream-json output into log, command and result events"
```

---

### Task 7: Ajan çalıştırıcı ve sahte ajan

**Files:**
- Create: `server/agent-runner.js`, `server/mock-agent.js`
- Test: `tests/agent-runner.test.js`

**Interfaces:**
- Consumes: `runCommand` (Task 4), `verifyOutput` (Task 4, yalnız testte)
- Produces:
  - `ALLOWED_TOOLS: string[]`
  - `buildClaudeArgs({addDirs, model}) → string[]`
  - `runAgent({bin, args, prompt, cwd, env, onEvent, timeoutMs}) → {done: Promise<{code:number|null, timedOut?:true, error?:string}>, cancel(): Promise<void>}` — `onEvent({type:'line'|'stderr', line})`
  - `MOCK_VOICES: Voice[]`
  - `runMockAgent({cwd, job, onEvent, stepMs}) → {done, cancel}` (aynı sözleşme; stdout yerine sahte stream-json satırları üretir)

- [ ] **Step 1: Başarısız testi yaz — `tests/agent-runner.test.js`**

```js
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ALLOWED_TOOLS, buildClaudeArgs, runAgent } from '../server/agent-runner.js';
import { runMockAgent } from '../server/mock-agent.js';
import { verifyOutput } from '../server/verify.js';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

function turkishDir() {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bs-agent-')), 'Tanıtım video');
  fs.mkdirSync(dir);
  return dir;
}

const ECHO = "let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>{console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:'got:'+s+' cwd:'+require('path').basename(process.cwd())}));});";

describe('buildClaudeArgs', () => {
  it('builds a headless, allow-listed command', () => {
    const args = buildClaudeArgs({ addDirs: ['C:/proj', 'C:/app/vendor/brag'], model: 'opus' });
    expect(args.slice(0, 6)).toEqual(['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits']);
    const i = args.indexOf('--allowedTools');
    expect(args.slice(i + 1, i + 1 + ALLOWED_TOOLS.length)).toEqual(ALLOWED_TOOLS);
    expect(ALLOWED_TOOLS).toContain('Bash(npx hyperframes:*)');
    expect(args.join(' ')).toContain('--add-dir C:/proj --add-dir C:/app/vendor/brag');
    expect(args.slice(-2)).toEqual(['--model', 'opus']);
    expect(buildClaudeArgs({ addDirs: [] })).not.toContain('--model');
  });
});

describe('runAgent', () => {
  it('sends the prompt on stdin and streams lines from a Turkish-named cwd', async () => {
    const events = [];
    const run = runAgent({ bin: process.execPath, args: ['-e', ECHO], prompt: 'merhaba', cwd: turkishDir(), env: process.env, onEvent: e => events.push(e) });
    const r = await run.done;
    expect(r.code).toBe(0);
    const out = JSON.parse(events.find(e => e.type === 'line').line);
    expect(out.result).toBe('got:merhaba cwd:Tanıtım video');
  });

  it('times out and kills the process', async () => {
    const run = runAgent({ bin: process.execPath, args: ['-e', 'setInterval(()=>{},1000)'], prompt: '', cwd: os.tmpdir(), env: process.env, onEvent() {}, timeoutMs: 300 });
    expect(await run.done).toMatchObject({ timedOut: true });
  });

  it('can be cancelled', async () => {
    const run = runAgent({ bin: process.execPath, args: ['-e', 'setInterval(()=>{},1000)'], prompt: '', cwd: os.tmpdir(), env: process.env, onEvent() {} });
    await run.cancel();
    expect((await run.done).code).not.toBe(0);
  });

  it('reports a missing binary instead of throwing', async () => {
    const r = await runAgent({ bin: 'bs-no-such-binary-xyz', args: [], prompt: '', cwd: os.tmpdir(), env: process.env, onEvent() {} }).done;
    expect(Boolean(r.error) || r.code !== 0).toBe(true);
  });
});

describe.skipIf(!hasFfmpeg)('runMockAgent', () => {
  it('produces a verifiable video of the requested size', async () => {
    const dir = turkishDir();
    const lines = [];
    const r = await runMockAgent({ cwd: dir, job: { width: 320, height: 240, format: 'landscape' }, onEvent: e => lines.push(e.line), stepMs: 0 }).done;
    expect(r.code).toBe(0);
    expect(lines.some(l => l.includes('"type":"result"'))).toBe(true);
    const v = await verifyOutput(dir, { width: 320, height: 240 });
    expect(v.errors).toEqual([]);
  }, 60_000);
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/agent-runner.test.js`
Expected: FAIL — `Failed to load url ../server/agent-runner.js`

- [ ] **Step 3: `server/agent-runner.js` yaz**

```js
import readline from 'node:readline';
import spawn from 'cross-spawn';
import treeKill from 'tree-kill';

// brag + Hyperframes'in ihtiyaç duyduğu araçlar. Duman testinde `permission_denials` görülürse buraya ekle.
export const ALLOWED_TOOLS = [
  'Read', 'Write', 'Edit', 'Glob', 'Grep', 'TodoWrite', 'Skill',
  'Bash(npx hyperframes:*)', 'Bash(npx --yes hyperframes:*)',
  'Bash(ffmpeg:*)', 'Bash(ffprobe:*)', 'Bash(node:*)', 'Bash(uv run:*)',
  'Bash(mkdir:*)', 'Bash(cp:*)', 'Bash(ls:*)', 'Bash(cd:*)', 'Bash(cat:*)', 'Bash(date:*)',
];

export function buildClaudeArgs({ addDirs = [], model } = {}) {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--permission-mode', 'acceptEdits',
    '--allowedTools', ...ALLOWED_TOOLS,
  ];
  for (const dir of addDirs) args.push('--add-dir', dir);
  if (model) args.push('--model', model);
  return args;
}

export function runAgent({ bin = 'claude', args, prompt, cwd, env, onEvent, timeoutMs = 30 * 60_000 }) {
  let child;
  try {
    child = spawn(bin, args, { cwd, env, windowsHide: true });
  } catch (e) {
    return { done: Promise.resolve({ code: null, error: e.message }), cancel: async () => {} };
  }

  let timer = null;
  const done = new Promise(resolve => {
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    timer = setTimeout(() => {
      if (child.pid) treeKill(child.pid, 'SIGKILL');
      finish({ code: null, timedOut: true });
    }, timeoutMs);
    readline.createInterface({ input: child.stdout }).on('line', line => onEvent({ type: 'line', line }));
    readline.createInterface({ input: child.stderr }).on('line', line => onEvent({ type: 'stderr', line }));
    child.on('error', e => finish({ code: null, error: e.message }));
    child.on('close', code => finish({ code }));
  });

  child.stdin.on('error', () => {});
  child.stdin.end(prompt);

  const cancel = () =>
    new Promise(resolve => {
      if (!child.pid) return resolve();
      treeKill(child.pid, 'SIGKILL', () => resolve());
    });

  return { done, cancel };
}
```

- [ ] **Step 4: `server/mock-agent.js` yaz**

```js
import fs from 'node:fs';
import path from 'node:path';
import { runCommand } from './health.js';

export const MOCK_VOICES = [
  { voiceId: 'mockvoice0001', name: 'Deniz (mock)', category: 'premade', gender: 'female', age: 'young', accent: 'turkish', useCase: 'narration', description: 'Sahte ses', previewUrl: null, languages: ['tr'] },
  { voiceId: 'mockvoice0002', name: 'Atlas (mock)', category: 'premade', gender: 'male', age: 'middle_aged', accent: 'american', useCase: 'narration', description: 'Sahte ses', previewUrl: null, languages: ['en'] },
];

async function ffmpeg(args) {
  const r = await runCommand('ffmpeg', ['-y', '-loglevel', 'error', ...args], { timeoutMs: 120_000 });
  if (!r.ok) throw new Error(`ffmpeg: ${r.stderr}`);
}

// Gerçek ajanın davranışını taklit eder: aynı dosyaları yazar, aynı stream-json satırlarını üretir.
export function runMockAgent({ cwd, job, onEvent, stepMs = 500 }) {
  let canceled = false;
  const emit = obj => onEvent({ type: 'line', line: JSON.stringify(obj) });
  const say = text => emit({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  const bash = command => emit({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] } });
  const wait = () => new Promise(r => setTimeout(r, stepMs));
  const assets = path.join(cwd, 'composition', 'assets');
  const wav = path.join(assets, 'voiceover.wav');
  const mp4 = path.join(cwd, 'brag.mp4');

  const steps = [
    async () => say('Proje inceleniyor (mock)…'),
    async () => fs.writeFileSync(path.join(cwd, 'brag-plan.md'), `# Brag Plan (mock)\n\nFormat: ${job.format} — ${job.width}x${job.height}\n`),
    async () => {
      bash('node tools/tts-elevenlabs.mjs --job job.json (mock)');
      fs.mkdirSync(assets, { recursive: true });
      await ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=12', wav]);
    },
    async () => fs.writeFileSync(path.join(cwd, 'composition', 'index.html'), '<!-- mock composition -->'),
    async () => bash('npx hyperframes check'),
    async () => {
      bash('npx hyperframes render --quality high --output ../brag.mp4');
      await ffmpeg([
        '-f', 'lavfi', '-i', `color=c=0x1f6feb:s=${job.width}x${job.height}:d=12:r=30`,
        '-i', wav, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', mp4,
      ]);
    },
    async () => {
      await ffmpeg(['-ss', '2', '-i', mp4, '-frames:v', '1', path.join(cwd, 'brag.jpg')]);
      fs.writeFileSync(path.join(cwd, 'share-copy.txt'), 'Mock paylaşım metni.\n');
    },
  ];

  const done = (async () => {
    for (const step of steps) {
      if (canceled) return { code: 1 };
      await step();
      await wait();
    }
    emit({ type: 'result', subtype: 'success', is_error: false, result: 'Mock video hazır.', total_cost_usd: 0 });
    return { code: 0 };
  })().catch(e => {
    emit({ type: 'result', subtype: 'error', is_error: true, result: `Mock hata: ${e.message}` });
    return { code: 1 };
  });

  return {
    done,
    cancel: async () => {
      canceled = true;
    },
  };
}
```

- [ ] **Step 5: Testlerin geçtiğini gör**

Run: `npx vitest run tests/agent-runner.test.js`
Expected: PASS (6 test; ffmpeg yoksa 5 test + 1 atlandı)

- [ ] **Step 6: Commit**

```bash
git add server/agent-runner.js server/mock-agent.js tests/agent-runner.test.js
git commit -m "feat: headless claude runner with timeout/cancel and an ffmpeg-backed mock agent"
```

---

### Task 8: İş yöneticisi (kuyruk, kalıcılık, olaylar, iptal)

**Files:**
- Create: `server/jobs.js`
- Test: `tests/jobs.test.js`

**Interfaces:**
- Consumes: `advance` (Task 1)
- Produces:
  - `newJobId(date) → 'YYYYMMDD-HHmmss-xxxx'`
  - `createJobManager({outputsDir, startRun, idFactory, now}) → { create(config) → JobView, get(id) → JobView|null, getLog(id) → string[]|null, list() → JobView[], cancel(id) → Promise<JobView|null>, subscribe(id, fn) → unsubscribe, loadExisting() }`
  - `startRun(job, {log(line), stage(id), dir}) → Promise<{done: Promise<{ok, error?, result?}>, cancel(): Promise<void>}>` (Task 9 bunu üretir)
  - `JobView = {id, config, status, stage, createdAt, startedAt, finishedAt, error, result, queuePosition}`
  - Olaylar: `{type:'state', job: JobView}` ve `{type:'log', line}`
  - Her iş klasörü: `job.json` (`{id, ...config}`), `status.json` (JobView), `agent.log`

- [ ] **Step 1: Başarısız testi yaz — `tests/jobs.test.js`**

```js
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createJobManager, newJobId } from '../server/jobs.js';

const CFG = { voiceId: 'voice00000001', voiceName: 'Deniz', width: 720, height: 1080 };
const tick = () => new Promise(r => setTimeout(r, 10));

function setup() {
  const outputsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-jobs-'));
  const runs = [];
  const startRun = async (job, ctx) => {
    let resolve;
    const done = new Promise(r => (resolve = r));
    const run = { job, ctx, resolve, canceled: false };
    runs.push(run);
    return { done, cancel: async () => { run.canceled = true; resolve({ ok: false, error: 'öldürüldü' }); } };
  };
  let n = 0;
  const manager = createJobManager({ outputsDir, startRun, idFactory: () => `job${++n}` });
  return { manager, runs, outputsDir };
}

describe('newJobId', () => {
  it('is sortable and unique-ish', () => {
    expect(newJobId(new Date(2026, 11, 2, 9, 5, 7))).toMatch(/^20261202-090507-[0-9a-f]{4}$/);
  });
});

describe('job manager', () => {
  it('runs one job at a time and queues the rest', async () => {
    const { manager, runs, outputsDir } = setup();
    manager.create(CFG);
    const second = manager.create(CFG);
    await tick();
    expect(manager.get('job1').status).toBe('running');
    expect(second.status).toBe('queued');
    expect(manager.get('job2').queuePosition).toBe(1);
    expect(runs).toHaveLength(1);
    expect(JSON.parse(fs.readFileSync(path.join(outputsDir, 'job1', 'job.json'), 'utf8'))).toEqual({ id: 'job1', ...CFG });

    runs[0].resolve({ ok: true, result: { width: 720, height: 1080 } });
    await tick();
    expect(manager.get('job1')).toMatchObject({ status: 'done', stage: 'done', result: { width: 720, height: 1080 } });
    expect(manager.get('job2').status).toBe('running');
  });

  it('records failures', async () => {
    const { manager, runs } = setup();
    manager.create(CFG);
    await tick();
    runs[0].resolve({ ok: false, error: 'Video boyutu tutmadı.' });
    await tick();
    expect(manager.get('job1')).toMatchObject({ status: 'failed', error: 'Video boyutu tutmadı.' });
  });

  it('fails the job when startRun throws', async () => {
    const outputsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-jobs-'));
    const manager = createJobManager({ outputsDir, startRun: async () => { throw new Error('şablon yok'); }, idFactory: () => 'jx' });
    manager.create(CFG);
    await tick();
    expect(manager.get('jx')).toMatchObject({ status: 'failed', error: 'şablon yok' });
  });

  it('streams logs and monotonic stages, and persists them', async () => {
    const { manager, runs, outputsDir } = setup();
    const events = [];
    manager.create(CFG);
    manager.subscribe('job1', e => events.push(e));
    await tick();
    runs[0].ctx.log('$ npx hyperframes check');
    runs[0].ctx.stage('check');
    runs[0].ctx.stage('plan');
    expect(manager.get('job1').stage).toBe('check');
    expect(manager.getLog('job1')).toEqual(['$ npx hyperframes check']);
    expect(events).toContainEqual({ type: 'log', line: '$ npx hyperframes check' });
    expect(fs.readFileSync(path.join(outputsDir, 'job1', 'agent.log'), 'utf8')).toBe('$ npx hyperframes check\n');
    expect(JSON.parse(fs.readFileSync(path.join(outputsDir, 'job1', 'status.json'), 'utf8')).stage).toBe('check');
  });

  it('cancels queued and running jobs', async () => {
    const { manager, runs } = setup();
    manager.create(CFG);
    manager.create(CFG);
    await tick();
    expect((await manager.cancel('job2')).status).toBe('canceled');
    await manager.cancel('job1');
    await tick();
    expect(runs[0].canceled).toBe(true);
    expect(manager.get('job1').status).toBe('canceled');
    expect(runs).toHaveLength(1);
    expect(await manager.cancel('yok')).toBeNull();
  });

  it('marks interrupted jobs as failed after a restart', () => {
    const outputsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bs-jobs-'));
    fs.mkdirSync(path.join(outputsDir, 'old1'));
    fs.writeFileSync(path.join(outputsDir, 'old1', 'status.json'), JSON.stringify({ id: 'old1', config: CFG, status: 'running', stage: 'render', createdAt: '2026-12-01T10:00:00.000Z' }));
    fs.mkdirSync(path.join(outputsDir, 'bozuk'));
    fs.writeFileSync(path.join(outputsDir, 'bozuk', 'status.json'), '{');
    const manager = createJobManager({ outputsDir, startRun: async () => { throw new Error('çağrılmamalı'); } });
    manager.loadExisting();
    expect(manager.get('old1')).toMatchObject({ status: 'failed', error: expect.stringMatching(/yeniden başlatıldı/) });
    expect(manager.list().map(j => j.id)).toEqual(['old1']);
  });
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/jobs.test.js`
Expected: FAIL — `Failed to load url ../server/jobs.js`

- [ ] **Step 3: `server/jobs.js` yaz**

```js
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { advance } from '../shared/stages.js';

const LOG_LIMIT = 500;
const FINAL = new Set(['done', 'failed', 'canceled']);

export function newJobId(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  return `${stamp}-${crypto.randomBytes(2).toString('hex')}`;
}

export function createJobManager({ outputsDir, startRun, idFactory = newJobId, now = () => new Date().toISOString() }) {
  const jobs = new Map();
  const queue = [];
  let running = null;
  const bus = new EventEmitter();
  bus.setMaxListeners(0);

  const dirOf = job => path.join(outputsDir, job.id);

  const view = job => ({
    id: job.id,
    config: job.config,
    status: job.status,
    stage: job.stage,
    createdAt: job.createdAt,
    startedAt: job.startedAt ?? null,
    finishedAt: job.finishedAt ?? null,
    error: job.error ?? null,
    result: job.result ?? null,
    queuePosition: job.status === 'queued' ? queue.indexOf(job) + 1 : 0,
  });

  function persist(job) {
    fs.writeFileSync(path.join(dirOf(job), 'status.json'), JSON.stringify(view(job), null, 2));
  }

  function emitState(job) {
    persist(job);
    bus.emit(job.id, { type: 'state', job: view(job) });
  }

  function addLog(job, line) {
    job.log.push(line);
    if (job.log.length > LOG_LIMIT) job.log.shift();
    fs.appendFileSync(path.join(dirOf(job), 'agent.log'), `${line}\n`);
    bus.emit(job.id, { type: 'log', line });
  }

  function setStage(job, stage) {
    const next = advance(job.stage, stage);
    if (next !== job.stage) {
      job.stage = next;
      emitState(job);
    }
  }

  function finish(job, patch) {
    Object.assign(job, patch, { finishedAt: now() });
    emitState(job);
  }

  async function pump() {
    if (running || queue.length === 0) return;
    const job = queue.shift();
    running = job;
    job.status = 'running';
    job.startedAt = now();
    emitState(job);
    for (const waiting of queue) emitState(waiting);
    try {
      const run = await startRun(job, { log: line => addLog(job, line), stage: s => setStage(job, s), dir: dirOf(job) });
      job.cancelRun = run.cancel;
      if (job.cancelRequested) await run.cancel();
      const r = await run.done;
      if (job.cancelRequested) finish(job, { status: 'canceled', error: null });
      else if (r.ok) finish(job, { status: 'done', stage: 'done', result: r.result ?? null, error: null });
      else finish(job, { status: 'failed', error: r.error ?? 'Bilinmeyen hata.' });
    } catch (e) {
      finish(job, job.cancelRequested ? { status: 'canceled', error: null } : { status: 'failed', error: e.message });
    } finally {
      running = null;
      setImmediate(pump);
    }
  }

  return {
    create(config) {
      const job = { id: idFactory(), config, status: 'queued', stage: 'inspect', createdAt: now(), log: [] };
      fs.mkdirSync(dirOf(job), { recursive: true });
      fs.writeFileSync(path.join(dirOf(job), 'job.json'), JSON.stringify({ id: job.id, ...config }, null, 2));
      jobs.set(job.id, job);
      queue.push(job);
      emitState(job);
      const snapshot = view(job);
      pump();
      return snapshot;
    },

    get(id) {
      const job = jobs.get(id);
      return job ? view(job) : null;
    },

    getLog(id) {
      return jobs.get(id)?.log.slice() ?? null;
    },

    list() {
      return [...jobs.values()].map(view).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    },

    async cancel(id) {
      const job = jobs.get(id);
      if (!job) return null;
      if (job.status === 'queued') {
        queue.splice(queue.indexOf(job), 1);
        finish(job, { status: 'canceled' });
      } else if (job.status === 'running') {
        job.cancelRequested = true;
        addLog(job, 'İptal isteniyor…');
        await job.cancelRun?.();
      }
      return view(job);
    },

    subscribe(id, fn) {
      bus.on(id, fn);
      return () => bus.off(id, fn);
    },

    loadExisting() {
      if (!fs.existsSync(outputsDir)) return;
      for (const name of fs.readdirSync(outputsDir)) {
        const file = path.join(outputsDir, name, 'status.json');
        if (!fs.existsSync(file)) continue;
        let saved;
        try {
          saved = JSON.parse(fs.readFileSync(file, 'utf8'));
        } catch {
          continue;
        }
        const job = { ...saved, log: [] };
        if (!FINAL.has(job.status)) {
          job.status = 'failed';
          job.error = 'Sunucu yeniden başlatıldığı için iş yarıda kaldı.';
          job.finishedAt = now();
          persist(job);
        }
        jobs.set(job.id, job);
      }
    },
  };
}
```

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `npx vitest run tests/jobs.test.js`
Expected: PASS (7 test)

- [ ] **Step 5: Commit**

```bash
git add server/jobs.js tests/jobs.test.js
git commit -m "feat: single-worker job queue with persisted status, logs, events and cancel"
```

---

### Task 9: İş çalıştırıcı (override + prompt + ajan + doğrulama)

**Files:**
- Create: `server/run-job.js`
- Test: `tests/run-job.test.js`

**Interfaces:**
- Consumes: `overridesVars`, `renderOverrides`, `buildAgentPrompt` (Task 5), `buildClaudeArgs`, `runAgent` (Task 7), `parseStreamLine`, `stageFromCommand`, `stageFromFiles` (Task 6), `verifyOutput` (Task 4)
- Produces: `createJobRunner({paths, getApiKey, claudeBin, model, agentImpl, verify, pollMs, mockAgent}) → startRun` (Task 8'deki `startRun` sözleşmesi). Yan etki olarak iş klasörüne `brag-overrides.md` ve `prompt.txt` yazar. Başarıda `result = {...verify.info, costUsd}`.

- [ ] **Step 1: Başarısız testi yaz — `tests/run-job.test.js`**

```js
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
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/run-job.test.js`
Expected: FAIL — `Failed to load url ../server/run-job.js`

- [ ] **Step 3: `server/run-job.js` yaz**

```js
import fs from 'node:fs';
import path from 'node:path';
import { buildAgentPrompt, overridesVars, renderOverrides } from './job-config.js';
import { buildClaudeArgs, runAgent } from './agent-runner.js';
import { parseStreamLine, stageFromCommand, stageFromFiles } from './stream.js';
import { verifyOutput } from './verify.js';

export function createJobRunner({
  paths,
  getApiKey,
  claudeBin = 'claude',
  model,
  agentImpl = runAgent,
  verify = verifyOutput,
  pollMs = 1000,
  mockAgent = null,
}) {
  return async function startRun(job, { log, stage, dir }) {
    const apiKey = await getApiKey();
    if (!apiKey && !mockAgent) {
      return { done: Promise.resolve({ ok: false, error: 'ElevenLabs API anahtarı kayıtlı değil.' }), cancel: async () => {} };
    }
    const redact = s => (apiKey ? String(s).split(apiKey).join('***') : String(s));

    const overridesPath = path.join(dir, 'brag-overrides.md');
    const template = fs.readFileSync(paths.overridesTemplate, 'utf8');
    fs.writeFileSync(overridesPath, renderOverrides(template, overridesVars({ job: job.config, outputDir: dir, toolsDir: paths.tools })));
    const prompt = buildAgentPrompt({ job: job.config, outputDir: dir, bragSkill: paths.bragSkill, overridesPath });
    fs.writeFileSync(path.join(dir, 'prompt.txt'), prompt);

    let result = null;
    const onEvent = ev => {
      if (ev.type === 'stderr') {
        log(redact(`[stderr] ${ev.line}`));
        return;
      }
      for (const e of parseStreamLine(ev.line)) {
        if (e.kind === 'log') log(redact(e.text));
        else if (e.kind === 'command') stage(stageFromCommand(e.command));
        else if (e.kind === 'result') result = e;
      }
    };

    stage('inspect');
    const timer = setInterval(() => stage(stageFromFiles(rel => fs.existsSync(path.join(dir, rel)))), pollMs);
    const agent = mockAgent
      ? mockAgent({ cwd: dir, job: job.config, onEvent })
      : agentImpl({
          bin: claudeBin,
          args: buildClaudeArgs({ addDirs: [job.config.projectPath, paths.bragDir, paths.tools], model }),
          prompt,
          cwd: dir,
          env: { ...process.env, ELEVENLABS_API_KEY: apiKey },
          onEvent,
        });

    const done = agent.done.then(async r => {
      clearInterval(timer);
      if (result?.denials?.length) log(redact(`İzin verilmeyen araç çağrıları: ${result.denials.join(' | ')}`));
      if (typeof result?.costUsd === 'number') log(`Claude maliyeti: $${result.costUsd.toFixed(2)}`);
      if (r.timedOut) return { ok: false, error: 'Zaman aşımı: ajan 30 dakikada bitmedi.' };
      if (r.error) return { ok: false, error: `Claude başlatılamadı: ${r.error}` };
      if (r.code !== 0 || (result && !result.ok)) {
        return { ok: false, error: redact(result?.text?.slice(0, 600) || `Claude ${r.code} koduyla çıktı.`) };
      }
      stage('verify');
      const v = await verify(dir, job.config);
      if (!v.ok) return { ok: false, error: v.errors.join(' ') };
      return { ok: true, result: { ...v.info, costUsd: result?.costUsd ?? null } };
    });

    return { done, cancel: agent.cancel };
  };
}
```

- [ ] **Step 4: Testlerin geçtiğini gör**

Run: `npx vitest run tests/run-job.test.js`
Expected: PASS (9 test)

- [ ] **Step 5: Commit**

```bash
git add server/run-job.js tests/run-job.test.js
git commit -m "feat: job runner wiring overrides, prompt, claude, stage tracking and verification"
```

---

### Task 10: HTTP API ve sunucu girişi

**Files:**
- Create: `server/app.js`, `server/index.js`
- Test: `tests/app.test.js`

**Interfaces:**
- Consumes: `createSettingsStore` (Task 2), `createElevenLabsClient`, `ElevenLabsError` (Task 2), `validateJobRequest`, `isVoiceId` (Task 5), `inspectProject` (Task 4), `findLanguage` (Task 1), `checkTools`, `checkMockTools` (Task 4), `createJobManager` (Task 8), `createJobRunner` (Task 9), `runMockAgent`, `MOCK_VOICES` (Task 7), `paths` (Task 1)
- Produces: `createApp({settings, eleven, jobs, checkTools, paths, mock, mockVoices}) → express.Application`; spec §6'daki tüm rotalar.

- [ ] **Step 1: Başarısız testi yaz — `tests/app.test.js`**

```js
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
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/app.test.js`
Expected: FAIL — `Failed to load url ../server/app.js`

- [ ] **Step 3: `server/app.js` yaz**

```js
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
    const v = validateJobRequest(req.body);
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
```

- [ ] **Step 4: `server/index.js` yaz**

```js
import fs from 'node:fs';
import { paths } from './paths.js';
import { createApp } from './app.js';
import { createSettingsStore } from './settings.js';
import { createElevenLabsClient } from './elevenlabs.js';
import { createJobManager } from './jobs.js';
import { createJobRunner } from './run-job.js';
import { checkTools, checkMockTools } from './health.js';
import { runMockAgent, MOCK_VOICES } from './mock-agent.js';

const mock = process.argv.includes('--mock');
const port = Number(process.env.PORT ?? 4317);
const claudeBin = process.env.CLAUDE_BIN ?? 'claude';

fs.mkdirSync(paths.outputs, { recursive: true });

const settings = createSettingsStore(paths.settingsFile);
const eleven = createElevenLabsClient();
const startRun = createJobRunner({
  paths,
  getApiKey: () => settings.getApiKey(),
  claudeBin,
  model: process.env.CLAUDE_MODEL,
  mockAgent: mock ? runMockAgent : null,
});
const jobs = createJobManager({ outputsDir: paths.outputs, startRun });
jobs.loadExisting();

const app = createApp({
  settings,
  eleven,
  jobs,
  paths,
  mock,
  mockVoices: MOCK_VOICES,
  checkTools: mock ? () => checkMockTools() : () => checkTools({ bragSkill: paths.bragSkill, claudeBin }),
});

app.listen(port, '127.0.0.1', () => {
  console.log(`Brag Studio hazır: http://localhost:${port}${mock ? '   [MOCK ajan — Claude ve ElevenLabs çağrılmaz]' : ''}`);
});
```

- [ ] **Step 5: Testlerin geçtiğini gör**

Run: `npx vitest run tests/app.test.js`
Expected: PASS (11 test)

- [ ] **Step 6: Sunucunun açıldığını elle doğrula**

Run: `npm run mock` (ayrı terminalde), ardından `curl -s http://127.0.0.1:4317/api/health`
Expected: `{"checks":[{"id":"node",…},{"id":"ffmpeg",…},{"id":"elevenlabs",…}],"canRun":…}`. Sunucuyu durdur.

- [ ] **Step 7: Commit**

```bash
git add server/app.js server/index.js tests/app.test.js
git commit -m "feat: localhost-only HTTP API with settings, voices, samples, jobs and SSE"
```

---

### Task 11: Türkçe web arayüzü

**Files:**
- Create: `public/index.html`, `public/styles.css`, `public/js/api.js`, `public/js/voices.js`, `public/js/main.js`
- Test: `tests/voices.test.js`

**Interfaces:**
- Consumes: HTTP API (Task 10), `SIZE_PRESETS`, `validateSize`, `aspectLabel` (`/shared/sizes.js`), `LANGUAGES`, `TONES`, `DURATION_CHOICES` (`/shared/options.js`), `STAGES`, `stageIndex` (`/shared/stages.js`)
- Produces: `filterVoices(voices, {query, gender}) → Voice[]`, `voiceTags(voice) → string[]`, `renderVoices(container, voices, {selectedId, emptyText, onSelect, onPreview, onSample})`; `api(path, {method, body})`, `apiBlob(path, body)`

- [ ] **Step 1: Başarısız testi yaz — `tests/voices.test.js`**

```js
import { describe, it, expect } from 'vitest';
import { filterVoices, voiceTags } from '../public/js/voices.js';

const VOICES = [
  { voiceId: 'a1a1a1a1', name: 'Deniz', gender: 'female', age: 'young', accent: 'turkish', useCase: 'narration', description: 'Sıcak', languages: ['tr'] },
  { voiceId: 'b2b2b2b2', name: 'Atlas', gender: 'male', age: 'old', accent: 'american', useCase: 'news', description: null, languages: ['en'] },
];

describe('filterVoices', () => {
  it('filters by gender', () => {
    expect(filterVoices(VOICES, { gender: 'male' }).map(v => v.name)).toEqual(['Atlas']);
  });
  it('searches name, accent, description and languages case-insensitively (Turkish locale)', () => {
    expect(filterVoices(VOICES, { query: 'DENİZ' }).map(v => v.name)).toEqual(['Deniz']);
    expect(filterVoices(VOICES, { query: 'american' }).map(v => v.name)).toEqual(['Atlas']);
    expect(filterVoices(VOICES, { query: 'tr' }).map(v => v.name)).toEqual(['Deniz']);
  });
  it('returns everything without filters', () => {
    expect(filterVoices(VOICES)).toHaveLength(2);
  });
});

describe('voiceTags', () => {
  it('translates gender and skips empty labels', () => {
    expect(voiceTags(VOICES[0])).toEqual(['Kadın', 'young', 'turkish', 'narration']);
    expect(voiceTags({ name: 'X' })).toEqual([]);
  });
});
```

- [ ] **Step 2: Testin başarısız olduğunu gör**

Run: `npx vitest run tests/voices.test.js`
Expected: FAIL — `Failed to load url ../public/js/voices.js`

- [ ] **Step 3: `public/js/voices.js` yaz**

```js
const GENDER_TR = { female: 'Kadın', male: 'Erkek', neutral: 'Nötr' };

export function voiceTags(v) {
  return [GENDER_TR[v.gender] ?? v.gender, v.age, v.accent, v.useCase].filter(Boolean);
}

export function filterVoices(voices, { query = '', gender = '' } = {}) {
  const q = query.trim().toLocaleLowerCase('tr');
  return voices.filter(v => {
    if (gender && v.gender !== gender) return false;
    if (!q) return true;
    const haystack = [v.name, v.accent, v.description, v.useCase, ...(v.languages ?? [])]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('tr');
    return haystack.includes(q);
  });
}

function smallButton(text, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ghost small';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

export function renderVoices(container, voices, { selectedId, emptyText, onSelect, onPreview, onSample }) {
  container.replaceChildren();
  if (!voices.length) {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = emptyText;
    container.append(p);
    return;
  }
  for (const v of voices) {
    const selected = v.voiceId === selectedId;
    const card = document.createElement('div');
    card.className = `voice${selected ? ' selected' : ''}`;
    card.setAttribute('role', 'radio');
    card.setAttribute('aria-checked', String(selected));
    card.tabIndex = 0;

    const name = document.createElement('strong');
    name.textContent = v.name;
    const tags = document.createElement('span');
    tags.className = 'tags';
    tags.textContent = voiceTags(v).join(' · ');
    const actions = document.createElement('div');
    actions.className = 'voice-actions';
    if (v.previewUrl) actions.append(smallButton('▶ Örnek', () => onPreview(v)));
    actions.append(smallButton('Seçili dilde dene', () => onSample(v)));

    card.append(name, tags, actions);
    card.addEventListener('click', e => {
      if (!e.target.closest('button')) onSelect(v);
    });
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelect(v);
      }
    });
    container.append(card);
  }
}
```

- [ ] **Step 4: Testin geçtiğini gör**

Run: `npx vitest run tests/voices.test.js`
Expected: PASS (4 test)

- [ ] **Step 5: `public/js/api.js` yaz**

```js
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const isJson = (res.headers.get('content-type') ?? '').includes('application/json');
  const data = isJson ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error ?? `İstek başarısız (${res.status}).`);
  return data;
}

export async function apiBlob(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let message = `İstek başarısız (${res.status}).`;
    try {
      message = (await res.json()).error ?? message;
    } catch {
      // gövde JSON değil
    }
    throw new Error(message);
  }
  return res.blob();
}
```

- [ ] **Step 6: `public/index.html` yaz**

```html
<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Brag Studio</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <header class="top">
    <h1>Brag Studio</h1>
    <p>Projenden, kendi ElevenLabs sesinle kısa bir tanıtım videosu.</p>
  </header>

  <section id="health" class="panel" aria-live="polite">Ortam kontrol ediliyor…</section>

  <main class="layout">
    <form id="job-form" class="panel form" novalidate>
      <fieldset>
        <legend>1 · ElevenLabs API anahtarı</legend>
        <p class="hint">Anahtar yalnızca bu bilgisayarda, <code>data/settings.json</code> içinde saklanır. ElevenLabs → Profil → API Keys.</p>
        <p id="key-status" class="hint"></p>
        <div class="row">
          <input id="api-key" type="password" autocomplete="off" spellcheck="false" placeholder="sk_…" aria-label="ElevenLabs API anahtarı">
          <button type="button" id="save-key">Kaydet</button>
          <button type="button" id="clear-key" class="ghost" hidden>Sil</button>
        </div>
        <p id="key-error" class="error" hidden></p>
      </fieldset>

      <fieldset>
        <legend>2 · Proje klasörü</legend>
        <div class="row">
          <input id="project-path" placeholder="C:\projeler\uygulamam" aria-label="Proje klasörünün tam yolu" spellcheck="false">
          <button type="button" id="inspect">Doğrula</button>
        </div>
        <p id="project-status" class="hint"></p>
      </fieldset>

      <fieldset>
        <legend>3 · Seslendirmen</legend>
        <div class="row">
          <input id="voice-search" type="search" placeholder="Ara: isim, aksan, dil…" aria-label="Seslerde ara">
          <select id="voice-gender" aria-label="Cinsiyet">
            <option value="">Tüm cinsiyetler</option>
            <option value="female">Kadın</option>
            <option value="male">Erkek</option>
            <option value="neutral">Nötr</option>
          </select>
          <button type="button" id="refresh-voices" class="ghost">Yenile</button>
        </div>
        <div id="voices" class="voices" role="radiogroup" aria-label="Seslendirmen"></div>
        <p id="voice-error" class="error" hidden></p>
      </fieldset>

      <fieldset>
        <legend>4 · Video boyutu</legend>
        <div id="size-presets" class="chips"></div>
        <div class="row size-row">
          <label>Genişlik <input id="width" type="number" step="2" min="240" max="3840" value="720"></label>
          <span aria-hidden="true">×</span>
          <label>Yükseklik <input id="height" type="number" step="2" min="240" max="3840" value="1080"></label>
          <div id="aspect-preview" class="aspect" aria-hidden="true"><span></span></div>
        </div>
        <p id="size-error" class="error" hidden></p>
      </fieldset>

      <fieldset>
        <legend>5 · Dil, ton ve süre</legend>
        <div class="row wrap">
          <label>Dil <select id="language"></select></label>
          <label>Ton <select id="tone"></select></label>
          <label>Süre <select id="duration"></select></label>
        </div>
        <input id="tone-note" maxlength="200" placeholder="Özel ton tarifi, ör. 2016'dan sahte bir Series A lansmanı" hidden>
        <div class="row">
          <label class="check"><input type="checkbox" id="music" checked> Müzik</label>
          <label class="check"><input type="checkbox" id="sfx" checked> Ses efektleri</label>
        </div>
      </fieldset>

      <div class="actions">
        <button type="submit" id="create" class="primary" disabled>Videoyu oluştur</button>
        <p id="create-hint" class="hint"></p>
        <p id="form-error" class="error" hidden></p>
      </div>
    </form>

    <aside class="panel side">
      <h2>İlerleme</h2>
      <p id="job-empty" class="hint">Henüz seçili bir iş yok.</p>
      <div id="job-view" hidden>
        <p id="job-title" class="job-title"></p>
        <ol id="stages" class="stages"></ol>
        <button type="button" id="cancel" class="ghost" hidden>İptal et</button>
        <p id="job-error" class="error" hidden></p>
        <div id="result" hidden>
          <video id="player" controls playsinline preload="metadata"></video>
          <div id="downloads" class="row wrap"></div>
        </div>
        <details>
          <summary>Ajan logu</summary>
          <pre id="log" class="log"></pre>
        </details>
      </div>
      <h2>Geçmiş</h2>
      <ul id="history" class="history"></ul>
    </aside>
  </main>

  <script type="module" src="/js/main.js"></script>
</body>
</html>
```

- [ ] **Step 7: `public/styles.css` yaz**

```css
:root {
  --bg: #f6f5f2;
  --panel: #ffffff;
  --text: #1c1b19;
  --muted: #6b6760;
  --line: #e2dfd8;
  --accent: #e4572e;
  --accent-text: #ffffff;
  --ok: #1d7a46;
  --warn: #9a5b00;
  --error: #b42318;
  --radius: 12px;
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #141413;
    --panel: #1e1d1b;
    --text: #f1efe9;
    --muted: #a19d94;
    --line: #34322e;
    --accent: #ff7a50;
    --accent-text: #141413;
    --ok: #5fd08f;
    --warn: #f0b45a;
    --error: #ff8a80;
    color-scheme: dark;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font: 15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
  padding: 24px 16px 48px;
}
.top { max-width: 1200px; margin: 0 auto 16px; }
.top h1 { margin: 0; font-size: 28px; letter-spacing: -0.02em; }
.top p { margin: 4px 0 0; color: var(--muted); }
.layout {
  max-width: 1200px;
  margin: 16px auto 0;
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 16px;
  align-items: start;
}
@media (max-width: 900px) { .layout { grid-template-columns: 1fr; } }
.panel {
  max-width: 1200px;
  margin: 0 auto;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 16px;
}
#health.ok { border-color: var(--ok); color: var(--ok); }
#health.warn { border-color: var(--warn); }
#health ul { margin: 8px 0; padding-left: 20px; }
.side { position: sticky; top: 16px; }
fieldset { border: 0; border-top: 1px solid var(--line); margin: 0; padding: 16px 0; }
fieldset:first-child { border-top: 0; padding-top: 0; }
legend { font-weight: 650; padding: 0 0 8px; }
h2 { font-size: 16px; margin: 0 0 12px; }
h2:not(:first-child) { margin-top: 24px; }
.row { display: flex; gap: 8px; align-items: center; }
.row.wrap { flex-wrap: wrap; }
.row > input:not([type="checkbox"]) { flex: 1; min-width: 0; }
label { display: inline-flex; gap: 6px; align-items: center; color: var(--muted); }
input, select, button {
  font: inherit;
  color: inherit;
  border: 1px solid var(--line);
  background: var(--bg);
  border-radius: 8px;
  padding: 8px 10px;
}
input[type="number"] { width: 96px; }
#tone-note { width: 100%; margin-top: 8px; }
button { cursor: pointer; background: var(--panel); }
button:disabled { opacity: 0.5; cursor: not-allowed; }
button.primary { background: var(--accent); color: var(--accent-text); border-color: var(--accent); font-weight: 650; padding: 12px 20px; }
button.ghost { background: transparent; }
button.small { padding: 4px 8px; font-size: 13px; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.hint { color: var(--muted); margin: 6px 0 0; font-size: 14px; }
.ok-text { color: var(--ok); }
.warn-text { color: var(--warn); }
.error { color: var(--error); margin: 6px 0 0; font-size: 14px; }
.voices {
  margin-top: 10px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
  max-height: 360px;
  overflow: auto;
}
.voice {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
}
.voice.selected { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.voice .tags { color: var(--muted); font-size: 13px; }
.voice-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
.chip { border-radius: 999px; font-size: 13px; padding: 6px 12px; }
.chip.active { border-color: var(--accent); color: var(--accent); }
.size-row { flex-wrap: wrap; }
.aspect {
  height: 72px;
  aspect-ratio: 2 / 3;
  border: 2px solid var(--accent);
  border-radius: 6px;
  display: grid;
  place-items: center;
  font-size: 12px;
  color: var(--accent);
  margin-left: auto;
}
.actions { padding-top: 8px; }
.job-title { font-weight: 600; margin: 0 0 8px; }
.stages { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 4px; }
.stages li { padding-left: 24px; position: relative; color: var(--muted); }
.stages li::before { content: "○"; position: absolute; left: 0; }
.stages li.done { color: var(--text); }
.stages li.done::before { content: "✓"; color: var(--ok); }
.stages li.active { color: var(--text); font-weight: 600; }
.stages li.active::before { content: "●"; color: var(--accent); }
.stages li.failed { color: var(--error); }
.stages li.failed::before { content: "✕"; }
#player { width: 100%; max-height: 60vh; background: #000; border-radius: 8px; margin: 8px 0; display: block; }
a.button { text-decoration: none; color: inherit; border: 1px solid var(--line); border-radius: 8px; padding: 6px 10px; font-size: 13px; }
.log { max-height: 260px; overflow: auto; font-size: 12px; background: var(--bg); padding: 8px; border-radius: 8px; white-space: pre-wrap; word-break: break-word; }
.history { list-style: none; padding: 0; margin: 0; display: grid; gap: 4px; }
.history-item { width: 100%; text-align: left; font-size: 13px; }
```

- [ ] **Step 8: `public/js/main.js` yaz**

```js
import { api, apiBlob } from './api.js';
import { filterVoices, renderVoices } from './voices.js';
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
```

- [ ] **Step 9: Tüm testleri çalıştır**

Run: `npm test`
Expected: PASS (tüm dosyalar; ffmpeg yoksa mock-agent testi atlanır)

- [ ] **Step 10: Mock modunda tarayıcıda uçtan uca dene**

Run: `npm run mock` → `http://localhost:4317`
Kontrol listesi (ffmpeg kurulu olmalı):
1. Ortam şeridi "Ortam hazır ✓" (mock'ta yalnız Node + FFmpeg) gösterir.
2. "Deniz (mock)" ve "Atlas (mock)" kartları görünür; arama `atlas` yazınca yalnız Atlas kalır; kart tıklanınca seçili olur.
3. "Portre 2:3 · 720×1080" çipi aktif; genişliğe `721` yazınca kırmızı "çift sayı" hatası çıkar ve buton pasifleşir.
4. Proje yoluna bu reponun tam yolunu yaz → "Doğrula" → `package.json, README.md, …` görünür.
5. "Videoyu oluştur" → aşamalar sırayla ilerler, log akar, ~5 sn sonra mavi 720×1080 video oynar, indirme bağlantıları görünür.
6. Sayfayı yenile → Geçmiş'te iş görünür, tıklayınca sonuç yeniden açılır.
7. İkinci bir iş başlatıp hemen "İptal et" → durum "İptal edildi".

- [ ] **Step 11: Commit**

```bash
git add public tests/voices.test.js
git commit -m "feat: Turkish single-page UI for key, project, voice, size, options and job progress"
```

---

### Task 12: README ve gerçek duman testi

**Files:**
- Modify: `README.md` (en üstteki "Durum" notunu kaldır, kurulum adımlarının gerçekle uyduğunu doğrula)
- Modify (gerekirse): `server/agent-runner.js` (`ALLOWED_TOOLS`), `agent/brag-overrides.md`

**Interfaces:**
- Consumes: tüm uygulama
- Produces: çalışan, belgelenmiş uygulama

- [ ] **Step 1: Ön koşulları kur ve doğrula**

```bash
winget install Gyan.FFmpeg          # Windows; terminali yeniden aç
npx hyperframes doctor
npx hyperframes skills
claude --version                    # giriş yapılmış olmalı
npm run setup
npm start
```

Expected: `http://localhost:4317` → "Ortam hazır ✓" (anahtar girilene kadar yalnız ElevenLabs maddesi eksik görünür).

- [ ] **Step 2: Gerçek uçtan uca deneme**

1. Kendi ElevenLabs anahtarını gir → sesler listelenir → bir sesle "Seçili dilde dene" Türkçe örneği çalar.
2. Proje: `<repo>/vendor/brag/examples/horse-tinder` (tam yol), boyut **720×1080**, dil **Türkçe**, ton Otomatik.
3. "Videoyu oluştur" → bitince kontrol et:
   - `ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 outputs/<id>/brag.mp4` → `720,1080`
   - Video Türkçe anlatımlı ve seçilen sesle konuşuyor.
   - `outputs/<id>/agent.log`, `prompt.txt`, `brag-overrides.md` içinde anahtar geçmiyor: `grep -r "<anahtarın son 6 karakteri>" outputs/<id>` → sonuç yok.

- [ ] **Step 3: İzin reddi varsa düzelt**

`outputs/<id>/agent.log` içinde `İzin verilmeyen araç çağrıları:` satırı varsa, gerçekten gerekli olan komut kalıbını `ALLOWED_TOOLS`'a ekle, `npx vitest run tests/agent-runner.test.js` ile testi geçir ve Step 2'yi tekrarla. Ajan Kokoro kullandıysa ya da yanlış boyutta render ettiyse (iş "Hata" olur), `agent/brag-overrides.md`'deki ilgili kuralı daha açık yaz, `npx vitest run tests/job-config.test.js` geçsin, Step 2'yi tekrarla.

- [ ] **Step 4: README'yi güncelle**

`README.md` en üstteki `> **Durum:**` bloğunu sil; "Kurulum" ve "Kullanım" bölümlerinin Step 1–2'de gerçekten yapılanla birebir aynı olduğunu doğrula.

- [ ] **Step 5: Tüm testler ve commit**

Run: `npm test`
Expected: PASS

```bash
git add README.md server/agent-runner.js agent/brag-overrides.md
git commit -m "docs: finalize README after end-to-end smoke test"
```
