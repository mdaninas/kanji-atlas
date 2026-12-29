import { describe, expect, it } from 'vitest';
import { applyAnswers, normalizeMistakes, pickMistakes } from '../../hooks/useMistakes.js';

const question = {
  id: 'q1', target_vocab: '日付', target_vocab_reading: 'ひづけ', target_kanji: '付', word_level: 'N3',
  sentence_before: 'ここに', sentence_target: '日付', sentence_after: 'を書く。', answer: 'A',
};

describe('missed words', () => {
  it('counts misses and forgets a word once it has been answered right as often', () => {
    const once = applyAnswers([], [question], { q1: 'B' });
    expect(once).toEqual([
      { word: '日付', reading: 'ひづけ', kanji: '付', level: 3, misses: 1, sentence: 'ここに日付を書く。' },
    ]);
    const twice = applyAnswers(once, [question], { q1: 'C' });
    expect(twice[0].misses).toBe(2);
    const better = applyAnswers(twice, [question], { q1: 'A' });
    expect(better[0].misses).toBe(1);
    expect(applyAnswers(better, [question], { q1: 'A' })).toEqual([]);
  });

  it('practises the most missed words first and survives broken storage', () => {
    const list = [{ word: 'a', misses: 1 }, { word: 'b', misses: 3 }];
    expect(pickMistakes(list, 1)[0].word).toBe('b');
    expect(normalizeMistakes({ broken: true })).toEqual([]);
    expect(normalizeMistakes([null, { word: 'x' }])).toEqual([]);
  });
});
