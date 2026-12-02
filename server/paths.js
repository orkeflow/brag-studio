import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const paths = {
  root: ROOT,
  data: path.join(ROOT, 'data'),
  settingsFile: path.join(ROOT, 'data', 'settings.json'),
  samples: path.join(ROOT, 'data', 'samples'),
  outputs: path.join(ROOT, 'outputs'),
  bragDir: path.join(ROOT, 'vendor', 'brag'),
  bragSkill: path.join(ROOT, 'vendor', 'brag', 'skills', 'brag'),
  tools: path.join(ROOT, 'tools'),
  overridesTemplate: path.join(ROOT, 'agent', 'brag-overrides.md'),
  public: path.join(ROOT, 'public'),
  shared: path.join(ROOT, 'shared'),
};
