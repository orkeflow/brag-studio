import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inspectProject } from '../server/project.js';

function projectDir(files = []) {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bs-proj-')), 'Tanıtım video');
  fs.mkdirSync(dir);
  for (const f of files) fs.writeFileSync(path.join(dir, f), 'x');
  return dir;
}

describe('inspectProject', () => {
  it('accepts a folder with spaces and Turkish letters', () => {
    const dir = projectDir(['index.html', 'README.md']);
    expect(inspectProject(dir)).toEqual({ ok: true, name: 'Tanıtım video', found: ['index.html', 'README.md'], warning: null });
  });
  it('warns when nothing familiar is inside', () => {
    const r = inspectProject(projectDir());
    expect(r.ok).toBe(true);
    expect(r.warning).toMatch(/malzeme/);
  });
  it('rejects relative and missing paths', () => {
    expect(inspectProject('projem').ok).toBe(false);
    expect(inspectProject(path.join(os.tmpdir(), 'bs-yok-boyle-bir-klasor')).error).toMatch(/bulunamadı/);
    expect(inspectProject(undefined).ok).toBe(false);
  });
});
