import fs from 'node:fs';
import { paths } from './paths.js';
import { createApp } from './app.js';
import { createSettingsStore } from './settings.js';
import { createElevenLabsClient } from './elevenlabs.js';
import { createJobManager } from './jobs.js';
import { createJobRunner } from './run-job.js';
import { checkTools, checkMockTools } from './health.js';
import { runMockAgent, MOCK_VOICES } from './mock-agent.js';

const mock = process.argv.includes('--mock');
const port = Number(process.env.PORT ?? 4317);
const claudeBin = process.env.CLAUDE_BIN ?? 'claude';

fs.mkdirSync(paths.outputs, { recursive: true });

const settings = createSettingsStore(paths.settingsFile);
const eleven = createElevenLabsClient();
const startRun = createJobRunner({
  paths,
  getApiKey: () => settings.getApiKey(),
  validateKey: key => eleven.validateKey(key),
  claudeBin,
  model: process.env.CLAUDE_MODEL,
  mockAgent: mock ? runMockAgent : null,
});
const jobs = createJobManager({ outputsDir: paths.outputs, startRun });
jobs.loadExisting();

const app = createApp({
  settings,
  eleven,
  jobs,
  paths,
  mock,
  mockVoices: MOCK_VOICES,
  checkTools: mock ? () => checkMockTools() : () => checkTools({ bragSkill: paths.bragSkill, claudeBin }),
});

app.listen(port, '127.0.0.1', () => {
  console.log(`Brag Studio hazır: http://localhost:${port}${mock ? '   [MOCK ajan — Claude ve ElevenLabs çağrılmaz]' : ''}`);
});
