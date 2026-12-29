import { beforeEach, describe, expect, it, vi } from 'vitest';

const parse = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/sdk', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, default: class { messages = { parse }; } };
});

import { generateKanjiQuiz, selectTargetWords } from '../kanjiReadingQuiz.js';

const deck = [
  { kanji: '日', vocab: [{ word: '日本', reading: 'にほん' }, { word: '毎日', reading: 'まいにち' }] },
  { kanji: '水', vocab: [{ word: '水', reading: 'みず' }] },
];

function reply(questions) {
  parse.mockResolvedValue({
    stop_reason: 'end_turn',
    content: [],
    parsed_output: {
      quiz_title: 'クイズ',
      questions: questions.map((question) => ({
        sentence_before: '',
        sentence_after: 'がすきです。',
        sentence_translation: 'x',
        short_explanation: '',
        reading_is_doubtful: false,
        furigana: [],
        correct_choice: '',
        other_valid_answers: [],
        distractors: [],
        ...question,
      })),
    },
  });
}

describe('generated quiz content', () => {
  beforeEach(() => parse.mockReset());

  it('never offers another correct reading as a wrong choice', async () => {
    reply([
      // Known to the dataset, even when Claude does not declare it
      { target_vocab: '日本', distractors: ['にっぽん', 'ひほん', 'にちほん', 'ひもと'] },
      // Declared by Claude only
      { target_vocab: '水', other_valid_answers: ['すい'], distractors: ['すい', 'みす', 'みつ', 'もず'] },
    ]);
    const { questions } = await generateKanjiQuiz({ deck, questionCount: 2 });
    const choicesFor = (word) => Object.values(questions.find((q) => q.target_vocab === word).choices).sort();
    expect(choicesFor('日本')).toEqual(['にほん', 'ひほん', 'にちほん', 'ひもと'].sort());
    expect(choicesFor('水')).toEqual(['みず', 'みす', 'みつ', 'もず'].sort());
    questions.forEach((question) => {
      expect(question.choices[question.answer]).toBe(question.answer_reading);
      expect(question).not.toHaveProperty('distractors');
    });
  });

  it.each([
    ['明日', 'あした', '日', 'みょうにち'],
    ['大人', 'おとな', '人', 'だいにん'],
    ['一日', 'いちにち', '日', 'ついたち'],
  ])('drops the other reading of %s that Claude did not declare', async (word, reading, kanji, other) => {
    reply([{ target_vocab: word, distractors: [other, 'あいう', 'かきく', 'さしす'] }]);
    const { questions } = await generateKanjiQuiz({ deck: [{ kanji, vocab: [{ word, reading }] }], questionCount: 1 });
    expect(Object.values(questions[0].choices)).toContain(reading);
    expect(Object.values(questions[0].choices)).not.toContain(other);
  });

  it('keeps a natural sentence that uses only the target word', async () => {
    reply([{ target_vocab: '水', sentence_before: 'つめたい', sentence_after: 'をのみます。', sentence_translation: 'Minum air dingin.', distractors: ['みす', 'みつ', 'もず'] }]);
    const { questions } = await generateKanjiQuiz({ deck: [deck[1]], questionCount: 1 });
    expect(questions[0]).toMatchObject({
      sentence_before: 'つめたい',
      sentence_target: '水',
      sentence_after: 'をのみます。',
      sentence_translation: 'Minum air dingin.',
      sentence_vocab_words: ['水'],
    });
  });

  it('names every target word in the prompt', async () => {
    reply(['日本', '毎日', '水'].map((word) => ({ target_vocab: word, distractors: ['あい', 'うえ', 'えき'] })));
    const { questions } = await generateKanjiQuiz({ deck, questionCount: 10 });
    expect(questions).toHaveLength(3);
    const prompt = parse.mock.calls[0][0].messages[0].content;
    expect(['日本', '水', '毎日'].map((word) => prompt.indexOf(`"word":"${word}"`))).toSatisfy(
      (positions) => positions[0] > 0 && positions[0] < positions[1] && positions[1] < positions[2],
    );
  });

  it('skips a word whose reading Claude doubts', async () => {
    const distractors = ['あい', 'うえ', 'えき'];
    reply([{ target_vocab: '日本', distractors, reading_is_doubtful: true }, { target_vocab: '水', distractors }]);
    const { questions } = await generateKanjiQuiz({ deck, questionCount: 2 });
    expect(questions.map((question) => question.target_vocab)).toEqual(['水']);
  });

  it('corrects a wrong reading from an old browser cache and refuses rare readings', async () => {
    reply([{ target_vocab: '日付', distractors: ['あい', 'うえ', 'えき'] }]);
    const { questions } = await generateKanjiQuiz({ deck: [{ kanji: '付', vocab: [{ word: '日付', reading: 'かづけ' }] }] });
    expect(questions[0].answer_text).toBe('ひづけ');
    await expect(generateKanjiQuiz({ deck: [{ kanji: '銃', vocab: [{ word: '銃', reading: 'つつ' }] }] })).rejects.toThrow();
  });

  it('sends only the sentence rules of the levels in the quiz', async () => {
    reply([{ target_vocab: '復旧', distractors: ['あい', 'うえ', 'えき'] }]);
    await generateKanjiQuiz({ deck: [{ kanji: '復', vocab: [{ word: '復旧', reading: 'ふっきゅう' }] }] });
    const prompt = parse.mock.calls[0][0].messages[0].content;
    expect(prompt).toContain('- N1:');
    expect(prompt).not.toContain('- N5:');
  });

  it('keeps furigana for the sentence but not for the target word', async () => {
    reply([{
      target_vocab: '水',
      sentence_before: '冷たい',
      sentence_after: 'を飲む。',
      furigana: [{ text: '冷', reading: 'つめ' }, { text: '水', reading: 'みず' }, { text: '山', reading: 'やま' }],
      distractors: ['みす', 'みつ', 'もず'],
    }]);
    const { questions } = await generateKanjiQuiz({ deck: [deck[1]] });
    expect(questions[0].furigana).toEqual([{ text: '冷', reading: 'つめ' }]);
  });

  it.each([
    ['writing', '', ['日木', '目本', '日体'], '日本'],
    ['context', '', ['外国', '学校', '電車'], '日本'],
    ['synonym', 'この国', ['あの山', 'その川', 'この町'], 'この国'],
  ])('builds a %s question', async (questionType, correct, distractors, answer) => {
    reply([{ target_vocab: '日本', correct_choice: correct, distractors: ['日本', ...distractors] }]);
    const quiz = await generateKanjiQuiz({ deck: [deck[0]], questionType, questionCount: 1 });
    expect(quiz.question_type).toBe(questionType);
    expect(quiz.questions[0].choices[quiz.questions[0].answer]).toBe(answer);
    expect(Object.values(quiz.questions[0].choices).sort()).toEqual([answer, ...distractors].sort());
  });

  it('drops a question whose sentence gives the answer away', async () => {
    reply([{ target_vocab: '日本', sentence_before: '日本の', distractors: ['外国', '学校', '電車'] }]);
    await expect(generateKanjiQuiz({ deck: [deck[0]], questionType: 'context', questionCount: 1 })).rejects.toThrow();
  });
});

describe('selectTargetWords', () => {
  it('takes turns between kanji and skips words they share', () => {
    const shared = [
      { kanji: '一', vocab: [{ word: '一日' }, { word: '一人' }, { word: '一つ' }] },
      { kanji: '日', vocab: [{ word: '一日' }, { word: '毎日' }] },
    ];
    expect(selectTargetWords(shared, 10)).toEqual(['一日', '毎日', '一人', '一つ']);
    expect(selectTargetWords(shared, 3)).toEqual(['一日', '毎日', '一人']);
  });
});
