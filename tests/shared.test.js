import { describe, it, expect } from 'vitest';
import { SIZE_PRESETS, validateSize, formatFor, aspectLabel } from '../shared/sizes.js';
import { LANGUAGES, TONES, DURATION_CHOICES, findLanguage } from '../shared/options.js';
import { STAGES, stageIndex, advance } from '../shared/stages.js';

describe('validateSize', () => {
  it('accepts 720x1080', () => {
    expect(validateSize(720, 1080)).toEqual({ ok: true, errors: [] });
  });
  it('accepts every preset', () => {
    for (const p of SIZE_PRESETS) expect(validateSize(p.width, p.height).ok).toBe(true);
  });
  it('rejects odd numbers', () => {
    expect(validateSize(721, 1080).errors.join(' ')).toMatch(/çift/);
  });
  it('rejects out-of-range values', () => {
    expect(validateSize(100, 1080).ok).toBe(false);
    expect(validateSize(720, 4000).ok).toBe(false);
  });
  it('rejects strings and decimals', () => {
    expect(validateSize('720', 1080).ok).toBe(false);
    expect(validateSize(720.5, 1080).ok).toBe(false);
  });
  it('rejects more pixels than 4K', () => {
    expect(validateSize(3840, 3840).errors.join(' ')).toMatch(/4K/);
  });
});

describe('formatFor / aspectLabel', () => {
  it('maps orientation to a brag format', () => {
    expect(formatFor(1920, 1080)).toBe('landscape');
    expect(formatFor(720, 1080)).toBe('vertical');
    expect(formatFor(1080, 1080)).toBe('square');
  });
  it('reduces the ratio', () => {
    expect(aspectLabel(720, 1080)).toBe('2:3');
    expect(aspectLabel(1920, 1080)).toBe('16:9');
  });
});

describe('options', () => {
  it('lists Turkish first, with a sample sentence', () => {
    expect(LANGUAGES[0].code).toBe('tr');
    expect(findLanguage('tr').sample.length).toBeGreaterThan(10);
    expect(findLanguage('xx')).toBeNull();
    expect(findLanguage(undefined)).toBeNull();
  });
  it('has auto first and a custom tone', () => {
    const ids = TONES.map(t => t.id);
    expect(ids[0]).toBe('auto');
    expect(ids).toEqual(expect.arrayContaining(['default', 'polished', 'yc-parody', 'chaotic', 'deadpan', 'cinematic', 'app-store', 'custom']));
  });
  it('keeps duration choices inside 15–25', () => {
    expect(DURATION_CHOICES.every(d => d >= 15 && d <= 25)).toBe(true);
  });
});

describe('stages', () => {
  it('advance never goes backwards', () => {
    expect(advance('plan', 'inspect')).toBe('plan');
    expect(advance('plan', 'render')).toBe('render');
    expect(advance('plan', null)).toBe('plan');
    expect(advance('plan', 'unknown')).toBe('plan');
  });
  it('ends with verify then done', () => {
    expect(STAGES.at(-1).id).toBe('done');
    expect(stageIndex('verify')).toBe(STAGES.length - 2);
  });
});
