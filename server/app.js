import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
} from '@anthropic-ai/sdk';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { normalizeLanguage } from '../src/languages.js';

import { DEFAULT_MODEL, getAllowedModels, resolveModel } from './claude.js';
import { generateKanjiQuiz, prepareQuizDeck } from './kanjiReadingQuiz.js';
import { loadLocalEnv } from './loadEnv.js';
import { buildServerDeck } from './vocabLookup.js';
import { checkRateLimit, isProductionWithoutUpstash, saveReport, spendDailyQuota } from './rateLimit.js';
import { explainAnswer, generateStory, readMissedAnswer } from './studyHelp.js';

loadLocalEnv();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packageVersion = (() => {
  try {
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'),
    );
    return packageJson.version || process.env.npm_package_version || '0.0.0';
  } catch {
    return process.env.npm_package_version || '0.0.0';
  }
})();

export const app = new Hono();

app.use('*', async (c, next) => {
  const requestId = randomUUID();
  c.set('requestId', requestId);
  c.header('X-Request-Id', requestId);

  const start = Date.now();
  console.log(`[${requestId}] --> ${c.req.method} ${c.req.path}`);

  await next();

  const elapsed = Date.now() - start;
  console.log(
    `[${requestId}] <-- ${c.req.method} ${c.req.path} ${c.res.status} ${elapsed}ms`,
  );
});

function getClientIp(c) {
  const vercelForwarded = c.req.header('x-vercel-forwarded-for');
  if (vercelForwarded) {
    const first = vercelForwarded.split(',')[0].trim();
    if (first) {
      return first;
    }
  }
  const realIp = c.req.header('x-real-ip');
  if (realIp) {
    const trimmed = realIp.trim();
    if (trimmed) {
      return trimmed;
    }
  }
  const forwarded = c.req.header('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) {
      return first;
    }
  }
  return 'unknown';
}

async function verifyTurnstileToken(token) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ secret, response: token }),
    });
    const payload = await response.json();
    return Boolean(payload.success);
  } catch {
    return false;
  }
}

function getAnthropicErrorType(error) {
  return error?.error?.error?.type || error?.error?.type || error?.type || '';
}

function getAnthropicErrorResponse(error) {
  const errorType = getAnthropicErrorType(error);

  if (error?.status === 529 || errorType === 'overloaded_error') {
    return {
      body: {
        code: 'anthropic_overloaded',
        error: 'Anthropic API is temporarily overloaded. Try again shortly.',
      },
      status: 503,
    };
  }

  if (error instanceof AuthenticationError) {
    return {
      body: { code: 'anthropic_auth_error', error: 'Anthropic API key was rejected.' },
      status: 502,
    };
  }

  if (error instanceof PermissionDeniedError) {
    return {
      body: {
        code: 'anthropic_permission_error',
        error: 'Anthropic API key does not have access to this model.',
      },
      status: 502,
    };
  }

  if (error instanceof NotFoundError) {
    return {
      body: { code: 'anthropic_model_error', error: 'Anthropic model is unavailable.' },
      status: 502,
    };
  }

  if (error instanceof RateLimitError) {
    return {
      body: { code: 'rate_limited', error: 'Anthropic API rate limit hit.' },
      status: 429,
    };
  }

  if (error instanceof APIConnectionError || error instanceof APIConnectionTimeoutError) {
    return {
      body: { code: 'quiz_generation_failed', error: 'Failed to connect to Anthropic API.' },
      status: 503,
    };
  }

  if (error instanceof APIError) {
    if (error.status === 401 || errorType === 'authentication_error') {
      return {
        body: { code: 'anthropic_auth_error', error: 'Anthropic API key was rejected.' },
        status: 502,
      };
    }
    if (error.status === 403 || errorType === 'permission_error') {
      return {
        body: {
          code: 'anthropic_permission_error',
          error: 'Anthropic API key does not have access to this model.',
        },
        status: 502,
      };
    }
    if (error.status === 404 || errorType === 'not_found_error') {
      return {
        body: { code: 'anthropic_model_error', error: 'Anthropic model is unavailable.' },
        status: 502,
      };
    }
    if (error.status === 429 || errorType === 'rate_limit_error') {
      return {
        body: { code: 'rate_limited', error: 'Anthropic API rate limit hit.' },
        status: 429,
      };
    }
  }

  return null;
}

