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
