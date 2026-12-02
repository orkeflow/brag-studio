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
