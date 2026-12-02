import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  validateJobRequest, buildInvocation, toPosixPath, overridesVars, renderOverrides, buildAgentPrompt, isVoiceId,
} from '../server/job-config.js';

function projectDir() {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bs-job-')), 'Tanıtım video');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'index.html'), '<h1>Merhaba</h1>');
  return dir;
}

const validBody = dir => ({
  projectPath: dir, voiceId: 'voice00000001', voiceName: 'Deniz', language: 'tr',
  width: 720, height: 1080, tone: 'auto', toneNote: '', durationSec: null, music: true, sfx: true,
});

const JOB = {
  projectPath: 'C:\\Users\\x\\Desktop\\d\\Tanıtım video', voiceId: 'voice00000001', voiceName: 'Deniz',
  language: 'tr', languageLabel: 'Türkçe', width: 720, height: 1080, format: 'vertical',
  tone: 'auto', toneNote: '', durationSec: null, music: true, sfx: true,
};

describe('validateJobRequest', () => {
  it('accepts a Turkish path with spaces and derives the format', () => {
    const dir = projectDir();
    const r = validateJobRequest(validBody(dir));
    expect(r.ok).toBe(true);
    expect(r.job).toMatchObject({ projectPath: path.resolve(dir), format: 'vertical', languageLabel: 'Türkçe', music: true, sfx: true, durationSec: null });
  });

  it('collects every problem at once', () => {
    const r = validateJobRequest({ projectPath: 'goreli/yol', voiceId: 'x', language: 'xx', width: 721, height: 1080, tone: 'custom', toneNote: '', durationSec: 30 });
    expect(r.ok).toBe(false);
    expect(r.errors.length).toBeGreaterThanOrEqual(6);
  });

  it('keeps the custom tone note and treats missing music/sfx as on', () => {
    const body = { ...validBody(projectDir()), tone: 'custom', toneNote: '  2016 sahte Series A lansmanı ' };
    delete body.music;
    delete body.sfx;
    const r = validateJobRequest(body);
    expect(r.job.toneNote).toBe('2016 sahte Series A lansmanı');
    expect(r.job.music).toBe(true);
    expect(r.job.sfx).toBe(true);
  });

  it('refuses a project folder that contains Brag Studio itself (its data/ holds the API key)', () => {
    const dir = projectDir();
    const inside = validateJobRequest(validBody(dir), { appRoot: path.join(dir, 'brag-studio') });
    expect(inside.ok).toBe(false);
    expect(inside.errors.join(' ')).toMatch(/Brag Studio/);
    expect(validateJobRequest(validBody(dir), { appRoot: dir }).ok).toBe(false);
    expect(validateJobRequest(validBody(dir), { appRoot: path.join(os.tmpdir(), 'bs-elsewhere', 'brag-studio') }).ok).toBe(true);
  });

  it('validates voice ids', () => {
    expect(isVoiceId('21m00Tcm4TlvDq8ikWAM')).toBe(true);
    expect(isVoiceId('../etc')).toBe(false);
  });
});

describe('buildInvocation', () => {
  it('maps job options to brag flags', () => {
    expect(buildInvocation({ ...JOB, tone: 'chaotic', durationSec: 20, music: false })).toBe('/brag --voice --format vertical --tone chaotic --duration 20 --no-music');
    expect(buildInvocation(JOB)).toBe('/brag --voice --format vertical');
    expect(buildInvocation({ ...JOB, tone: 'custom', toneNote: 'müze "sergisi"' })).toBe(`/brag --voice --format vertical --tone "müze 'sergisi'"`);
  });
});

describe('overrides and prompt', () => {
  const outputDir = 'C:\\app\\outputs\\20261202-101500-ab12';
  const vars = overridesVars({ job: JOB, outputDir, toolsDir: 'C:\\app\\tools' });

  it('quotes forward-slash paths in the TTS command', () => {
    expect(toPosixPath('C:\\Users\\x\\Tanıtım video')).toBe('C:/Users/x/Tanıtım video');
    expect(vars.TTS_COMMAND).toBe(
      'node "C:/app/tools/tts-elevenlabs.mjs" --job "C:/app/outputs/20261202-101500-ab12/job.json" '
      + '--text-file "C:/app/outputs/20261202-101500-ab12/voiceover.txt" '
      + '--out "C:/app/outputs/20261202-101500-ab12/composition/assets/voiceover.wav"',
    );
  });

  it('renders the real template with no placeholders left', () => {
    const template = fs.readFileSync(path.resolve('agent/brag-overrides.md'), 'utf8');
    const text = renderOverrides(template, vars);
    expect(text).not.toMatch(/\{\{/);
    expect(text).toContain('720x1080');
    expect(text).toContain('Türkçe (tr)');
    expect(text).toContain(vars.TTS_COMMAND);
  });

  it('throws on an unknown placeholder', () => {
    expect(() => renderOverrides('{{NOPE}}', vars)).toThrow(/NOPE/);
  });

  it('builds a prompt with every path, the size and the language', () => {
    const prompt = buildAgentPrompt({ job: JOB, outputDir, bragSkill: 'C:\\app\\vendor\\brag\\skills\\brag', overridesPath: `${outputDir}\\brag-overrides.md` });
    expect(prompt).toContain('C:/app/vendor/brag/skills/brag/SKILL.md');
    expect(prompt).toContain('C:/app/outputs/20261202-101500-ab12/brag-overrides.md');
    expect(prompt).toContain('C:/Users/x/Desktop/d/Tanıtım video');
    expect(prompt).toContain('720x1080');
    expect(prompt).toContain('Türkçe (tr)');
    expect(prompt).toContain('/brag --voice --format vertical');
  });

  it('tells the headless agent to ignore interactive session-start workflows', () => {
    const prompt = buildAgentPrompt({ job: JOB, outputDir, bragSkill: 'C:\\app\\vendor\\brag\\skills\\brag', overridesPath: `${outputDir}\\brag-overrides.md` });
    expect(prompt).toMatch(/brainstorm/i);
    expect(prompt).toMatch(/pre-approved/i);
  });
});
