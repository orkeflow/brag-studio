import { describe, it, expect } from 'vitest';
import { parseStreamLine, stageFromCommand, stageFromFiles } from '../server/stream.js';

const line = obj => JSON.stringify(obj);

describe('parseStreamLine', () => {
  it('logs assistant text', () => {
    expect(parseStreamLine(line({ type: 'assistant', message: { content: [{ type: 'text', text: ' Plan yazılıyor ' }] } })))
      .toEqual([{ kind: 'log', text: 'Plan yazılıyor' }]);
  });
  it('logs and reports Bash commands', () => {
    const events = parseStreamLine(line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npx hyperframes check' } }] } }));
    expect(events).toEqual([{ kind: 'log', text: '$ npx hyperframes check' }, { kind: 'command', command: 'npx hyperframes check' }]);
  });
  it('logs other tools with their target', () => {
    expect(parseStreamLine(line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: 'brag-plan.md' } }] } })))
      .toEqual([{ kind: 'log', text: '[Write] brag-plan.md' }]);
  });
  it('reads the final result, cost and permission denials', () => {
    const [r] = parseStreamLine(line({
      type: 'result', subtype: 'success', is_error: false, result: 'Bitti', total_cost_usd: 0.42,
      permission_denials: [{ tool_name: 'Bash', tool_input: { command: 'rm -rf x' } }],
    }));
    expect(r).toEqual({ kind: 'result', ok: true, text: 'Bitti', costUsd: 0.42, denials: ['Bash: rm -rf x'] });
  });
  it('marks error results as not ok', () => {
    expect(parseStreamLine(line({ type: 'result', subtype: 'error_max_turns', is_error: true }))[0].ok).toBe(false);
  });
  it('passes plain text through and ignores blank lines and system messages', () => {
    expect(parseStreamLine('düz metin')).toEqual([{ kind: 'log', text: 'düz metin' }]);
    expect(parseStreamLine('   ')).toEqual([]);
    expect(parseStreamLine(line({ type: 'system', subtype: 'init' }))).toEqual([]);
  });
});

describe('stage markers', () => {
  it('maps commands', () => {
    expect(stageFromCommand('node "C:/app/tools/tts-elevenlabs.mjs" --job x')).toBe('voice');
    expect(stageFromCommand('cd composition && npx hyperframes check')).toBe('check');
    expect(stageFromCommand('npx hyperframes render --quality high --output ../brag.mp4')).toBe('render');
    expect(stageFromCommand('ls')).toBeNull();
  });
  it('maps files to the furthest stage reached', () => {
    const has = files => p => files.includes(p);
    expect(stageFromFiles(has([]))).toBe('inspect');
    expect(stageFromFiles(has(['brag-plan.md']))).toBe('plan');
    expect(stageFromFiles(has(['brag-plan.md', 'composition/assets/voiceover.wav']))).toBe('voice');
    expect(stageFromFiles(has(['brag-plan.md', 'composition/index.html']))).toBe('compose');
    expect(stageFromFiles(has(['brag.mp4']))).toBe('render');
  });
});
