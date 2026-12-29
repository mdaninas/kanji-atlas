// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuizModal } from '../../components/QuizModal.jsx';

const question = (id) => ({
  id,
  type: 'reading',
  question: 'q',
  target_vocab: '日本',
  target_vocab_reading: 'にほん',
  sentence_before: '',
  sentence_after: 'です。',
  choices: { A: 'にほん', B: 'ひほん', C: 'にぼん', D: 'じほん' },
  answer: 'A',
  answer_reading: 'にほん',
});

function open(answers = {}) {
  const questions = [question('q1'), question('q2')];
  const quiz = {
    randomVocabDeck: [{ character: '日', jlpt: 5, meanings: ['day'], onReadings: [], kunReadings: [], vocab: [] }],
    readingQuiz: { quiz_title: 'quiz', questions },
    quizAnswers: answers,
    activeQuestionIndex: 0,
    setActiveQuestionIndex: vi.fn(),
    preferredVocabLevelsLocal: [],
    questions,
    activeQuestion: questions[0],
    allAnswered: false,
    handleAnswer: vi.fn(),
    handleNext: vi.fn(),
  };
  render(createElement(QuizModal, {
    t: (key) => key,
    language: 'en',
    quiz,
    selectedStudySet: [],
    quizModel: 'claude-haiku-5-5',
    onClose: vi.fn(),
  }));
  return quiz;
}

const choice = (index) => screen.getAllByText('にほん', { selector: '.choiceList span' })[index].closest('button');
// fireEvent returns false when the page cancelled the key, which stops the button from being pressed
const press = (element, key) => fireEvent.keyDown(element, { key });

describe('QuizModal keyboard', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('leaves Enter and Space to a focused button', () => {
    const quiz = open({ q1: 'B' });
    const close = screen.getAllByText('close').at(-1);
    expect(press(close, 'Enter')).toBe(true);
    expect(press(close, ' ')).toBe(true);
    expect(press(choice(1), 'Enter')).toBe(true);
    expect(quiz.handleNext).not.toHaveBeenCalled();
  });

  it('moves on with Enter after an answer, also while the chosen answer has focus', () => {
    const quiz = open({ q1: 'A' });
    press(choice(0), 'Enter');
    press(document.body, 'Enter');
    expect(quiz.handleNext).toHaveBeenCalledTimes(2);
  });

  it('answers with letters and numbers', () => {
    const quiz = open();
    press(document.body, 'b');
    press(document.body, '1');
    expect(quiz.handleAnswer.mock.calls).toEqual([['q1', 'B'], ['q1', 'A']]);
  });
});