const LIMITED_PATHS = [
  '/api/generate-reading-quiz',
  '/api/generate-story',
  '/api/explain-answer',
  '/api/report-question',
];

app.on(
  'POST',
  LIMITED_PATHS,
  bodyLimit({
    maxSize: 32 * 1024,
    onError: (c) => c.json({ code: 'body_too_large', error: 'Request body is too large.' }, 413),
  }),
);

app.on('POST', LIMITED_PATHS, async (c, next) => {
  if (isProductionWithoutUpstash()) {
    return c.json(
      {
        code: 'rate_limit_unconfigured',
        error: 'Production requires UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN.',
      },
      503,
    );
  }

  const requestId = c.get('requestId');
  const ip = getClientIp(c);
  let result;
  try {
    result = await checkRateLimit(ip);
  } catch (error) {
    console.error(`[${requestId}] rate limit backend error`, error);
    return c.json(
      { code: 'rate_limit_unavailable', error: 'Rate limit service unavailable.' },
      503,
    );
  }

  c.header('X-RateLimit-Limit', String(result.limit));
  c.header('X-RateLimit-Remaining', String(result.remaining));

  if (!result.success) {
    const retryAfter = result.retryAfter ?? 0;
    console.log(`[${requestId}] rate limited ip=${ip} retryAfter=${retryAfter}s`);
    c.header('Retry-After', String(retryAfter));
    return c.json(
      {
        code: 'rate_limited',
        error: `Too many requests. Try again in ${retryAfter}s.`,
        retryAfter,
      },
      429,
    );
  }

  await next();
});

app.onError((error, c) => {
  const requestId = c.get('requestId') || '-';
  console.error(`[${requestId}] [api]`, error);

  if (error.name === 'SyntaxError') {
    return c.json({ error: 'Request body must be valid JSON.' }, 400);
  }
  return c.json(
    { code: 'quiz_generation_failed', error: 'Failed to generate a valid quiz from the selected vocabulary.' },
    500,
  );
});

app.notFound((c) => c.json({ error: 'Not found.' }, 404));

app.get('/api/health', (c) => {
  return c.json({
    ok: true,
    supportedModels: getAllowedModels(),
    model: resolveModel(process.env.ANTHROPIC_MODEL) || DEFAULT_MODEL,
  });
});

app.get('/api/version', (c) => {
  return c.json({
    name: 'jlpt-kanji-api',
    version: packageVersion,
    model: resolveModel(process.env.ANTHROPIC_MODEL) || DEFAULT_MODEL,
  });
});

async function readBody(c) {
  try {
    const body = await c.req.json();
    return body && typeof body === 'object' ? body : {};
  } catch {
    return null;
  }
}

function readDeck(body, language) {
  try {
    const deck = Array.isArray(body.selections) && body.selections.length > 0
      ? buildServerDeck(body.selections, language)
      : body.deck;
    return prepareQuizDeck(deck, language);
  } catch {
    return [];
  }
}

/** Every check that must pass before money is spent. Returns the response that blocks, or null. */
async function blockBeforePaying(c, kind, body) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return c.json({ code: 'missing_api_key', error: 'ANTHROPIC_API_KEY is not configured.' }, 500);
  }
  if (!(await verifyTurnstileToken(body.turnstileToken))) {
    return c.json({ code: 'bot_verification_failed', error: 'Bot verification failed.' }, 403);
  }
  return blockOverDailyQuota(c, kind);
}

