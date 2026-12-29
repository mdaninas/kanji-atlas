// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { LEVEL_BY_VALUE } from '../../constants.js';
import { useKanjiData } from '../../hooks/useKanjiData.js';
import { useVocabData } from '../../hooks/useVocabData.js';

afterEach(() => vi.restoreAllMocks());

it('keeps the kanji levels that loaded when one fails', async () => {
  vi.spyOn(LEVEL_BY_VALUE[4], 'loadKanji').mockRejectedValue(new Error('offline'));
  const levels = [5, 4];
  const { result } = renderHook(() => useKanjiData(levels, 'N5, N4', 'en'));
  await waitFor(() => expect(result.current.isKanjiLoading).toBe(false), { timeout: 5000 });
  expect(result.current.levelCounts[5]).toBeGreaterThan(0);
  expect(result.current.levelCounts[4]).toBe(0);
  expect(result.current.loadError).not.toBe('');
});

it('keeps the vocabulary that loaded when one level fails, without trying forever', async () => {
  const load = vi.spyOn(LEVEL_BY_VALUE[4], 'loadVocab').mockRejectedValue(new Error('offline'));
  const levels = [5, 4];
  const { result } = renderHook(() => useVocabData('en', levels));
  await waitFor(() => expect(result.current.vocabByCharacter.size).toBeGreaterThan(0), { timeout: 5000 });
  await waitFor(() => expect(result.current.vocabError).not.toBe(''));
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  expect(result.current.isVocabLoading).toBe(false);
  expect(load.mock.calls.length).toBeLessThanOrEqual(2);
});
