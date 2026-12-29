import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const limit = vi.fn();
vi.mock('@upstash/redis', () => ({ Redis: class {} }));
vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow() {}
    static fixedWindow() {}
    limit = limit;
  },
}));

const body = JSON.stringify({ selections: [{ kanji: '日', words: ['日本'] }] });

describe('request guards', () => {
  let app;

  beforeEach(async () => {
    vi.resetModules();
    ['VERCEL', 'TRUST_PROXY', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'ANTHROPIC_API_KEY']
      .forEach((name) => vi.stubEnv(name, undefined));
    ({ app } = await import('../app.js'));
    // The app reads a local .env on import
    vi.stubEnv('ANTHROPIC_API_KEY', undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  const post = (headers = {}, content = body, address = '1.1.1.1') => app.request(
    '/api/generate-reading-quiz',
    { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: content },
    { incoming: { socket: { remoteAddress: address } } },
  );
  const codeOf = async (response) => (await response.json()).code;
  const spam = async (headersFor) => {
    const statuses = [];
    for (let index = 0; index < 11; index += 1) statuses.push((await post(headersFor(index), '{}')).status);
    return statuses.at(-1);
  };

  it('blocks requests that another site sends', async () => {
    expect(await codeOf(await post({ 'Sec-Fetch-Site': 'cross-site' }))).toBe('cross_site_request');
    expect(await codeOf(await post({ Origin: 'https://evil.example', Host: 'atlas.example' }))).toBe('cross_site_request');
  });

  it('accepts requests from its own pages and from tools', async () => {
    expect(await codeOf(await post({ 'Sec-Fetch-Site': 'same-origin' }))).toBe('missing_api_key');
    expect(await codeOf(await post({ Origin: 'https://atlas.example', Host: 'atlas.example' }))).toBe('missing_api_key');
    expect(await codeOf(await post())).toBe('missing_api_key');
  });

  it('ignores forged address headers', async () => {
    expect(await spam((index) => ({
      'X-Forwarded-For': `9.9.9.${index}`,
      'X-Real-Ip': `9.9.8.${index}`,
      'X-Vercel-Forwarded-For': `9.9.7.${index}`,
    }))).toBe(429);
  });

  it('uses the address added by a trusted proxy', async () => {
    vi.stubEnv('TRUST_PROXY', '1');
    expect(await spam((index) => ({ 'X-Forwarded-For': `9.9.9.${index}, 5.5.5.5` }))).toBe(429);
    expect((await post({ 'X-Forwarded-For': '5.5.5.6' }, '{}')).status).toBe(400);
  });

  it('refuses to spend money when Redis does not answer', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test');
    limit.mockResolvedValue({ success: true, limit: 0, remaining: 0, reset: 0, reason: 'timeout' });
    const response = await post();
    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe('rate_limit_unavailable');
  });
});

describe('readDailyLimits', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reads the current settings and falls back when a value is not a whole number', async () => {
    const { readDailyLimits } = await import('../rateLimit.js');
    vi.stubEnv('QUIZ_DAILY_LIMIT', '3');
    vi.stubEnv('QUIZ_DAILY_LIMIT_PER_PERSON', '20/day');
    expect(readDailyLimits().quiz).toEqual({ global: 3, personal: 20 });
  });
});
