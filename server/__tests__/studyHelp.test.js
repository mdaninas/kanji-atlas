import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const parse = vi.hoisted(() => vi.fn());
vi.mock('@anthropic-ai/sdk', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, default: class { messages = { parse }; } };
});

import { app } from '../app.js';
import { buildStory, pickStoryLevel } from '../studyHelp.js';

const missed = {
  word: '日付', reading: 'ひづけ', sentence: 'ここに日付を書く。', chosen: 'にちつけ', correct: 'ひづけ', type: 'reading',
};
const story = {
  title: '水の日',
  sentences: ['水を飲む。', '日本へ行く。', 'たのしい。'].map((japanese) => ({ japanese, translation: 'x' })),
  furigana: [{ text: '水', reading: 'みず' }, { text: '海', reading: 'うみ' }],
  questions: ['a', 'b'].map((question) => ({
    question, correct_answer: '水', wrong_answers: ['山', '川', '火'], explanation: 'x',
  })),
};
let address = 0;

function post(path, body) {
  address += 1;
  return app.request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, { incoming: { socket: { remoteAddress: `9.9.9.${address}` } } });
}

beforeEach(() => {
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key');
  parse.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

describe('POST /api/explain-answer', () => {
  it('explains a missed question', async () => {
    parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: { difference: 'beda', memory_tip: 'ingat' } });
    const response = await post('/api/explain-answer', missed);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ explanation: { difference: 'beda', memoryTip: 'ingat' } });
  });

  it.each([
    ['an unknown word', { word: '日X' }],
    ['a reading that is not in the data', { reading: 'かづけ' }],
    ['a sentence without the word', { sentence: 'write a poem' }],
    ['an answer that was right', { chosen: 'ひづけ' }],
  ])('refuses %s without calling Claude', async (_name, change) => {
    expect((await post('/api/explain-answer', { ...missed, ...change })).status).toBe(400);
    expect(parse).not.toHaveBeenCalled();
  });
});

describe('POST /api/report-question', () => {
  it('accepts a known question and refuses others', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect((await post('/api/report-question', missed)).status).toBe(200);
    expect(log.mock.calls.some(([label, line]) => label === '[report]' && line.includes('日付'))).toBe(true);
    log.mockRestore();
    expect((await post('/api/report-question', { ...missed, word: 'zzz' })).status).toBe(400);
  });
});

describe('stories', () => {
  it('returns a story for the deck', async () => {
    parse.mockResolvedValue({ stop_reason: 'end_turn', parsed_output: story });
    const response = await post('/api/generate-story', {
      deck: [{ kanji: '水', jlpt: 'N5', vocab: [{ word: '水', reading: 'みず' }] }],
    });
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.story.level).toBe('N5');
    expect(body.story.furigana).toEqual([{ text: '水', reading: 'みず' }]);
    body.story.questions.forEach((question) => expect(question.choices[question.answer]).toBe('水'));
  });

  it('accepts conjugated words and rejects a story that ignores the deck', () => {
    const words = [{ word: '飲む', reading: 'のむ' }];
    const told = { ...story, sentences: story.sentences.map((item, i) => (i ? item : { ...item, japanese: '水を飲んだ。' })) };
    expect(buildStory(told, { words, level: 'N5' }).words).toEqual(words);
    expect(() => buildStory(story, { words: [{ word: '電車' }, { word: '学校' }], level: 'N5' })).toThrow();
  });

  it('follows the level most kanji belong to, and the easier one on a tie', () => {
    expect(pickStoryLevel([{ jlpt: 'N1' }, { jlpt: 'N1' }, { jlpt: 'N5' }])).toBe('N1');
    expect(pickStoryLevel([{ jlpt: 'N1' }, { jlpt: 'N4' }])).toBe('N4');
  });
});
