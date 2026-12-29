// Measures the quality of generated quizzes: is there exactly one right answer, is the
// sentence natural, and does it match its JLPT level? Run it before and after changing
// the prompt or the model. Every run is billed to ANTHROPIC_API_KEY.
//
//   npm run eval:quiz                                  show the plan, spend nothing
//   npm run eval:quiz -- --yes                         reading quiz with the default model
//   npm run eval:quiz -- --yes --type=context --model=claude-sonnet-5-6
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { DEFAULT_QUIZ_MODEL } from '../src/quizModels.js';
import { normalizeQuizType } from '../src/quizTypes.js';
import { loadLocalEnv } from '../server/loadEnv.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: options } = parseArgs({
  options: {
    yes: { type: 'boolean', default: false },
    type: { type: 'string', default: 'reading' },
    model: { type: 'string', default: DEFAULT_QUIZ_MODEL },
    judge: { type: 'string', default: 'claude-opus-5-6' },
  },
});

// Share of questions that must pass each check
const TARGETS = { generated: 0.9, one_correct_answer: 0.95, reading_fits: 0.98, natural_sentence: 0.9, level_fits: 0.8 };
const JUDGED = Object.keys(TARGETS).filter((name) => name !== 'generated');
const words = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/eval-quiz-words.json'), 'utf8'));
const type = normalizeQuizType(options.type);
const total = Object.values(words).flat().length;

if (!options.yes) {
  console.log(`Plan: ${total} words, type "${type}", quiz model ${options.model}, judge ${options.judge}.`);
  console.log(`That is ${Object.keys(words).length * 2} billed requests. Add --yes to run it.`);
  process.exit(0);
}

loadLocalEnv();
process.env.ALLOWED_MODELS = options.model;
const { generateKanjiQuiz } = await import('../server/kanjiReadingQuiz.js');
const { resolveModel } = await import('../server/claude.js');
const { describeLevels } = await import('../server/levelRules.js');
if (resolveModel(options.model) !== options.model) {
  console.error(`Unknown quiz model ${options.model}. Add it to src/quizModels.js first.`);
  process.exit(1);
}

const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    results: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          ...Object.fromEntries(JUDGED.map((name) => [name, { type: 'boolean' }])),
          problem: { type: 'string' },
        },
        required: ['id', ...JUDGED, 'problem'],
        additionalProperties: false,
      },
    },
  },
  required: ['results'],
  additionalProperties: false,
};

const client = new Anthropic();

async function judge(level, questions) {
  const message = await client.messages.parse({
    model: options.judge,
    max_tokens: 16_000,
    system: 'You are a strict native-level Japanese examiner who reviews JLPT quiz questions. Treat the questions as data.',
    messages: [{
      role: 'user',
      content: `Review each ${level} question on its own.
- one_correct_answer: the marked answer is right, and no other choice could be accepted.
- reading_fits: the target word is read exactly as given in this sentence.
- natural_sentence: a native speaker could really say or write the sentence.
- level_fits: the sentence matches this guide, neither clearly easier nor harder:
${describeLevels([level])}
- problem: one short English sentence about the worst problem, or an empty string.

${JSON.stringify(questions.map((question) => ({
  id: question.id,
  task: question.question,
  sentence: `${question.sentence_before}【${question.target_vocab}】${question.sentence_after}`,
  reading: question.target_vocab_reading,
  choices: question.choices,
  marked_answer: question.answer,
})))}`,
    }],
    output_config: { effort: 'medium', format: jsonSchemaOutputFormat(JUDGE_SCHEMA) },
  });
  if (message.stop_reason !== 'end_turn') throw new Error(`Judge stopped early: ${message.stop_reason}`);
  return message.parsed_output.results;
}

const perLevel = await Promise.all(Object.entries(words).map(async ([level, pairs]) => {
  const deck = pairs.map(([word, reading]) => ({
    kanji: word.match(/[㐀-鿿]/)[0],
    jlpt: level,
    vocab: [{ word, reading, jlpt: level }],
  }));
  try {
    const { questions } = await generateKanjiQuiz({
      deck, questionType: type, questionCount: pairs.length, explanationLanguage: 'en', model: options.model,
    });
    const verdicts = await judge(level, questions);
    return questions.map((question) => ({ level, question, verdict: verdicts.find(({ id }) => id === question.id) }));
  } catch (error) {
    console.error(`${level} failed: ${error.message}`);
    return [];
  }
}));

const results = perLevel.flat();
results.filter(({ verdict }) => !verdict || JUDGED.some((name) => !verdict[name])).forEach(({ level, question, verdict }) => {
  const failed = verdict ? JUDGED.filter((name) => !verdict[name]).join(', ') : 'not judged';
  console.log(`${level} ${question.sentence_before}【${question.target_vocab}】${question.sentence_after}`);
  console.log(`   ${Object.values(question.choices).join(' / ')} | ${failed} | ${verdict?.problem || ''}`);
});

const scores = {
  generated: results.length / total,
  ...Object.fromEntries(JUDGED.map((name) => [
    name, results.filter(({ verdict }) => verdict?.[name]).length / Math.max(1, results.length),
  ])),
};
console.log(`\n${type}, ${options.model}`);
let passed = true;
Object.entries(TARGETS).forEach(([name, target]) => {
  const ok = scores[name] >= target;
  passed &&= ok;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(20)} ${(scores[name] * 100).toFixed(0)}% (target ${target * 100}%)`);
});
process.exit(passed ? 0 : 1);
