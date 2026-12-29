import { classifyQuizError, resolveQuizErrorKey } from './utils.js';

const TIMEOUT_MS = 60_000;

/**
 * Post to one of our API routes. Resolves with the JSON reply, or with null when the
 * caller aborted. Rejects with an error that carries `messageKey` and `retryAfter`.
 */
export async function postToApi(path, body, controller = new AbortController()) {
  let data = null;
  let httpStatus = 0;
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);

  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    httpStatus = response.status;
    const text = await response.text();
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok || !data) throw new Error(data?.error || 'Request failed.');
    return data;
  } catch (cause) {
    if (cause.name === 'AbortError' && !timedOut) return null;
    const errorKey = timedOut ? 'quizErrorTimeout' : classifyQuizError(cause, data, httpStatus);
    const error = new Error(cause.message);
    error.messageKey = resolveQuizErrorKey(errorKey);
    error.retryAfter = data?.retryAfter;
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function describeApiError(t, error) {
  if (error.messageKey === 'quizErrorRateLimit' && error.retryAfter) {
    return t('quizErrorRateLimitRetry', { seconds: error.retryAfter });
  }
  return t(error.messageKey || 'quizError');
}
