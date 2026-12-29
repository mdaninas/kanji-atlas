import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { DEFAULT_QUIZ_MODEL, DEFAULT_QUIZ_MODELS, QUIZ_MODELS, migrateQuizModelId } from '../src/quizModels.js';

let anthropicClient;

export const SUPPORTED_MODELS = Object.freeze(QUIZ_MODELS.map(({ value }) => value));
export const DEFAULT_MODEL = DEFAULT_QUIZ_MODEL;

export function getAllowedModels() {
  const envList = process.env.ALLOWED_MODELS?.split(',')
    .map((item) => migrateQuizModelId(item.trim()))
    .filter(Boolean);
  if (envList?.length) {
    return SUPPORTED_MODELS.filter((model) => envList.includes(model));
  }
  // The owner's ANTHROPIC_MODEL counts as opting in to that model.
  const envModel = migrateQuizModelId(process.env.ANTHROPIC_MODEL);
  return SUPPORTED_MODELS.filter(
    (model) => model === envModel || DEFAULT_QUIZ_MODELS.some(({ value }) => value === model),
  );
}

export function resolveModel(requestedModel) {
  const pool = getAllowedModels();
  const model = migrateQuizModelId(requestedModel);
  if (pool.includes(model)) return model;
  const envModel = migrateQuizModelId(process.env.ANTHROPIC_MODEL);
  if (pool.includes(envModel)) return envModel;
  return pool[0] || DEFAULT_MODEL;
}

export const EXPLANATION_LANGUAGES = {
  id: { name: 'Indonesian', style: 'Use natural Indonesian.' },
  en: { name: 'English', style: 'Use natural English.' },
  'zh-Hans': { name: 'Simplified Chinese', style: 'Use natural Simplified Chinese (简体中文).' },
  tl: { name: 'Tagalog', style: 'Use natural Tagalog.' },
  vi: { name: 'Vietnamese', style: 'Use natural Vietnamese (tiếng Việt) with diacritics.' },
};

export function asString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** Keep the readings that really annotate a kanji word in the text. */
export function cleanFurigana(value, text) {
  const seen = new Set();
  return (Array.isArray(value) ? value : [])
    .map((item) => ({ text: asString(item?.text), reading: asString(item?.reading) }))
    .filter((item) => {
      if (!/[㐀-鿿々]/.test(item.text) || !/^[ぁ-ゖー]+$/.test(item.reading)) return false;
      if (seen.has(item.text) || !text.includes(item.text)) return false;
      seen.add(item.text);
      return true;
    });
}

/** One paid request. Returns the JSON object that Claude wrote for the schema. */
export async function askClaude({ label, model, system, prompt, schema, maxTokens }) {
  const { thinking, effort } = QUIZ_MODELS.find(({ value }) => value === model);
  // Load credentials after the local API has read .env. A retry would be billed
  // again and outlast the 60s function limit.
  anthropicClient ??= new Anthropic({ timeout: 55_000, maxRetries: 0 });
  const message = await anthropicClient.messages.parse({
    model,
    thinking: { type: thinking },
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: prompt }],
    output_config: { effort, format: jsonSchemaOutputFormat(schema) },
  });

  if (message.usage) {
    console.log(`[${label}] token usage`, JSON.stringify(message.usage));
  }
  if (message.stop_reason && message.stop_reason !== 'end_turn') {
    throw new Error(`Claude stopped early: ${message.stop_reason}`);
  }
  if (!message.parsed_output) {
    throw new Error('Claude returned no structured output.');
  }
  return message.parsed_output;
}
