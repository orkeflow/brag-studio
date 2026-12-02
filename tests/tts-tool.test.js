import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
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

  it('writes a provenance file binding the wav to the voice', async () => {
    const { args } = workspace();
    await runTts({ ...args, apiKey: 'KEY' }, fakeDeps().deps);
    const provenancePath = path.join(path.dirname(args.out), 'voiceover.elevenlabs.json');
    const provenance = JSON.parse(fs.readFileSync(provenancePath, 'utf8'));
    const expectedSha = crypto.createHash('sha256').update(fs.readFileSync(args.out)).digest('hex');
    expect(provenance).toEqual({ voiceId: 'voice00000001', sha256: expectedSha, durationSec: 3.21 });
  });

  it('CLI failure leaves tts-error.json next to job.json for the app to report', () => {
    const { dir, args } = workspace();
    const env = { ...process.env };
    delete env.ELEVENLABS_API_KEY;
    const r = spawnSync(process.execPath, [path.resolve('tools/tts-elevenlabs.mjs'), '--job', args.job, '--text-file', args.textFile, '--out', args.out], { env, encoding: 'utf8' });
    expect(r.status).toBe(1);
    const err = JSON.parse(fs.readFileSync(path.join(dir, 'tts-error.json'), 'utf8'));
    expect(err.message).toMatch(/ELEVENLABS_API_KEY/);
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
