# Brag Studio — Tasarım (Spec)

**Tarih:** 2026-12-02
**Durum:** Onaylandı (yaklaşım A + "kullanıcı kendi ElevenLabs API anahtarını girer")

## 1. Amaç

Kullanıcının bilgisayarında (localhost) çalışan bir web arayüzü. Kullanıcı:

1. Kendi **ElevenLabs API anahtarını** arayüzden girer,
2. Tanıtımı yapılacak **yerel proje klasörünü** seçer,
3. ElevenLabs hesabındaki seslerden bir **seslendirmen** seçer (dinleyerek),
4. **Video boyutunu** seçer (hazır ayarlar ya da serbest, ör. **720×1080**),
5. Dil, ton, süre, müzik/SFX ayarlarını yapar,
6. "Videoyu oluştur" der ve ilerlemeyi canlı izler; sonunda videoyu oynatıp indirir.

Video üretimini [latent-spaces/brag](https://github.com/latent-spaces/brag) skill'i yapar; brag'i Claude Code CLI çalıştırır, render'ı Hyperframes yapar.

## 2. Başarı kriterleri

- `npm run setup && npm start` sonrası `http://localhost:4317` açılır, eksik ön koşullar kurulum komutlarıyla listelenir.
- Geçerli bir anahtar girildiğinde kullanıcının ElevenLabs sesleri listelenir; ▶ ile örnek dinlenir.
- 720×1080, Türkçe, seçilen sesle bir iş başlatıldığında çıktı: `outputs/<id>/brag.mp4` **tam 720×1080**, ses akışı var, anlatım seçilen ElevenLabs sesiyle, süresi 15–25 sn civarı; ayrıca `brag.jpg`, `share-copy.txt`, `brag-plan.md`.
- API anahtarı hiçbir log, prompt, iş dosyası ya da HTTP yanıtında açık metin olarak görünmez.
- `npm test` yeşil; `npm run mock` ile arayüz token/kredi harcamadan uçtan uca denenebilir.

## 3. Alınan kararlar

| Konu | Karar |
|---|---|
| Kaynak | Yerel **proje klasörü yolu** (brag'in doğal çalışma şekli) |
| Ajan | **Claude Code CLI** (`claude -p`, headless). Kullanıcının mevcut Claude girişi kullanılır, ayrı Anthropic API anahtarı gerekmez |
| Dil | **Kullanıcı seçer** (TR, EN, DE, FR, ES, IT, PT, AR, RU, JA) |
| ElevenLabs anahtarı | **Kullanıcının kendi anahtarı**, arayüzden girilir, sadece yerelde `data/settings.json` içinde saklanır |
| Entegrasyon | **Yaklaşım A:** brag değiştirilmez (sabit commit'te `vendor/brag`), her iş için `brag-overrides.md` + `tools/tts-elevenlabs.mjs` |
| Teknoloji | Node 22+, Express 5, build adımı olmayan vanilla JS (ES modules) |

### Kapsam dışı (YAGNI)

URL ya da serbest metinden video, aynı anda birden fazla render, bulut render, kelime zamanlamalı altyazı, ses klonlama, anlatım metnini render öncesi düzenleme (yaklaşım B), çok kullanıcılı kullanım ve kimlik doğrulama.

## 4. Mimari

```
Tarayıcı (public/, Türkçe UI)
   │  fetch + SSE (yalnızca localhost)
   ▼
Express sunucu (server/)
   ├─ settings.js      → data/settings.json (ElevenLabs anahtarı)
   ├─ elevenlabs.js    → api.elevenlabs.io (ses listesi, TTS)
   ├─ health.js        → node / ffmpeg / hyperframes / claude / brag / hyperframes skill kontrolleri
   ├─ jobs.js          → tek iş + kuyruk, status.json, agent.log, olay yayını
   └─ run-job.js       → overrides + prompt yazar, claude -p başlatır, stream-json'u ayrıştırır, sonucu doğrular
            │ spawn (cwd = outputs/<id>, env: ELEVENLABS_API_KEY)
            ▼
       claude -p  ──okur──▶ vendor/brag/skills/brag/SKILL.md + outputs/<id>/brag-overrides.md
            │ Bash
            ├─ node tools/tts-elevenlabs.mjs  → composition/assets/voiceover.wav
            └─ npx hyperframes check / render → outputs/<id>/brag.mp4
```

### Dosya yapısı

```
brag-studio/
  package.json  .gitignore  README.md  PROMPT.md
  scripts/setup.mjs            brag'i sabit commit'ten vendor/brag'e indirir
  shared/                      tarayıcı + sunucu ortak (ES modules)
    sizes.js                   hazır boyutlar, doğrulama, format eşleme, oran etiketi
    options.js                 diller (+ örnek cümle), tonlar, süre sınırları
    stages.js                  aşama listesi, sıralama, advance()
  server/
    index.js  app.js  paths.js
    settings.js  elevenlabs.js  health.js  project.js
    job-config.js              istek doğrulama, overrides değişkenleri, ajan prompt'u
    stream.js                  stream-json ayrıştırma, aşama tespiti
    agent-runner.js            claude argümanları, spawn, zaman aşımı, iptal
    verify.js                  ffprobe ile çıktı doğrulama
    jobs.js  run-job.js  mock-agent.js
  agent/brag-overrides.md      override şablonu ({{DEĞİŞKEN}})
  tools/tts-elevenlabs.mjs     ajanın çağırdığı TTS komutu
  public/  index.html  styles.css  js/{main,api,voices}.js
  tests/                       vitest
  vendor/brag/   (gitignore)   data/ (gitignore)   outputs/ (gitignore)
```

## 5. Ekran (tek sayfa, Türkçe)

1. **Ortam şeridi:** başarısız kontroller + düzeltme komutu (ör. `winget install Gyan.FFmpeg`), "Tekrar kontrol et".
2. **ElevenLabs API anahtarı:** şifre alanı + Kaydet/Sil. Kayıtlıysa maskeli gösterim (`sk_…a1b2`). Kaydetmeden önce sunucu anahtarı ElevenLabs'e karşı doğrular.
3. **Proje klasörü:** mutlak yol + "Doğrula" (bulunan dosyalar: index.html, package.json, README.md, src, app, pages, public; hiçbiri yoksa uyarı). Son yol tarayıcıda hatırlanır.
4. **Seslendirmen:** ses kartları (isim, cinsiyet · yaş · aksan · kullanım), arama + cinsiyet filtresi, "▶ Örnek" (`preview_url`), "Seçili dilde dene" (kısa örnek cümle sentezlenir, `data/samples/` içinde önbelleğe alınır).
5. **Video boyutu:** hazır çipler — Yatay 16:9 1920×1080, Dikey 9:16 1080×1920, Kare 1:1 1080×1080, Portre 4:5 1080×1350, **Portre 2:3 720×1080** — + serbest genişlik/yükseklik + canlı oran önizlemesi.
6. **Dil, ton, süre:** dil seçici; ton (Otomatik, 7 brag hazır ayarı, Özel + 200 karakterlik tarif); süre (Otomatik 15–25 sn ya da 15/18/20/22/25); Müzik ve SFX onay kutuları.
7. **Videoyu oluştur:** ortam hazır değilse, ses seçilmemişse ya da boyut geçersizse pasif.
8. **İlerleme paneli:** aşamalar (Proje inceleniyor → Plan ve storyboard → Seslendirme → Kompozisyon → Kontrol → Render → Doğrulama → Tamamlandı), canlı log, İptal.
9. **Sonuç:** seçilen orana göre boyutlanan video oynatıcı, indirme bağlantıları (mp4, poster, paylaşım metni, plan).
10. **Geçmiş:** önceki işler (tarih, ses, boyut, durum); tıklanınca açılır.

## 6. HTTP API

| Yöntem | Yol | Açıklama |
|---|---|---|
| GET | `/api/health[?refresh=1]` | `{checks:[{id,label,ok,detail,fix}], canRun}`; araç kontrolleri 60 sn önbellekli, anahtar kontrolü canlı |
| GET | `/api/settings` | `{elevenLabs:{configured, masked}}` |
| PUT | `/api/settings/elevenlabs-key` | `{apiKey}` → ElevenLabs'e karşı doğrula → kaydet |
| DELETE | `/api/settings/elevenlabs-key` | anahtarı sil |
| GET | `/api/voices[?refresh=1]` | normalize edilmiş ses listesi (10 dk önbellek) |
| POST | `/api/voices/:voiceId/sample` | `{language}` → `audio/mpeg` |
| POST | `/api/project/inspect` | `{projectPath}` → `{ok, name, found[], warning}` |
| GET | `/api/jobs` | iş listesi (yeni → eski) |
| POST | `/api/jobs` | iş oluştur → 201; geçersizse 400 `{error, details[]}`; ortam hazır değilse 409 |
| GET | `/api/jobs/:id` | iş durumu |
| GET | `/api/jobs/:id/events` | SSE: ilk `state` (iş + son loglar), sonra `state` / `log` |
| POST | `/api/jobs/:id/cancel` | sıradaysa çıkar, çalışıyorsa süreç ağacını öldür |
| GET | `/outputs/<id>/<dosya>` | çıktı dosyaları |

Hata gövdesi her zaman `{ "error": "<Türkçe mesaj>" }` (+ doğrulamada `details`).

## 7. İş isteği ve doğrulama

```json
{ "projectPath": "C:\\projeler\\uygulamam", "voiceId": "21m00Tcm4TlvDq8ikWAM", "voiceName": "Rachel",
  "language": "tr", "width": 720, "height": 1080, "tone": "auto", "toneNote": "",
  "durationSec": null, "music": true, "sfx": true }
```

- `projectPath`: mutlak, var olan bir klasör (boşluk ve Türkçe karakter desteklenir).
- `voiceId`: `^[A-Za-z0-9]{8,64}$`.
- `language`: listedeki kodlardan biri.
- `width`/`height`: tam sayı, **çift**, 240–3840, toplam piksel ≤ 3840×2160.
- `tone`: `auto | default | polished | yc-parody | chaotic | deadpan | cinematic | app-store | custom`; `custom` ise `toneNote` 1–200 karakter.
- `durationSec`: `null` (otomatik) ya da 15–25 arası tam sayı.
- `format` sunucuda türetilir: genişlik > yükseklik → `landscape`, yükseklik > genişlik → `vertical`, eşitse → `square`.

## 8. Ajan sözleşmesi

**Komut** (cwd = `outputs/<id>`, prompt stdin'den):

```
claude -p --output-format stream-json --verbose --permission-mode acceptEdits
  --allowedTools Read Write Edit Glob Grep TodoWrite Skill "Bash(npx hyperframes:*)" "Bash(npx --yes hyperframes:*)"
                 "Bash(ffmpeg:*)" "Bash(ffprobe:*)" "Bash(node:*)" "Bash(uv run:*)" "Bash(mkdir:*)" "Bash(cp:*)"
                 "Bash(ls:*)" "Bash(cd:*)" "Bash(cat:*)" "Bash(date:*)"
  --add-dir <projectPath> --add-dir <app>/vendor/brag --add-dir <app>/tools  [--model $CLAUDE_MODEL]
```

Ortam: `ELEVENLABS_API_KEY=<kullanıcının anahtarı>` (yalnızca çocuk sürece).

**Prompt** brag SKILL.md yolunu, override dosyası yolunu, proje yolunu, çıktı klasörünü, eşdeğer çağrıyı (`/brag --voice --format vertical --tone … [--duration N] [--no-music] [--no-sfx]`), tam boyutu ve anlatım dilini verir; "soru sorma, onay bekleme" der.

**Override kuralları** (`agent/brag-overrides.md`, SKILL.md'ye göre önceliklidir):

1. Etkileşimsiz: soru yok, `hyperframes preview` yok, HeyGen/auth ön kontrolü yok; `check` geçince `render --quality high`.
2. `<output-dir>` = `outputs/<id>`; proje klasörüne asla yazılmaz; `job.json` düzenlenmez.
3. Tuval tam `{{WIDTH}}x{{HEIGHT}}`: kök kompozisyonda `data-width`/`data-height`; render sonrası `ffprobe` ile doğrula, tutmuyorsa düzelt ve yeniden render et.
4. Ses yalnızca ElevenLabs: anlatım seçilen dilde yazılır, `voiceover.txt`'ye kaydedilir, **yalnızca** `node tools/tts-elevenlabs.mjs --job … --text-file … --out composition/assets/voiceover.wav` ile üretilir (Kokoro / `npx hyperframes tts` yasak). Çıktıdaki `durationSec`'e göre sahne süreleri esnetilir. Komut başarısızsa çalışma durur.
5. Ekrandaki yeni metinler ve `share-copy.txt` seçilen dilde; projeden alıntılanan kopya aynen kalır.
6. Anahtar asla yazdırılmaz ya da dosyaya yazılmaz.

## 9. ElevenLabs entegrasyonu

- **Ses listesi:** `GET https://api.elevenlabs.io/v2/voices?page_size=100[&next_page_token=…]`, `has_more` bitene kadar (en çok 5 sayfa). Normalize: `{voiceId, name, category, gender, age, accent, useCase, description, previewUrl, languages[]}` (`labels.*`, `verified_languages[].language`).
- **Anahtar doğrulama:** `GET /v2/voices?page_size=1` başarılıysa geçerli.
- **TTS:** `POST /v1/text-to-speech/{voice_id}?output_format=mp3_44100_128`, gövde `{text, model_id: "eleven_multilingual_v2"}`, başlık `xi-api-key`. mp3 → wav (ffmpeg, 44.1 kHz stereo), süre ffprobe ile.
- **Hata mesajları:** 401 → "anahtar geçersiz ya da yetkisi yok", 429 → "kota/oran sınırı", 404 → "ses bulunamadı", ağ hatası → "ElevenLabs'e ulaşılamadı".
- Metin sınırı: anlatım 1–5000 karakter.

## 10. İş yaşam döngüsü

- Durumlar: `queued → running → done | failed | canceled`. Aynı anda tek iş; diğerleri sırada (`queuePosition`).
- Aşamalar (monoton ilerler): `inspect, plan, voice, compose, check, render, verify, done`.
  - Dosya işaretleri (1 sn yoklama): `brag-plan.md` → plan, `composition/assets/voiceover.wav` → voice, `composition/index.html` → compose, `brag.mp4` → render.
  - Komut işaretleri (stream-json'daki Bash komutları): `tts-elevenlabs.mjs` → voice, `hyperframes check` → check, `hyperframes render` → render.
- Ajan bittikten sonra **sunucu doğrulaması** (`verify`): `brag.mp4` var, görüntü akışı tam G×Y, ses akışı var, süre 10–60 sn, `voiceover.wav` var. Ancak o zaman `done`.
- Her iş klasörü: `job.json` (yapılandırma, anahtarsız), `status.json`, `agent.log`, `prompt.txt`, `brag-overrides.md`, brag çıktıları.
- Sunucu yeniden başlarsa yarım kalan işler `failed` ("Sunucu yeniden başlatıldığı için iş yarıda kaldı.").
- Zaman aşımı 30 dk.

## 11. Hata yönetimi

| Durum | Davranış |
|---|---|
| Ön koşul eksik | Ortam şeridinde gösterilir; `POST /api/jobs` 409 |
| Anahtar geçersiz/kota | Türkçe mesaj (kaydetmede, ses listesinde, örnekte, işte) |
| Ajan sıfır dışı kodla çıktı | `failed`, `result` metninin ilk 600 karakteri, son loglar |
| İzin verilmeyen araç çağrısı | `permission_denials` loga yazılır |
| Zaman aşımı | süreç ağacı öldürülür, `failed` |
| Boyut/ses tutmuyor | `failed` + hangi kontrolün tutmadığı |
| İptal | süreç ağacı öldürülür (`tree-kill`, Windows'ta `taskkill /T /F`), `canceled` |
| Bozuk `settings.json` / `status.json` | boş kabul edilir / atlanır |

## 12. Güvenlik

- Sunucu yalnızca `127.0.0.1`'e bağlanır; `Host` başlığı `localhost` ya da `127.0.0.1` değilse 403 (DNS rebinding koruması).
- Anahtar yalnızca `data/settings.json`'da (gitignore), HTTP'de maskeli, loglarda `***` ile değiştirilir, ajana sadece ortam değişkeniyle geçer.
- Ajan izinleri `--allowedTools` listesiyle sınırlı (not: `node:*` izni ajana yerel kod çalıştırma imkânı verir — yerel tek kullanıcılı araç için kabul edilen risk).
- DOM'a kullanıcı/ElevenLabs verisi yalnızca `textContent` ile yazılır.

## 13. Test stratejisi

- **Birim (vitest):** boyut/format/oran, seçenekler, aşamalar, ayar deposu, ElevenLabs istemcisi (sahte fetch), TTS aracı (sahte bağımlılıklar), sağlık kontrolleri (sahte komut), istek doğrulama, prompt/override üretimi, stream-json ayrıştırma, ajan çalıştırıcı (gerçek Node alt süreç), doğrulama (sahte ffprobe), iş yöneticisi, iş çalıştırıcı, HTTP rotaları (supertest).
- **Mock modu:** `npm run mock` — sahte sesler + sahte ajan (ffmpeg ile seçilen boyutta gerçek bir mp4 üretir).
- **Gerçek duman testi:** `vendor/brag/examples/horse-tinder`, 720×1080, Türkçe, gerçek anahtar ve ses.

## 14. Ön koşullar

Node 22+, Git, FFmpeg (`winget install Gyan.FFmpeg`), Claude Code CLI (giriş yapılmış), Hyperframes CLI (`npx hyperframes doctor`) ve Hyperframes skill'leri (`npx hyperframes skills`), ElevenLabs hesabı ve API anahtarı (Text to Speech + Voices okuma izni).

## 15. Açık riskler

- Ajanın override'lara uymaması → sunucu doğrulaması yakalar; tekrarlarsa override metni sıkılaştırılır.
- `--allowedTools` listesi brag'in gerçekte kullandığı bir komutu dışarıda bırakabilir → `permission_denials` loglanır; duman testinde liste ayarlanır.
- Windows'ta `claude.cmd` + Türkçe karakterli yollar → `cross-spawn`, prompt stdin'den, Bash komutlarında `/` ayraçlı ve tırnaklı yollar; gerekirse `CLAUDE_BIN` ile `claude.exe` yolu verilir.
- Her video Claude kullanımı + ElevenLabs kredisi harcar.
