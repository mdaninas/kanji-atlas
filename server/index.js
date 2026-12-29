import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';

import { app } from './app.js';

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8787);
const servesWeb = process.env.SERVE_WEB === '1';

if (servesWeb) {
  app.get('/api/*', (c) => c.notFound());
  // The same security and cache headers as on Vercel
  const { headers: rules } = JSON.parse(fs.readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  app.use('*', async (c, next) => {
    await next();
    if (!c.res.ok) return;
    rules.filter(({ source }) => new RegExp(`^${source}$`).test(c.req.path))
      .forEach(({ headers }) => headers.forEach(({ key, value }) => c.header(key, value)));
  });
  app.get('*', serveStatic({ root: fileURLToPath(new URL('../dist/', import.meta.url)) }));
}

serve({ fetch: app.fetch, hostname: HOST, port: PORT }, (info) => {
  const name = servesWeb ? 'JLPT Atlas' : 'Anthropic quiz API (Hono)';
  console.log(`${name} running at http://${info.address}:${info.port}`);
});
