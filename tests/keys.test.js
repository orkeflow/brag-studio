import { describe, it, expect } from 'vitest';
import { blocksImplicitSubmit } from '../public/js/keys.js';

describe('blocksImplicitSubmit', () => {
  it('blocks Enter in text inputs so it never starts a paid job', () => {
    expect(blocksImplicitSubmit({ key: 'Enter', target: { tagName: 'INPUT', type: 'password' } })).toBe(true);
    expect(blocksImplicitSubmit({ key: 'Enter', target: { tagName: 'INPUT', type: 'search' } })).toBe(true);
    expect(blocksImplicitSubmit({ key: 'Enter', target: { tagName: 'INPUT', type: 'text' } })).toBe(true);
  });
  it('leaves other keys and buttons alone', () => {
    expect(blocksImplicitSubmit({ key: 'a', target: { tagName: 'INPUT', type: 'text' } })).toBe(false);
    expect(blocksImplicitSubmit({ key: 'Enter', target: { tagName: 'BUTTON', type: 'submit' } })).toBe(false);
  });
});