async function blockOverDailyQuota(c, kind) {
  let daily;
  try {
    daily = await spendDailyQuota(kind, getClientIp(c));
  } catch (error) {
    console.error(`[${c.get('requestId')}] rate limit backend error`, error);
    return c.json({ code: 'rate_limit_unavailable', error: 'Rate limit service unavailable.' }, 503);
  }
  if (daily.success) return null;
  c.header('Retry-After', String(daily.retryAfter));
  return c.json(
    daily.scope === 'personal'
      ? { code: 'personal_limit_exceeded', error: 'Your daily limit has been reached.', retryAfter: daily.retryAfter }
      : { code: 'daily_limit_exceeded', error: 'The daily limit has been reached.', retryAfter: daily.retryAfter },
    429,
  );
}

async function respondWithClaude(c, key, generate) {
  try {
    return c.json({ [key]: await generate() }, 200);
  } catch (error) {
    const anthropicError = getAnthropicErrorResponse(error);
    if (anthropicError) return c.json(anthropicError.body, anthropicError.status);
    console.error(`[${c.get('requestId')}] ${key} generation failed`, error);
    return c.json(
      { code: 'quiz_generation_failed', error: `Failed to generate a valid ${key}.` },
      500,
    );
  }
}

const invalidJson = (c) => c.json({ error: 'Request body must be valid JSON.' }, 400);

app.post('/api/generate-reading-quiz', async (c) => {
  const body = await readBody(c);
  if (!body) return invalidJson(c);
  const explanationLanguage = normalizeLanguage(body.explanationLanguage);
  const deck = readDeck(body, explanationLanguage);
  if (deck.length === 0) {
    return c.json({ error: 'deck must contain known kanji vocabulary.' }, 400);
  }

  return (await blockBeforePaying(c, 'quiz', body)) || respondWithClaude(c, 'quiz', () => generateKanjiQuiz({
    deck,
    questionType: body.questionType,
    questionCount: Number(body.questionCount || 10),
    explanationLanguage,
    avoidSentences: body.avoidSentences,
    model: body.model,
  }));
});

app.post('/api/generate-story', async (c) => {
  const body = await readBody(c);
  if (!body) return invalidJson(c);
  const explanationLanguage = normalizeLanguage(body.explanationLanguage);
  const deck = readDeck(body, explanationLanguage);
  if (deck.length === 0) {
    return c.json({ error: 'deck must contain known kanji vocabulary.' }, 400);
  }

  return (await blockBeforePaying(c, 'quiz', body))
    || respondWithClaude(c, 'story', () => generateStory({ deck, explanationLanguage, model: body.model }));
});

app.post('/api/explain-answer', async (c) => {
  const body = await readBody(c);
  if (!body) return invalidJson(c);
  const missed = readMissedAnswer(body);
  if (!missed) return c.json({ error: 'The answer does not match a known question.' }, 400);

  return (await blockBeforePaying(c, 'explain', body)) || respondWithClaude(c, 'explanation', () => explainAnswer({
    missed,
    explanationLanguage: body.explanationLanguage,
    model: body.model,
  }));
});

app.post('/api/report-question', async (c) => {
  const body = await readBody(c);
  if (!body) return invalidJson(c);
  const report = readMissedAnswer({ ...body, chosen: '-' });
  if (!report) return c.json({ error: 'The question is not known.' }, 400);
  const { word, reading, sentence, correct, type } = report;
  const choices = (Array.isArray(body.choices) ? body.choices : [])
    .slice(0, 4)
    .map((choice) => String(choice).slice(0, 40));

  const blocked = await blockOverDailyQuota(c, 'report');
  if (blocked) return blocked;
  try {
    await saveReport({ at: new Date().toISOString(), type, word, reading, sentence, correct, choices });
    return c.json({ ok: true }, 200);
  } catch (error) {
    console.error(`[${c.get('requestId')}] saving a report failed`, error);
    return c.json({ code: 'report_failed', error: 'The report could not be saved.' }, 503);
  }
});
