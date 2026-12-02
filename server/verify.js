import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { runCommand } from './health.js';

const DELIVERABLES = ['brag.mp4', 'brag.jpg', 'share-copy.txt', 'brag-plan.md'];

// tools/tts-elevenlabs.mjs writes voiceover.elevenlabs.json next to the wav; a Kokoro (or any other) wav has no match.
function checkProvenance(wavPath, voiceId, readFile) {
  let provenance;
  try {
    provenance = JSON.parse(String(readFile(path.join(path.dirname(wavPath), 'voiceover.elevenlabs.json'))));
  } catch {
    return ['Seslendirme ElevenLabs aracıyla üretilmemiş (voiceover.elevenlabs.json yok); ajan başka bir ses kullanmış olabilir.'];
  }
  const sha256 = crypto.createHash('sha256').update(readFile(wavPath)).digest('hex');
  if (provenance.sha256 !== sha256) {
    return ['voiceover.wav ElevenLabs aracından sonra değiştirilmiş; video seçilen sesle anlatılmamış olabilir.'];
  }
  if (voiceId && provenance.voiceId !== voiceId) return [`Seslendirme farklı bir sesle yapılmış (${provenance.voiceId}).`];
  return [];
}

export async function verifyOutput(
  outputDir,
  { width, height, voiceId },
  { run = runCommand, exists = fs.existsSync, readFile = fs.readFileSync } = {},
) {
  const mp4 = path.join(outputDir, 'brag.mp4');
  if (!exists(mp4)) return { ok: false, errors: ['brag.mp4 oluşmadı.'], info: null };

  const errors = [];
  const wavPath = path.join(outputDir, 'composition', 'assets', 'voiceover.wav');
  if (!exists(wavPath)) {
    errors.push('ElevenLabs seslendirmesi (composition/assets/voiceover.wav) bulunamadı.');
  } else {
    errors.push(...checkProvenance(wavPath, voiceId, readFile));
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
