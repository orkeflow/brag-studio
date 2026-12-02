import { describe, it, expect } from 'vitest';
import { filterVoices, voiceTags } from '../public/js/voices.js';

const VOICES = [
  { voiceId: 'a1a1a1a1', name: 'Deniz', gender: 'female', age: 'young', accent: 'turkish', useCase: 'narration', description: 'Sıcak', languages: ['tr'] },
  { voiceId: 'b2b2b2b2', name: 'Atlas', gender: 'male', age: 'old', accent: 'american', useCase: 'news', description: null, languages: ['en'] },
];

describe('filterVoices', () => {
  it('filters by gender', () => {
    expect(filterVoices(VOICES, { gender: 'male' }).map(v => v.name)).toEqual(['Atlas']);
  });
  it('searches name, accent, description and languages case-insensitively (Turkish locale)', () => {
    expect(filterVoices(VOICES, { query: 'DENİZ' }).map(v => v.name)).toEqual(['Deniz']);
    expect(filterVoices(VOICES, { query: 'american' }).map(v => v.name)).toEqual(['Atlas']);
    expect(filterVoices(VOICES, { query: 'tr' }).map(v => v.name)).toEqual(['Deniz']);
  });
  it('returns everything without filters', () => {
    expect(filterVoices(VOICES)).toHaveLength(2);
  });
});

describe('voiceTags', () => {
  it('translates gender and skips empty labels', () => {
    expect(voiceTags(VOICES[0])).toEqual(['Kadın', 'young', 'turkish', 'narration']);
    expect(voiceTags({ name: 'X' })).toEqual([]);
  });
});
