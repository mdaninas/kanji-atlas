import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TEXT } from '../constants.js';
import { LANGUAGES } from '../languages.js';
import { isQuizReading, RARE_READING_PAIRS } from '../quizReadings.js';
import { parseCsvLine } from '../utils/csv.js';

const rows = (folder) => [5, 4, 3, 2, 1].flatMap((level) =>
  fs.readFileSync(`Data/Vocabulary/${folder}/n${level}_vocab_cleaned.csv`, 'utf8')
    .replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1).map(parseCsvLine)
    .map(([word, reading]) => `${level} ${word}=${reading}`));

describe('vocabulary readings', () => {
  const indonesian = rows('Indonesian');
  const pairs = new Set(indonesian.map((row) => row.slice(2)));

  it.each([
    ['日付', 'かづけ', 'ひづけ'], ['伯父', 'おじいさん', 'おじ'], ['途中', 'つちゅう', 'とちゅう'],
    ['灰皿', 'はいさら', 'はいざら'], ['復旧', 'ふくきゅう', 'ふっきゅう'], ['一筋', 'ひとすき', 'ひとすじ'],
    ['愛憎', 'あいにく', 'あいぞう'], ['消極的', 'しょうきょくて', 'しょうきょくてき'], ['音色', 'おんいろ', 'ねいろ'],
  ])('reads %s correctly', (word, wrong, right) => {
    expect(pairs.has(`${word}=${wrong}`)).toBe(false);
    expect(pairs.has(`${word}=${right}`)).toBe(true);
  });

  it('keeps rare readings out of the quiz, and lists only pairs that exist', () => {
    expect(isQuizReading('銃', 'つつ')).toBe(false);
    expect(isQuizReading('銃', 'じゅう')).toBe(true);
    expect(RARE_READING_PAIRS.filter((pair) => !pairs.has(pair.join('=')))).toEqual([]);
  });

  it.each(LANGUAGES.map(({ vocabFolder }) => vocabFolder))('has the same words and readings in %s', (folder) => {
    expect(rows(folder)).toEqual(indonesian);
  });
});

it('has every interface text in every language', () => {
  const keys = Object.keys(TEXT.en).sort();
  LANGUAGES.filter(({ value }) => value !== 'en').forEach(({ value }) => {
    expect(keys.filter((key) => !(key in TEXT[value])), value).toEqual([]);
  });
});
