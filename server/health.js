import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import spawn from 'cross-spawn';

export function runCommand(cmd, args, { timeoutMs = 60_000, cwd } = {}) {
  return new Promise(resolve => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer = null;
    const finish = ok => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok, stdout: stdout.trim(), stderr: stderr.trim(), output: `${stdout}${stderr}`.trim() });
    };
    let child;
    try {
      child = spawn(cmd, args, { cwd, windowsHide: true });
    } catch (e) {
      stderr = e.message;
      finish(false);
      return;
    }
    timer = setTimeout(() => {
      stderr += '\nzaman aşımı';
      child.kill();
      finish(false);
    }, timeoutMs);
    child.stdout?.on('data', d => (stdout += d));
    child.stderr?.on('data', d => (stderr += d));
    child.on('error', e => {
      stderr += e.message;
      finish(false);
    });
    child.on('close', code => finish(code === 0));
  });
}

const firstLine = s => String(s ?? '').split(/\r?\n/)[0];

export function nodeCheck(nodeVersion) {
  const major = Number(String(nodeVersion).split('.')[0]);
  return {
    id: 'node',
    label: 'Node.js 22+',
    ok: major >= 22,
    detail: `v${nodeVersion}`,
    fix: 'https://nodejs.org adresinden Node.js 22 veya üstünü kur.',
  };
}

async function ffmpegCheck(run) {
  const [ffmpeg, ffprobe] = await Promise.all([run('ffmpeg', ['-version']), run('ffprobe', ['-version'])]);
  const ok = ffmpeg.ok && ffprobe.ok;
  return {
    id: 'ffmpeg',
    label: 'FFmpeg + ffprobe',
    ok,
    detail: ok ? firstLine(ffmpeg.stdout) : 'PATH üzerinde bulunamadı',
    fix: 'winget install Gyan.FFmpeg  (sonra terminali yeniden aç)',
  };
}

export async function checkTools({
  run = runCommand,
  exists = fs.existsSync,
  nodeVersion = process.versions.node,
  home = os.homedir(),
  bragSkill,
  claudeBin = 'claude',
} = {}) {
  const [ffmpeg, hyperframes, claude] = await Promise.all([
    ffmpegCheck(run),
    run('npx', ['--yes', 'hyperframes', '--version'], { timeoutMs: 180_000 }),
    run(claudeBin, ['--version']),
  ]);
  const skillFiles = [
    path.join(home, '.claude', 'skills', 'hyperframes-core', 'SKILL.md'),
    path.join(home, '.agents', 'skills', 'hyperframes-core', 'SKILL.md'),
  ];
  const hasSkills = skillFiles.some(p => exists(p));
  return [
    nodeCheck(nodeVersion),
    ffmpeg,
    {
      id: 'hyperframes',
      label: 'Hyperframes CLI',
      ok: hyperframes.ok,
      detail: hyperframes.ok ? firstLine(hyperframes.stdout) : 'çalıştırılamadı',
      fix: 'npx hyperframes doctor',
    },
    {
      id: 'claude',
      label: 'Claude Code CLI',
      ok: claude.ok,
      detail: claude.ok ? firstLine(claude.stdout) : 'bulunamadı',
      fix: 'npm install -g @anthropic-ai/claude-code  ardından  claude  komutuyla giriş yap',
    },
    {
      id: 'brag',
      label: 'brag skill (vendor/brag)',
      ok: exists(path.join(bragSkill, 'SKILL.md')),
      detail: bragSkill,
      fix: 'npm run setup',
    },
    {
      id: 'hyperframes-skills',
      label: 'Hyperframes skill’leri',
      ok: hasSkills,
      detail: hasSkills ? 'kurulu' : 'bulunamadı',
      fix: 'npx hyperframes skills',
    },
  ];
}

export async function checkMockTools({ run = runCommand, nodeVersion = process.versions.node } = {}) {
  return [nodeCheck(nodeVersion), await ffmpegCheck(run)];
}
