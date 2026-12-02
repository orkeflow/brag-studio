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
