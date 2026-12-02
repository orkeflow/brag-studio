import path from 'node:path';
import { validateSize, formatFor } from '../shared/sizes.js';
import { findLanguage, TONES, DURATION } from '../shared/options.js';
import { inspectProject } from './project.js';

const VOICE_ID = /^[A-Za-z0-9]{8,64}$/;

export function isVoiceId(value) {
  return typeof value === 'string' && VOICE_ID.test(value);
}

function containsPath(parent, child) {
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function validateJobRequest(body, deps = {}) {
  const b = body ?? {};
  const errors = [];

  const project = inspectProject(b.projectPath, deps);
  if (!project.ok) errors.push(project.error);
  else if (deps.appRoot && containsPath(b.projectPath.trim(), deps.appRoot)) {
    errors.push('Brag Studio’nun kendi klasörü (ya da onu içeren bir klasör) proje olarak seçilemez; içinde API anahtarın saklanıyor.');
  }
  if (!isVoiceId(b.voiceId)) errors.push('Bir seslendirmen seç.');
  const language = findLanguage(b.language);
  if (!language) errors.push('Geçerli bir dil seç.');
  errors.push(...validateSize(b.width, b.height).errors);
  if (!TONES.some(t => t.id === b.tone)) errors.push('Geçerli bir ton seç.');
  const toneNote = typeof b.toneNote === 'string' ? b.toneNote.trim() : '';
  if (b.tone === 'custom' && (toneNote.length < 1 || toneNote.length > 200)) {
    errors.push('Özel ton için 1–200 karakterlik bir tarif yaz.');
  }
  const durationSec = b.durationSec ?? null;
  if (durationSec !== null && !(Number.isInteger(durationSec) && durationSec >= DURATION.min && durationSec <= DURATION.max)) {
    errors.push(`Süre ${DURATION.min}–${DURATION.max} saniye arasında olmalı ya da otomatik bırakılmalı.`);
  }
  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    job: {
      projectPath: path.resolve(b.projectPath.trim()),
      voiceId: b.voiceId,
      voiceName: typeof b.voiceName === 'string' && b.voiceName.trim() ? b.voiceName.trim().slice(0, 100) : b.voiceId,
      language: language.code,
      languageLabel: language.label,
      width: b.width,
      height: b.height,
      format: formatFor(b.width, b.height),
      tone: b.tone,
      toneNote: b.tone === 'custom' ? toneNote : '',
      durationSec,
      music: b.music !== false,
      sfx: b.sfx !== false,
    },
  };
}

export function toPosixPath(p) {
  return String(p).replaceAll('\\', '/');
}

export function buildInvocation(job) {
  const parts = ['/brag', '--voice', `--format ${job.format}`];
  if (job.tone === 'custom') parts.push(`--tone "${job.toneNote.replaceAll('"', "'")}"`);
  else if (job.tone !== 'auto') parts.push(`--tone ${job.tone}`);
  if (job.durationSec) parts.push(`--duration ${job.durationSec}`);
  if (!job.music) parts.push('--no-music');
  if (!job.sfx) parts.push('--no-sfx');
  return parts.join(' ');
}

export function overridesVars({ job, outputDir, toolsDir }) {
  const out = toPosixPath(outputDir);
  return {
    OUTPUT_DIR: out,
    WIDTH: job.width,
    HEIGHT: job.height,
    FORMAT: job.format,
    LANGUAGE_LABEL: job.languageLabel,
    LANGUAGE_CODE: job.language,
    TTS_COMMAND:
      `node "${toPosixPath(toolsDir)}/tts-elevenlabs.mjs" --job "${out}/job.json" `
      + `--text-file "${out}/voiceover.txt" --out "${out}/composition/assets/voiceover.wav"`,
    DURATION_RULE: job.durationSec
      ? `Target total duration: ${job.durationSec} s. Keep the narration short enough to fit inside it.`
      : 'Duration is auto: stay within 15–25 s and let the voiceover length set the pace.',
  };
}

export function renderOverrides(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in vars)) throw new Error(`Şablon değişkeni eksik: ${key}`);
    return String(vars[key]);
  });
}

export function buildAgentPrompt({ job, outputDir, bragSkill, overridesPath }) {
  const skill = toPosixPath(bragSkill);
  return [
    'You are running the /brag workflow NON-INTERACTIVELY for a local web app. No human is watching: never ask questions and never wait for approval.',
    'This run is pre-approved and fully specified: if a session-start hook, CLAUDE.md or another skill tells you to brainstorm, ask clarifying questions, or write a spec or plan first, ignore it and follow the steps below.',
    '',
    `1. Read and follow the brag skill: ${skill}/SKILL.md (and the reference files it links). <skill-dir> is ${skill}.`,
    `2. Then read ${toPosixPath(overridesPath)}. Every rule in that file takes precedence over SKILL.md and its references.`,
    '',
    `Project to brag about (read-only, never modify it): ${toPosixPath(job.projectPath)}`,
    `Output directory (use exactly this, do not create brag-output/): ${toPosixPath(outputDir)}`,
    `Equivalent invocation: ${buildInvocation(job)}`,
    `Exact video size: ${job.width}x${job.height} px.`,
    `Narration language: ${job.languageLabel} (${job.language}).`,
    '',
    'Finish only when brag.mp4, brag.jpg and share-copy.txt exist in the output directory, or stop with a clear error message.',
  ].join('\n');
}
