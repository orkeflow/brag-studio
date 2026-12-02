# Brag Studio

> **Durum:** Bu repo şu an **tasarım + uygulama planı + ajan prompt'u** içeriyor; kod henüz yok. Uygulamayı üretmek için [`PROMPT.md`](PROMPT.md) içindeki prompt'u bu repoda Claude Code'a ver.

Yerel bir proje klasöründen, **kendi ElevenLabs sesinle** ve **istediğin video boyutunda** (ör. 720×1080) kısa bir tanıtım videosu üreten, yalnızca bilgisayarında (`localhost`) çalışan web arayüzü.

Videonun hikâyesini, storyboard'unu ve render'ını [latent-spaces/brag](https://github.com/latent-spaces/brag) skill'i ([Hyperframes](https://hyperframes.heygen.com/) ile) yapar; Brag Studio onu Claude Code CLI üzerinden çalıştırır, Kokoro yerine senin seçtiğin ElevenLabs sesini kullandırır ve videoyu tam istediğin boyutta render ettirir.

## Nasıl çalışır

1. **API anahtarı** — kendi ElevenLabs anahtarını girersin (yalnızca `data/settings.json` içinde, yerelde saklanır).
2. **Proje klasörü** — tanıtılacak projenin tam yolu.
3. **Seslendirmen** — ElevenLabs hesabındaki sesler listelenir; ▶ ile dinler, "Seçili dilde dene" ile kendi dilinde örnek duyarsın.
4. **Video boyutu** — 1920×1080, 1080×1920, 1080×1080, 1080×1350, 720×1080 ya da serbest G×Y.
5. **Dil, ton, süre, müzik/SFX** — anlatım dilini sen seçersin (TR, EN, DE, FR, ES, IT, PT, AR, RU, JA).
6. **Videoyu oluştur** — aşamaları ve ajan logunu canlı izlersin; sonunda video, poster, paylaşım metni ve plan indirilebilir.

```
Tarayıcı ──► Express (127.0.0.1:4317) ──► claude -p  ──► brag SKILL.md + brag-overrides.md
                │                              ├─► node tools/tts-elevenlabs.mjs  (ElevenLabs)
                └─ ElevenLabs ses listesi      └─► npx hyperframes check / render
                                                        └─► outputs/<id>/brag.mp4  (ffprobe ile doğrulanır)
```

## Gereksinimler

- Node.js 22+ ve Git
- FFmpeg + ffprobe — Windows: `winget install Gyan.FFmpeg`
- Claude Code CLI, giriş yapılmış (`claude`)
- Hyperframes CLI ve skill'leri — `npx hyperframes doctor`, `npx hyperframes skills`
- ElevenLabs hesabı ve API anahtarı (Text to Speech + Voices okuma izni)

## Kurulum

```bash
git clone https://github.com/orkeflow/brag-studio.git
cd brag-studio
npm install
npm run setup      # brag'i sabit commit'ten vendor/brag'e indirir
npm start          # http://localhost:4317
```

Token ya da kredi harcamadan arayüzü denemek için: `npm run mock` (sahte sesler + ffmpeg ile üretilen sahte video).

Ortam değişkenleri (isteğe bağlı): `PORT` (varsayılan 4317), `CLAUDE_BIN` (ör. `claude.exe` tam yolu), `CLAUDE_MODEL`.

## Maliyet ve gizlilik

- Her video, Claude Code kullanımından ve ElevenLabs kredisinden harcar.
- Anahtar yalnızca bu bilgisayarda durur; arayüze maskeli döner, loglarda `***` olarak görünür ve ajana sadece ortam değişkeniyle geçer.
- Sunucu yalnızca `127.0.0.1`'e bağlanır ve `localhost` dışından gelen istekleri reddeder.

## Dokümanlar

- Tasarım: [`docs/superpowers/specs/2026-12-02-brag-studio-design.md`](docs/superpowers/specs/2026-12-02-brag-studio-design.md)
- Uygulama planı: [`docs/superpowers/plans/2026-12-02-brag-studio.md`](docs/superpowers/plans/2026-12-02-brag-studio.md)
- Ajan prompt'u: [`PROMPT.md`](PROMPT.md)

## Teşekkür

- [latent-spaces/brag](https://github.com/latent-spaces/brag) (MIT) — video iş akışı, müzik ve SFX; bu repoya kopyalanmaz, `npm run setup` ile indirilir.
- [Hyperframes](https://hyperframes.heygen.com/) — kompozisyon ve render.
- [ElevenLabs](https://elevenlabs.io/) — seslendirme.
