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
