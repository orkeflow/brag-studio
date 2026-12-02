import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSettingsStore, maskKey } from '../server/settings.js';

function tmpFile() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bs-settings-')), 'data', 'settings.json');
}

describe('settings store', () => {
  it('starts empty', async () => {
    const s = createSettingsStore(tmpFile());
    expect(await s.getApiKey()).toBeNull();
    expect(await s.publicView()).toEqual({ elevenLabs: { configured: false, masked: null } });
  });

  it('saves, masks and clears the key', async () => {
    const file = tmpFile();
    const s = createSettingsStore(file);
    await s.setApiKey('sk_live_1234567890abcd');
    expect(await s.getApiKey()).toBe('sk_live_1234567890abcd');
    const view = await s.publicView();
    expect(view.elevenLabs).toEqual({ configured: true, masked: 'sk_…abcd' });
    expect(JSON.stringify(view)).not.toContain('1234567890');
    await s.clearApiKey();
    expect(await s.getApiKey()).toBeNull();
  });

  it('treats a corrupt file as empty', async () => {
    const file = tmpFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{bozuk');
    expect(await createSettingsStore(file).getApiKey()).toBeNull();
  });

  it('masks short keys completely', () => {
    expect(maskKey('abc')).toBe('••••');
    expect(maskKey(null)).toBeNull();
  });
});
