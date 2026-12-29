import fs from 'node:fs';
import vm from 'node:vm';
import { expect, it } from 'vitest';

it('opens the app offline after another page of the site was visited', async () => {
  const handlers = {};
  const saved = new Map();
  let isOnline = true;
  const pages = { '/': 'app', '/chinese-data-notice.txt': 'notice' };
  vm.runInNewContext(fs.readFileSync('public/sw.js', 'utf8'), {
    URL,
    self: { location: { origin: 'https://atlas.example' }, addEventListener: (type, run) => { handlers[type] = run; } },
    caches: {
      open: async () => ({ put: async (key, response) => saved.set(key, response) }),
      match: async (key) => saved.get(key),
    },
    fetch: async ({ url }) => {
      if (!isOnline) throw new Error('offline');
      return new Response(pages[new URL(url).pathname]);
    },
  });
  const visit = async (path) => {
    let response;
    handlers.fetch({
      request: { url: `https://atlas.example${path}`, method: 'GET', mode: 'navigate' },
      respondWith: (value) => { response = value; },
    });
    const result = await response;
    await new Promise((resolve) => { setTimeout(resolve); });
    return result.text();
  };

  await visit('/');
  expect(await visit('/chinese-data-notice.txt')).toBe('notice');
  isOnline = false;
  expect(await visit('/')).toBe('app');
});
