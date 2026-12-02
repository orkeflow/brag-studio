import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ALLOWED_TOOLS, DISALLOWED_TOOLS, buildClaudeArgs, runAgent } from '../server/agent-runner.js';
import { runMockAgent } from '../server/mock-agent.js';
import { verifyOutput } from '../server/verify.js';

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

function turkishDir() {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bs-agent-')), 'Tanıtım video');
  fs.mkdirSync(dir);
  return dir;
}

const ECHO = "let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>{console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:'got:'+s+' cwd:'+require('path').basename(process.cwd())}));});";

describe('buildClaudeArgs', () => {
  it('builds a headless, allow-listed command', () => {
    const args = buildClaudeArgs({ addDirs: ['C:/proj', 'C:/app/vendor/brag'], model: 'opus' });
    expect(args.slice(0, 6)).toEqual(['-p', '--output-format', 'stream-json', '--verbose', '--permission-mode', 'acceptEdits']);
    const i = args.indexOf('--allowedTools');
    expect(args.slice(i + 1, i + 1 + ALLOWED_TOOLS.length)).toEqual(ALLOWED_TOOLS);
    expect(ALLOWED_TOOLS).toContain('Bash(npx hyperframes:*)');
    expect(args.join(' ')).toContain('--add-dir C:/proj --add-dir C:/app/vendor/brag');
    expect(args.slice(-2)).toEqual(['--model', 'opus']);
    expect(buildClaudeArgs({ addDirs: [] })).not.toContain('--model');
  });

  it('allows mv for the poster bake and forbids the Kokoro TTS fallback', () => {
    const args = buildClaudeArgs({ addDirs: [] });
    expect(ALLOWED_TOOLS).toContain('Bash(mv:*)');
    const i = args.indexOf('--disallowedTools');
    expect(i).toBeGreaterThan(-1);
    expect(args.slice(i + 1, i + 1 + DISALLOWED_TOOLS.length)).toEqual(DISALLOWED_TOOLS);
    expect(DISALLOWED_TOOLS).toEqual(expect.arrayContaining(['Bash(npx hyperframes tts:*)', 'Bash(npx --yes hyperframes tts:*)']));
  });

  it('isolates the headless run from user MCP servers and session transcripts', () => {
    const args = buildClaudeArgs({ addDirs: [] });
    expect(args).toContain('--strict-mcp-config');
    expect(args).toContain('--no-session-persistence');
  });
});

describe('runAgent', () => {
  it('sends the prompt on stdin and streams lines from a Turkish-named cwd', async () => {
    const events = [];
    const run = runAgent({ bin: process.execPath, args: ['-e', ECHO], prompt: 'merhaba', cwd: turkishDir(), env: process.env, onEvent: e => events.push(e) });
    const r = await run.done;
    expect(r.code).toBe(0);
    const out = JSON.parse(events.find(e => e.type === 'line').line);
    expect(out.result).toBe('got:merhaba cwd:Tanıtım video');
  });

  it('times out and kills the process', async () => {
    const run = runAgent({ bin: process.execPath, args: ['-e', 'setInterval(()=>{},1000)'], prompt: '', cwd: os.tmpdir(), env: process.env, onEvent() {}, timeoutMs: 300 });
    expect(await run.done).toMatchObject({ timedOut: true });
  });

  it('can be cancelled', async () => {
    const run = runAgent({ bin: process.execPath, args: ['-e', 'setInterval(()=>{},1000)'], prompt: '', cwd: os.tmpdir(), env: process.env, onEvent() {} });
    await run.cancel();
    expect((await run.done).code).not.toBe(0);
  });

  it('reports a missing binary instead of throwing', async () => {
    const r = await runAgent({ bin: 'bs-no-such-binary-xyz', args: [], prompt: '', cwd: os.tmpdir(), env: process.env, onEvent() {} }).done;
    expect(Boolean(r.error) || r.code !== 0).toBe(true);
  });
});

describe.skipIf(!hasFfmpeg)('runMockAgent', () => {
  it('produces a verifiable video of the requested size', async () => {
    const dir = turkishDir();
    const lines = [];
    const r = await runMockAgent({ cwd: dir, job: { width: 320, height: 240, format: 'landscape', voiceId: 'mockvoice0001' }, onEvent: e => lines.push(e.line), stepMs: 0 }).done;
    expect(r.code).toBe(0);
    expect(lines.some(l => l.includes('"type":"result"'))).toBe(true);
    const v = await verifyOutput(dir, { width: 320, height: 240, voiceId: 'mockvoice0001' });
    expect(v.errors).toEqual([]);
  }, 60_000);
});
