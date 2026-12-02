import crypto from 'node:crypto';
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
      // same provenance file the real ElevenLabs tool writes
      const sha256 = crypto.createHash('sha256').update(fs.readFileSync(wav)).digest('hex');
      fs.writeFileSync(path.join(assets, 'voiceover.elevenlabs.json'), JSON.stringify({ voiceId: job.voiceId, sha256, durationSec: 12 }));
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
