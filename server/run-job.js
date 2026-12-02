import fs from 'node:fs';
import path from 'node:path';
import { buildAgentPrompt, overridesVars, renderOverrides } from './job-config.js';
import { buildClaudeArgs, runAgent } from './agent-runner.js';
import { parseStreamLine, stageFromCommand, stageFromFiles } from './stream.js';
import { verifyOutput } from './verify.js';

const failed = error => ({ done: Promise.resolve({ ok: false, error }), cancel: async () => {} });

export function createJobRunner({
  paths,
  getApiKey,
  validateKey = null,
  claudeBin = 'claude',
  model,
  agentImpl = runAgent,
  verify = verifyOutput,
  pollMs = 1000,
  mockAgent = null,
}) {
  return async function startRun(job, { log, stage, dir }) {
    const apiKey = await getApiKey();
    if (!apiKey && !mockAgent) return failed('ElevenLabs API anahtarı kayıtlı değil.');
    const redact = s => (apiKey ? String(s).split(apiKey).join('***') : String(s));
    if (validateKey && !mockAgent) {
      try {
        await validateKey(apiKey);
      } catch (e) {
        return failed(redact(e.message));
      }
    }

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
    const agent = mockAgent
      ? mockAgent({ cwd: dir, job: job.config, onEvent })
      : agentImpl({
          bin: claudeBin,
          args: buildClaudeArgs({ addDirs: [job.config.projectPath, paths.bragDir, paths.tools], model }),
          prompt,
          cwd: dir,
          env: {
            ...process.env,
            ELEVENLABS_API_KEY: apiKey,
            // Claude Code's Bash tool stops commands after 2 min by default; a high-quality render takes longer.
            BASH_DEFAULT_TIMEOUT_MS: '600000',
            BASH_MAX_TIMEOUT_MS: '1800000',
          },
          onEvent,
        });

    const ttsErrorPath = path.join(dir, 'tts-error.json');
    const readTtsError = () => {
      try {
        return JSON.parse(fs.readFileSync(ttsErrorPath, 'utf8'));
      } catch {
        return null;
      }
    };
    let stoppedForTts = false;
    const timer = setInterval(() => {
      stage(stageFromFiles(rel => fs.existsSync(path.join(dir, rel))));
      if (!stoppedForTts && fs.existsSync(ttsErrorPath)) {
        stoppedForTts = true;
        log('Seslendirme başarısız oldu; ajan durduruluyor.');
        agent.cancel();
      }
    }, pollMs);

    const done = agent.done.then(async r => {
      clearInterval(timer);
      if (result?.denials?.length) log(redact(`İzin verilmeyen araç çağrıları: ${result.denials.join(' | ')}`));
      if (typeof result?.costUsd === 'number') log(`Claude maliyeti: $${result.costUsd.toFixed(2)}`);
      const ttsError = readTtsError();
      if (ttsError) return { ok: false, error: `Seslendirme (ElevenLabs) başarısız: ${redact(ttsError.message ?? 'bilinmeyen hata')}` };
      if (r.timedOut) return { ok: false, error: 'Zaman aşımı: ajan 30 dakikada bitmedi.' };
      if (r.error) return { ok: false, error: `Claude başlatılamadı: ${r.error}` };
      if (r.code !== 0 || (result && !result.ok)) {
        return { ok: false, error: redact(result?.text?.slice(0, 600) || `Claude ${r.code} koduyla çıktı.`) };
      }
      stage('verify');
      const v = await verify(dir, job.config);
      if (!v.ok) {
        const said = result?.text?.trim() ? ` Ajanın son mesajı: ${redact(result.text.trim().slice(0, 600))}` : '';
        return { ok: false, error: `${v.errors.join(' ')}${said}` };
      }
      return { ok: true, result: { ...v.info, costUsd: result?.costUsd ?? null } };
    });

    return { done, cancel: agent.cancel };
  };
}
