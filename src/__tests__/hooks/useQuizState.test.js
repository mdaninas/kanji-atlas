// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useQuizState } from '../../hooks/useQuizState.js';

const kanji = (character, word, reading) => ({
  character,
  jlpt: 5,
  meanings: [],
  kunReadings: [],
  onReadings: [],
  vocab: [{ id: word, word, reading, level: 5, translation: '' }],
});
const mizu = [kanji('水', '水', 'みず')];
const yama = [kanji('山', '山', 'やま')];
const quiz = { quiz_title: 'クイズ', questions: [{ id: 'q1', answer: 'A' }] };

describe('useQuizState while the dialog is closed', () => {
  let respond;
  let signal;

  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn((url, options) => {
      signal = options.signal;
      return new Promise((resolve) => {
        respond = (status, body) =>
          resolve({ ok: status < 400, status, text: async () => JSON.stringify(body) });
      });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  function start() {
    let props = {
      isOpen: true,
      t: (key) => key,
      language: 'id',
      selectedStudySet: mizu,
      preferredVocabLevels: [],
      onRecordQuizResults: () => {},
    };
    const view = renderHook((current) => useQuizState(current), { initialProps: props });
    const update = (changes) => {
      props = { ...props, ...changes };
      view.rerender(props);
    };
    act(() => view.result.current.generateRandomVocabDeck());
    act(() => { view.result.current.generateReadingQuiz(); });
    return { result: view.result, update };
  }

  it('keeps generating and reports the finished quiz until it is opened', async () => {
    const { result, update } = start();
    update({ isOpen: false });
    expect(signal.aborted).toBe(false);
    expect(result.current.isQuizLoading).toBe(true);

    // Picking other kanji meanwhile must not throw the quiz away
    update({ selectedStudySet: yama });
    await act(async () => respond(200, { quiz }));
    expect(result.current.hasNews).toBe(true);
    expect(result.current.questions).toHaveLength(1);

    update({ isOpen: true });
    expect(result.current.hasNews).toBe(false);
    expect(result.current.questions).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reports a failure that happened while closed', async () => {
    const { result, update } = start();
    update({ isOpen: false });
    await act(async () => respond(500, { code: 'quiz_generation_failed', error: 'x' }));
    expect(result.current.hasNews).toBe(true);
    expect(result.current.quizError).not.toBe('');
  });

  it('keeps a closed quiz for the same kanji and drops it for others', async () => {
    const { result, update } = start();
    await act(async () => respond(200, { quiz }));
    act(() => result.current.handleAnswer('q1', 'A'));
    update({ isOpen: false });
    expect(result.current.quizAnswers).toEqual({ q1: 'A' });

    update({ selectedStudySet: yama });
    expect(result.current.randomVocabDeck).toEqual([]);
    expect(result.current.questions).toEqual([]);
  });

  it('picks up an unfinished quiz after a reload without recording it twice', async () => {
    const { result } = start();
    const twoQuestions = { ...quiz, questions: [{ id: 'q1', answer: 'A' }, { id: 'q2', answer: 'B' }] };
    await act(async () => respond(200, { quiz: twoQuestions }));
    act(() => result.current.handleAnswer('q1', 'A'));

    const onRecordQuizResults = vi.fn();
    const props = {
      isOpen: false, t: (key) => key, language: 'id', selectedStudySet: [], preferredVocabLevels: [], onRecordQuizResults,
    };
    const reloaded = renderHook(() => useQuizState(props));
    expect(reloaded.result.current.hasNews).toBe(true);
    expect(reloaded.result.current.quizAnswers).toEqual({ q1: 'A' });
    expect(onRecordQuizResults).not.toHaveBeenCalled();
    act(() => reloaded.result.current.handleAnswer('q2', 'A'));
    expect(onRecordQuizResults).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('kanjiApp:quizSession')).toBeNull();
  });

  it('asks for new sentences when practising missed words', async () => {
    const view = renderHook(() => useQuizState({
      isOpen: true, t: (key) => key, language: 'id', selectedStudySet: [], preferredVocabLevels: [], onRecordQuizResults: () => {},
      quizType: 'context', mistakes: [{ word: '水', sentence: '水を飲む。' }, { word: '山', sentence: '山に登る。' }],
      quizCache: { get: () => { throw new Error('must not read the cache'); }, set: () => {} },
    }));
    act(() => view.result.current.loadMistakesDeck(mizu));
    act(() => { view.result.current.generateReadingQuiz(); });
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body).toMatchObject({ questionType: 'context', questionCount: 1, avoidSentences: ['水を飲む。'] });
    await act(async () => respond(200, { quiz }));
  });
});
