import { useCallback, useEffect, useState } from 'react';
import { STORAGE_KEYS } from '../storageKeys.js';

const MAX_MISTAKES = 200;
export const MAX_MISTAKES_PER_QUIZ = 10;

function load() {
  try {
    return normalizeMistakes(JSON.parse(localStorage.getItem(STORAGE_KEYS.mistakes)));
  } catch {
    return [];
  }
}

export function normalizeMistakes(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item.word === 'string' && typeof item.reading === 'string' && item.kanji)
    .map((item) => ({
      word: item.word,
      reading: item.reading,
      kanji: String(item.kanji),
      level: Number(item.level) || 0,
      misses: Math.max(1, Number(item.misses) || 1),
      sentence: typeof item.sentence === 'string' ? item.sentence : '',
    }))
    .slice(0, MAX_MISTAKES);
}

/** A miss adds one to the word's count; a right answer takes one off until the word leaves the list. */
export function applyAnswers(mistakes, questions, answers) {
  const byWord = new Map(mistakes.map((item) => [`${item.word}\u0000${item.reading}`, item]));
  questions.forEach((question) => {
    const { target_vocab: word, target_vocab_reading: reading, target_kanji: kanji } = question;
    if (!word || !reading || !kanji) return;
    const key = `${word}\u0000${reading}`;
    const current = byWord.get(key);
    if (answers[question.id] !== question.answer) {
      byWord.delete(key);
      byWord.set(key, {
        word,
        reading,
        kanji,
        level: Number(String(question.word_level || question.jlpt || '').replace(/\D/g, '')) || 0,
        misses: (current?.misses || 0) + 1,
        sentence: `${question.sentence_before || ''}${question.sentence_target || word}${question.sentence_after || ''}`,
      });
    } else if (current) {
      if (current.misses <= 1) byWord.delete(key);
      else byWord.set(key, { ...current, misses: current.misses - 1 });
    }
  });
  // The most recent misses are last, so those survive the cap
  return [...byWord.values()].slice(-MAX_MISTAKES);
}

export function pickMistakes(mistakes, count = MAX_MISTAKES_PER_QUIZ) {
  return [...mistakes].sort((a, b) => b.misses - a.misses).slice(0, count);
}

export function useMistakes() {
  const [mistakes, setMistakes] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.mistakes, JSON.stringify(mistakes));
    } catch {
      /* quota */
    }
  }, [mistakes]);

  const recordAnswers = useCallback((questions, answers) => {
    setMistakes((current) => applyAnswers(current, questions, answers));
  }, []);
  const replaceMistakes = useCallback((next) => setMistakes(normalizeMistakes(next)), []);

  return { mistakes, recordAnswers, replaceMistakes };
}
