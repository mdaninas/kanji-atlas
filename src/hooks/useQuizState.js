import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_QUIZ_MODEL,
  MAX_RANDOM_VOCAB_PER_KANJI,
  isSupportedQuizModel,
} from '../constants.js';
import { describeApiError, postToApi } from '../claudeApi.js';
import { STORAGE_KEYS } from '../storageKeys.js';
import { buildQuizPayload, countPayloadVocab, isValidQuizCandidate, sampleItems } from '../utils.js';

const MISTAKES_KEY = 'mistakes';
const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** The unfinished quiz from before a page reload, if there is one. */
function loadSession() {
  try {
    const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.quizSession));
    const isUsable = session?.quiz?.questions?.length > 0
      && Date.now() - session.savedAt < SESSION_MAX_AGE_MS
      && session.quiz.questions.some((question) => !session.answers[question.id]);
    return isUsable ? session : null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    if (session) localStorage.setItem(STORAGE_KEYS.quizSession, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEYS.quizSession);
  } catch {
    /* quota */
  }
}

export const clearSavedQuizSession = () => saveSession(null);

/** Owns one quiz from vocabulary draw to answers, so it outlives the dialog that shows it. */
export function useQuizState({
  isOpen,
  t,
  language,
  selectedStudySet,
  preferredVocabLevels,
  onPreferredVocabLevelsChange,
  quizModel,
  quizType = 'reading',
  mistakes = [],
  onRecordQuizResults,
  onRecordSession,
  quizCache,
}) {
  const [restored] = useState(loadSession);
  const [randomVocabDeck, setRandomVocabDeck] = useState(restored?.deck || []);
  const [readingQuiz, setReadingQuiz] = useState(restored?.quiz || null);
  const [isQuizLoading, setIsQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState('');
  const [quizAnswers, setQuizAnswers] = useState(restored?.answers || {});
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(restored?.index || 0);
  const [preferredVocabLevelsLocal, setPreferredVocabLevelsLocal] = useState(preferredVocabLevels);
  const [isFromCache, setIsFromCache] = useState(false);
  const [allQuestions, setAllQuestions] = useState(restored?.allQuestions || []);
  const [isReviewMode, setIsReviewMode] = useState(restored?.isReviewMode || false);
  const [hasNews, setHasNews] = useState(Boolean(restored));
  // The kanji and language the deck was drawn for; the page can change while a quiz is generating
  const [deckSource, setDeckSource] = useState(restored?.source || { studySet: [], key: '' });
  const recordedRef = useRef(false);
  const abortRef = useRef(null);
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      abortRef.current?.abort();
    };
  }, []);

  const questions = readingQuiz?.questions || [];
  const activeQuestion = questions[activeQuestionIndex] || null;
  const currentKey = [language, ...selectedStudySet.map((kanji) => kanji.character)].join('|');
  const allAnswered = questions.length > 0 && questions.every((q) => quizAnswers[q.id]);

  useEffect(() => {
    saveSession(questions.length > 0 && !allAnswered
      ? {
          quiz: readingQuiz,
          deck: randomVocabDeck,
          // The words of the quiz are in the deck; the full word lists would only fill the storage
          source: { ...deckSource, studySet: deckSource.studySet.map((kanji) => ({ ...kanji, vocab: [] })) },
          answers: quizAnswers,
          index: activeQuestionIndex,
          allQuestions,
          isReviewMode,
          savedAt: Date.now(),
        }
      : null);
    // Everything else in the session changes together with one of these
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readingQuiz, quizAnswers, activeQuestionIndex]);

  // Opening the dialog is how a finished or failed quiz gets noticed
  useEffect(() => {
    if (isOpen && hasNews) setHasNews(false);
  }, [isOpen, hasNews]);

  // A closed quiz for another selection is stale, unless it is still pending or unseen
  const isStale =
    !isOpen && !isQuizLoading && !hasNews
    && randomVocabDeck.length > 0 && deckSource.key !== currentKey && deckSource.key !== MISTAKES_KEY;
  useEffect(() => {
    if (!isStale) return;
    setRandomVocabDeck([]);
    clearQuiz();
  }, [isStale]);

  function clearQuiz() {
    setReadingQuiz(null);
    setQuizAnswers({});
    setQuizError('');
    setActiveQuestionIndex(0);
    setIsReviewMode(false);
  }

  function togglePreferredVocabLevel(level) {
    setPreferredVocabLevelsLocal((current) => {
      const next = current.includes(level)
        ? current.filter((item) => item !== level)
        : [...current, level].sort((a, b) => b - a);
      onPreferredVocabLevelsChange?.(next);
      return next;
    });
    setRandomVocabDeck([]);
    clearQuiz();
  }

  function pickRandomVocabForKanji(vocabOptions) {
    if (preferredVocabLevelsLocal.length === 0) {
      return sampleItems(vocabOptions, MAX_RANDOM_VOCAB_PER_KANJI);
    }
    const preferredSet = new Set(preferredVocabLevelsLocal);
    const preferred = vocabOptions.filter((v) => preferredSet.has(v.level));
    const fallback = vocabOptions.filter((v) => !preferredSet.has(v.level));
    const picked = sampleItems(preferred, MAX_RANDOM_VOCAB_PER_KANJI);
    if (picked.length >= MAX_RANDOM_VOCAB_PER_KANJI) return picked;
    return [...picked, ...sampleItems(fallback, MAX_RANDOM_VOCAB_PER_KANJI - picked.length)];
  }

  function generateRandomVocabDeck() {
    clearQuiz();
    setDeckSource({ studySet: selectedStudySet, key: currentKey });
    // Draw each word once, so words shared by two kanji don't shrink the quiz
    const drawnWords = new Set();
    setRandomVocabDeck(
      selectedStudySet.map((kanji) => {
        const seenWords = new Set(drawnWords);
        const usable = kanji.vocab.filter((vocab) => isValidQuizCandidate(kanji, vocab));
        const fresh = sampleItems(usable, usable.length).filter(({ word }) => {
          if (seenWords.has(word)) return false;
          seenWords.add(word);
          return true;
        });
        const vocab = pickRandomVocabForKanji(fresh.length > 0 ? fresh : usable);
        vocab.forEach(({ word }) => drawnWords.add(word));
        return { ...kanji, vocab };
      }),
    );
  }

  /** Fill the deck with words the learner got wrong before. `deck` is kanji with those words only. */
  function loadMistakesDeck(deck) {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsQuizLoading(false);
    clearQuiz();
    setHasNews(false);
    setDeckSource({ studySet: deck, key: MISTAKES_KEY });
    setRandomVocabDeck(deck);
  }

  async function generateReadingQuiz() {
    const quizPayload = buildQuizPayload({
      selectedStudySet: deckSource.studySet,
      randomVocabDeck,
    });
    const questionCount = Math.min(10, countPayloadVocab(quizPayload));

    clearQuiz();
    setIsQuizLoading(true);
    setHasNews(false);
    setIsFromCache(false);
    recordedRef.current = false;

    const safeQuizModel = isSupportedQuizModel(quizModel) ? quizModel : DEFAULT_QUIZ_MODEL;

    // Practising mistakes only helps with sentences the learner has not seen
    const cacheKey = { type: quizType, deck: quizPayload };
    if (quizCache && deckSource.key !== MISTAKES_KEY) {
      const cached = quizCache.get(cacheKey, language, safeQuizModel);
      if (cached) {
        setReadingQuiz(cached);
        setAllQuestions(cached.questions || []);
        setIsFromCache(true);
        setIsQuizLoading(false);
        return;
      }
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const words = new Set(quizPayload.flatMap((item) => item.vocab.map(({ word }) => word)));
    try {
      const data = await postToApi('/api/generate-reading-quiz', {
        deck: quizPayload,
        questionType: quizType,
        explanationLanguage: language,
        questionCount,
        avoidSentences: mistakes.filter(({ word, sentence }) => sentence && words.has(word))
          .slice(0, 10)
          .map(({ sentence }) => sentence),
        model: safeQuizModel,
      }, controller);
      if (!data) return;
      setReadingQuiz(data.quiz);
      setAllQuestions(data.quiz.questions || []);
      if (quizCache) quizCache.set(cacheKey, language, safeQuizModel, data.quiz);
    } catch (error) {
      if (!unmountedRef.current) setQuizError(describeApiError(t, error));
    } finally {
      if (!unmountedRef.current && abortRef.current === controller) {
        setIsQuizLoading(false);
        setHasNews(true);
      }
    }
  }

  function startReviewMode() {
    const wrong = allQuestions.filter((q) => quizAnswers[q.id] && quizAnswers[q.id] !== q.answer);
    if (wrong.length === 0) return;
    setReadingQuiz({ ...readingQuiz, questions: wrong });
    setQuizAnswers({});
    setActiveQuestionIndex(0);
    setIsReviewMode(true);
    recordedRef.current = false;
  }

  function handleAnswer(questionId, label) {
    setQuizAnswers((current) => {
      if (current[questionId]) return current;
      return { ...current, [questionId]: label };
    });
  }

  function handleNext() {
    if (activeQuestionIndex >= questions.length - 1) return;
    const nextId = questions[activeQuestionIndex + 1]?.id;
    setActiveQuestionIndex((index) => index + 1);
    requestAnimationFrame(() => {
      document.getElementById(`q-${nextId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  useEffect(() => {
    if (allAnswered && questions.length > 0 && !recordedRef.current) {
      recordedRef.current = true;
      onRecordQuizResults(questions, quizAnswers);
      if (!isReviewMode && onRecordSession) onRecordSession(questions, quizAnswers);
    }
    // Runs once per finished quiz; the callbacks are new on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allAnswered, isReviewMode]);

  return {
    randomVocabDeck,
    readingQuiz,
    isQuizLoading,
    hasNews,
    dismissNews: () => setHasNews(false),
    quizError,
    quizAnswers,
    activeQuestionIndex,
    setActiveQuestionIndex,
    preferredVocabLevelsLocal,
    isFromCache,
    isReviewMode,
    questions,
    activeQuestion,
    allAnswered,
    togglePreferredVocabLevel,
    generateRandomVocabDeck,
    loadMistakesDeck,
    generateReadingQuiz,
    startReviewMode,
    handleAnswer,
    handleNext,
  };
}
