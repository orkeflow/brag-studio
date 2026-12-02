export function parseStreamLine(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    const text = String(line).trim();
    return text ? [{ kind: 'log', text }] : [];
  }
  const events = [];
  if (msg.type === 'assistant') {
    for (const part of msg.message?.content ?? []) {
      if (part.type === 'text' && part.text?.trim()) events.push({ kind: 'log', text: part.text.trim() });
      if (part.type === 'tool_use') {
        const command = part.name === 'Bash' ? part.input?.command : null;
        if (command) {
          events.push({ kind: 'log', text: `$ ${command}` });
          events.push({ kind: 'command', command });
        } else {
          const target = part.input?.file_path ?? part.input?.pattern ?? part.input?.skill ?? '';
          events.push({ kind: 'log', text: `[${part.name}] ${target}`.trim() });
        }
      }
    }
  } else if (msg.type === 'result') {
    events.push({
      kind: 'result',
      ok: msg.subtype === 'success' && !msg.is_error,
      text: msg.result ?? '',
      costUsd: msg.total_cost_usd ?? null,
      denials: (msg.permission_denials ?? []).map(d => `${d.tool_name}${d.tool_input?.command ? `: ${d.tool_input.command}` : ''}`),
    });
  }
  return events;
}

export function stageFromCommand(command) {
  if (/hyperframes\s+render/.test(command)) return 'render';
  if (/hyperframes\s+check/.test(command)) return 'check';
  if (/tts-elevenlabs\.mjs/.test(command)) return 'voice';
  return null;
}

export function stageFromFiles(has) {
  if (has('brag.mp4')) return 'render';
  if (has('composition/index.html')) return 'compose';
  if (has('composition/assets/voiceover.wav')) return 'voice';
  if (has('brag-plan.md')) return 'plan';
  return 'inspect';
}
