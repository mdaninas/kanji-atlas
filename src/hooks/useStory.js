import { useCallback, useEffect, useRef, useState } from 'react';
import { describeApiError, postToApi } from '../claudeApi.js';
import { STORAGE_KEYS } from '../storageKeys.js';
import { buildQuizPayload, isValidQuizCandidate, sampleItems } from '../utils.js';

const VOCAB_PER_KANJI = 3;

function loadStory() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.story));
    return Array.isArray(saved?.story?.sentences) && Array.isArray(saved.story.questions) ? saved : null;
  } catch {
    return null;
  }
}

/** Keeps the latest story, so that closing the dialog or reloading does not cost another one. */
export function useStory({ t, language, model, studySet }) {
  const [saved, setSaved] = useState(loadStory);
  const [answers, setAnswers] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const abortRef = useRef(null);
  const deckKey = [language, ...studySet.map((kanji) => kanji.character)].join('|');

  useEffect(() => () => abortRef.current?.abort(), []);

  const generate = useCallback(async () => {
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setIsLoading(true);
    setError('');
    const vocabDeck = studySet.map((kanji) => ({
      ...kanji,
      vocab: sampleItems(kanji.vocab.filter((vocab) => isValidQuizCandidate(kanji, vocab)), VOCAB_PER_KANJI),
    }));
    try {
      const data = await postToApi('/api/generate-story', {
        deck: buildQuizPayload({ selectedStudySet: studySet, randomVocabDeck: vocabDeck }),
        explanationLanguage: language,
        model,
      }, controller);
      if (!data) return;
      const next = { key: deckKey, story: data.story };
      setSaved(next);
      setAnswers({});
      try {
        localStorage.setItem(STORAGE_KEYS.story, JSON.stringify(next));
      } catch {
        /* quota */
      }
    } catch (cause) {
      setError(describeApiError(t, cause));
    } finally {
      if (abortRef.current === controller) setIsLoading(false);
    }
  }, [studySet, language, model, deckKey, t]);

  const answer = useCallback((questionId, label) => {
    setAnswers((current) => (current[questionId] ? current : { ...current, [questionId]: label }));
  }, []);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSaved(null);
    setAnswers({});
    setError('');
    setIsLoading(false);
    try {
      localStorage.removeItem(STORAGE_KEYS.story);
    } catch {
      /* ignore */
    }
  }, []);

  return {
    story: saved?.key === deckKey ? saved.story : null,
    answers,
    answer,
    generate,
    clear,
    isLoading,
    error,
  };
}
