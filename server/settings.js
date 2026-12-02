import fs from 'node:fs/promises';
import path from 'node:path';

export function maskKey(key) {
  if (!key) return null;
  return key.length <= 8 ? '••••' : `${key.slice(0, 3)}…${key.slice(-4)}`;
}

export function createSettingsStore(file) {
  async function read() {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT' || e instanceof SyntaxError) return {};
      throw e;
    }
  }

  async function write(data) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(data, null, 2), { mode: 0o600 });
  }

  return {
    async getApiKey() {
      return (await read()).elevenLabsApiKey ?? null;
    },
    async setApiKey(key) {
      const data = await read();
      data.elevenLabsApiKey = key;
      await write(data);
    },
    async clearApiKey() {
      const data = await read();
      delete data.elevenLabsApiKey;
      await write(data);
    },
    async publicView() {
      const key = (await read()).elevenLabsApiKey ?? null;
      return { elevenLabs: { configured: Boolean(key), masked: maskKey(key) } };
    },
  };
}
