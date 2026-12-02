# Uygulama prompt'u (Claude Code)

**Kullanım:** Repoyu klonla, klasörüne gir, `claude` komutunu çalıştır ve aşağıdaki bloğu olduğu gibi yapıştır.

```bash
git clone https://github.com/orkeflow/brag-studio.git
cd brag-studio
claude
```

---

```markdown
## Objective
Bu repodaki uygulama planını baştan sona uygula: kullanıcının kendi ElevenLabs API anahtarı ve seçtiği sesle, yerel bir proje klasöründen, seçilen tam boyutta (ör. 720×1080) brag tanıtım videosu üreten ve yalnızca localhost'ta çalışan "Brag Studio" web uygulamasını kur.

## Context (carry forward — bu kararlar kesin, yeniden tartışma)
- Tasarım: `docs/superpowers/specs/2026-12-02-brag-studio-design.md`
- Uygulama planı (12 görev, her biri test + kod + commit): `docs/superpowers/plans/2026-12-02-brag-studio.md`
- Repoda şu an yalnızca dokümanlar var: README.md, PROMPT.md, .gitignore, docs/. Kod yok.
- Kesin kararlar: kaynak = yerel proje klasörü yolu; ajan = Claude Code CLI (`claude -p`, headless); anlatım dilini kullanıcı seçer; ElevenLabs anahtarını kullanıcı arayüzden girer ve anahtar yalnızca `data/settings.json`'da durur; brag (latent-spaces/brag) sabit commit `06379432a9243c951dfcc051153be18d2d261044` ile `vendor/brag`'e indirilir ve DEĞİŞTİRİLMEZ; ElevenLabs entegrasyonu `agent/brag-overrides.md` + `tools/tts-elevenlabs.mjs` ile yapılır.
- Stack: Node 22+ ESM, Express 5, cross-spawn, tree-kill, vitest, supertest; tarayıcıda build'siz vanilla ES modules.
- Birincil platform Windows (yollarda boşluk ve Türkçe karakter olabilir: `…\Tanıtım video`).

## Target State
- Plandaki Task 1–11'in tüm adımları tamamlanmış ve her görev kendi commit'iyle kaydedilmiş.
- `npm test` tamamen yeşil (ffmpeg yoksa yalnızca mock-agent testi atlanabilir).
- `npm run mock` ile `http://localhost:4317` açılıyor ve plandaki Task 11 Step 10 kontrol listesinin 7 maddesi de geçiyor.
- Task 12'ye gelindiğinde DUR ve kullanıcıya gerçek duman testi için yapması gerekenleri listele (aşağıdaki Action Boundaries).

## Scope
- Yalnızca bu repo kökü içinde çalış: `package.json`, `scripts/`, `shared/`, `server/`, `tools/`, `agent/`, `public/`, `tests/`, `README.md`.
- DOKUNMA: `docs/` (spec ve plan salt okunur; plana aykırı bir durum görürsen kodu değil, bulguyu raporla), `vendor/brag/` içindeki dosyalar, `data/settings.json`, repo dışındaki her şey.

## Constraints
- Planı görev sırasıyla ve plandaki kodla uygula. Her görevde: testi yaz → başarısız olduğunu gör → kodu yaz → geçtiğini gör → commit. Plandaki dosya adlarını, fonksiyon imzalarını ve Türkçe mesajları birebir koru; görevler arası arayüzler (her görevin "Interfaces" bloğu) buna bağlı.
- Yalnızca planda istenen değişiklikleri yap. Planda olmayan özellik, soyutlama, bağımlılık ya da dosya ekleme.
- Bağımlılıklar yalnızca plandakiler: express@^5.1.0, cross-spawn@^7.0.6, tree-kill@^1.2.2, vitest@^3.2.4, supertest@^7.1.4.
- Plandaki bir kod parçası gerçek ortamda çalışmıyorsa (ör. bir kütüphane sürüm farkı) en küçük düzeltmeyi yap, testi geçir ve özet raporda "plandan sapma" olarak dosya:satır ile belirt.
- Sunucu yalnızca 127.0.0.1'e bağlanır; ElevenLabs anahtarı hiçbir log, prompt, iş dosyası ya da HTTP yanıtında açık metin olarak yer almaz.
- Commit mesajları plandakilerle aynı olsun. Commit'leri yerel tut; push etme.
- superpowers:subagent-driven-development skill'i varsa onunla, yoksa superpowers:executing-plans ile, ikisi de yoksa planı görev görev kendin uygula.

## Acceptance Criteria
- [ ] `npm run setup` sonrası `vendor/brag/skills/brag/SKILL.md` var ve HEAD = `06379432a9243c951dfcc051153be18d2d261044`
- [ ] `npm test` çıktısı: 0 başarısız test
- [ ] `git log --oneline` plandaki 11 görev commit'ini sırayla gösteriyor (Task 1–11)
- [ ] `npm run mock` → tarayıcıda 720×1080 mock video üretiliyor, oynatılıyor ve indirme bağlantıları çıkıyor
- [ ] `curl -s -H "Host: evil.example" http://127.0.0.1:4317/api/health` → HTTP 403
- [ ] `git grep -n "sk_" -- server public tools agent` yalnızca test sabitlerini ve placeholder metni gösteriyor (gerçek anahtar yok)

## Action Boundaries
- Serbestçe yapabilirsin: repo içinde dosya okuma/yazma, `npm install`, `npm run setup`, `npm test`, `npx vitest`, `npm run mock`, yerel `git add` / `git commit`.
- Durup bana sor:
  - plan dışında bir bağımlılık eklemeden, herhangi bir dosyayı silmeden ya da `docs/` altındaki bir dosyayı değiştirmeden önce;
  - `git push`, GitHub'da issue/PR açma ya da başka bir dış yazma işleminden önce;
  - gerçek `claude -p` ajanını ya da ElevenLabs API'sini çağıracak herhangi bir çalıştırmadan önce (Task 12; kullanıcının Claude kullanımını ve ElevenLabs kredisini harcar).
- ElevenLabs API anahtarını sohbete yapıştırmamı ASLA isteme. Gerçek testte anahtarı ben arayüzdeki 1. adıma kendim gireceğim.
- Durma koşulu: aynı test iki farklı düzeltme denemesinden sonra hâlâ başarısızsa dur ve hata çıktısını, denediklerini ve şüphelendiğin nedeni raporla. Döngüye girme.
- Ortamda FFmpeg yoksa `winget install Gyan.FFmpeg` komutunu bana öner; kendin kurmaya çalışma.

## Progress Evidence
- Her görev bitince tek satır yaz: `✅ Task N — <commit hash> — <kaç test geçti>`. Bu satırı yalnızca gerçek `vitest` ve `git commit` çıktısına dayanarak yaz.
- Sonda kısa bir rapor ver: tamamlanan görevler, `npm test` özeti, plandan sapmalar (dosya:satır + neden), ve Task 12 için benim yapmam gereken adımlar (FFmpeg / `npx hyperframes skills` / `claude` girişi / arayüzde anahtar girme / `vendor/brag/examples/horse-tinder` ile 720×1080 Türkçe deneme).

## Session Strategy
New session. Planın kendisi tüm bağlamı taşıyor; önce spec'i ve planı baştan sona oku, sonra Task 1'den başla.
```

> Bu prompt gerçek sistem erişimi olan bir ajan içindir. Yapıştırmadan önce kapsam sınırlarını, yasaklı eylemleri ve durma koşullarını gözden geçir; komutu repo kökünde çalıştırdığından emin ol.
