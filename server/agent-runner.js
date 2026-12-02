import readline from 'node:readline';
import spawn from 'cross-spawn';
import treeKill from 'tree-kill';

// brag + Hyperframes'in ihtiyaç duyduğu araçlar. Duman testinde `permission_denials` görülürse buraya ekle.
export const ALLOWED_TOOLS = [
  'Read', 'Write', 'Edit', 'Glob', 'Grep', 'TodoWrite', 'Skill',
  'Bash(npx hyperframes:*)', 'Bash(npx --yes hyperframes:*)',
  'Bash(ffmpeg:*)', 'Bash(ffprobe:*)', 'Bash(node:*)', 'Bash(uv run:*)',
  'Bash(mkdir:*)', 'Bash(cp:*)', 'Bash(mv:*)', 'Bash(ls:*)', 'Bash(cd:*)', 'Bash(cat:*)', 'Bash(date:*)',
];

// brag's own voiceover step uses Kokoro through `npx hyperframes tts`; the app requires ElevenLabs instead.
export const DISALLOWED_TOOLS = ['Bash(npx hyperframes tts:*)', 'Bash(npx --yes hyperframes tts:*)'];

export function buildClaudeArgs({ addDirs = [], model } = {}) {
  const args = [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    '--permission-mode', 'acceptEdits',
    '--no-session-persistence',
    '--strict-mcp-config',
    '--allowedTools', ...ALLOWED_TOOLS,
    '--disallowedTools', ...DISALLOWED_TOOLS,
  ];
  for (const dir of addDirs) args.push('--add-dir', dir);
  if (model) args.push('--model', model);
  return args;
}

export function runAgent({ bin = 'claude', args, prompt, cwd, env, onEvent, timeoutMs = 30 * 60_000 }) {
  let child;
  try {
    child = spawn(bin, args, { cwd, env, windowsHide: true });
  } catch (e) {
    return { done: Promise.resolve({ code: null, error: e.message }), cancel: async () => {} };
  }

  let timer = null;
  const done = new Promise(resolve => {
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    timer = setTimeout(() => {
      if (child.pid) treeKill(child.pid, 'SIGKILL');
      finish({ code: null, timedOut: true });
    }, timeoutMs);
    readline.createInterface({ input: child.stdout }).on('line', line => onEvent({ type: 'line', line }));
    readline.createInterface({ input: child.stderr }).on('line', line => onEvent({ type: 'stderr', line }));
    child.on('error', e => finish({ code: null, error: e.message }));
    child.on('close', code => finish({ code }));
  });

  child.stdin.on('error', () => {});
  child.stdin.end(prompt);

  const cancel = () =>
    new Promise(resolve => {
      if (!child.pid) return resolve();
      treeKill(child.pid, 'SIGKILL', () => resolve());
    });

  return { done, cancel };
}
