import fs from 'node:fs';
import path from 'node:path';
import { buildAgentPrompt, overridesVars, renderOverrides } from './job-config.js';
import { buildClaudeArgs, runAgent } from './agent-runner.js';
import { parseStreamLine, stageFromCommand, stageFromFiles } from './stream.js';
import { verifyOutput } from './verify.js';

export function createJobRunner({
  paths,
  getApiKey,
  claudeBin = 'claude',
  model,
  agentImpl = runAgent,
  verify = verifyOutput,
  pollMs = 1000,
  mockAgent = null,
}) {
  return async function startRun(job, { log, stage, dir }) {
    const apiKey = await getApiKey();
    if (!apiKey && !mockAgent) {
      return { done: Promise.resolve({ ok: false, error: 'ElevenLabs API anahtarı kayıtlı değil.' }), cancel: async () => {} };
    }
    const redact = s => (apiKey ? String(s).split(apiKey).join('***') : String(s));

    const overridesPath = path.join(dir, 'brag-overrides.md');
    const template = fs.readFileSync(paths.overridesTemplate, 'utf8');
    fs.writeFileSync(overridesPath, renderOverrides(template, overridesVars({ job: job.config, outputDir: dir, toolsDir: paths.tools })));
    const prompt = buildAgentPrompt({ job: job.config, outputDir: dir, bragSkill: paths.bragSkill, overridesPath });
    fs.writeFileSync(path.join(dir, 'prompt.txt'), prompt);

    let result = null;
    const onEvent = ev => {
      if (ev.type === 'stderr') {
        log(redact(`[stderr] ${ev.line}`));
        return;
      }
      for (const e of parseStreamLine(ev.line)) {
        if (e.kind === 'log') log(redact(e.text));
        else if (e.kind === 'command') stage(stageFromCommand(e.command));
        else if (e.kind === 'result') result = e;
      }
    };

    stage('inspect');
    const timer = setInterval(() => stage(stageFromFiles(rel => fs.existsSync(path.join(dir, rel)))), pollMs);
    const agent = mockAgent
      ? mockAgent({ cwd: dir, job: job.config, onEvent })
      : agentImpl({
          bin: claudeBin,
          args: buildClaudeArgs({ addDirs: [job.config.projectPath, paths.bragDir, paths.tools], model }),
          prompt,
          cwd: dir,
          env: { ...process.env, ELEVENLABS_API_KEY: apiKey },
          onEvent,
        });

    const done = agent.done.then(async r => {
      clearInterval(timer);
      if (result?.denials?.length) log(redact(`İzin verilmeyen araç çağrıları: ${result.denials.join(' | ')}`));
      if (typeof result?.costUsd === 'number') log(`Claude maliyeti: $${result.costUsd.toFixed(2)}`);
      if (r.timedOut) return { ok: false, error: 'Zaman aşımı: ajan 30 dakikada bitmedi.' };
      if (r.error) return { ok: false, error: `Claude başlatılamadı: ${r.error}` };
      if (r.code !== 0 || (result && !result.ok)) {
        return { ok: false, error: redact(result?.text?.slice(0, 600) || `Claude ${r.code} koduyla çıktı.`) };
      }
      stage('verify');
      const v = await verify(dir, job.config);
      if (!v.ok) return { ok: false, error: v.errors.join(' ') };
      return { ok: true, result: { ...v.info, costUsd: result?.costUsd ?? null } };
    });

    return { done, cancel: agent.cancel };
  };
}
