// End-to-end API tests.
// They always run against the in-memory store. If TEST_DATABASE_URL is set,
// the same tests also run against a real PostgreSQL database.
//
//   npm test
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/shortener_test npm test

const { describe, test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert');

const { createApp } = require('../src/app');
const { createLinkService } = require('../src/linkService');
const { createMemoryStore } = require('../src/stores/memoryStore');
const { createPostgresStore } = require('../src/stores/postgresStore');

const config = {
  baseUrl: '',
  shortCodeLength: 7,
  writeLimitMax: 1000,
  readLimitMax: 1000,
  rateLimitWindowMs: 60_000,
};

const stores = [['memory', () => createMemoryStore()]];
if (process.env.TEST_DATABASE_URL) {
  stores.push(['postgres', () => createPostgresStore(process.env.TEST_DATABASE_URL)]);
}

async function start(store, overrides = {}) {
  const cfg = { ...config, ...overrides };
  const linkService = createLinkService({ store, config: cfg });
  const app = createApp({ linkService, store, config: cfg });
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  return { server, base: `http://localhost:${server.address().port}` };
}

const json = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

for (const [name, makeStore] of stores) {
  describe(`URL shortener API (${name} store)`, () => {
    let store;
    let ctx;
    let base;

    before(async () => {
      store = makeStore();
      await store.init();
      ctx = await start(store);
      base = ctx.base;
    });

    after(async () => {
      ctx.server.close();
      await store.close();
    });

    beforeEach(() => store.reset());

    const create = async (body) => {
      const res = await fetch(`${base}/shorten`, json('POST', body));
      return { res, body: await res.json() };
    };

    /* ---------- Create ---------- */

    test('POST /shorten creates a short URL (201)', async () => {
      const { res, body } = await create({ url: 'https://www.example.com/some/long/url' });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(body.id, '1');
      assert.strictEqual(body.url, 'https://www.example.com/some/long/url');
      assert.match(body.shortCode, /^[A-Za-z0-9]{7}$/);
      assert.ok(!Number.isNaN(Date.parse(body.createdAt)));
      assert.strictEqual(body.createdAt, body.updatedAt);
      assert.strictEqual(body.shortUrl, `${base}/${body.shortCode}`);
      assert.strictEqual(res.headers.get('location'), `/shorten/${body.shortCode}`);
      assert.strictEqual(body.accessCount, undefined, 'accessCount only appears in stats');
    });

    test('adds https:// when the scheme is missing', async () => {
      const { body } = await create({ url: 'example.com/page' });
      assert.strictEqual(body.url, 'https://example.com/page');
    });

    test('supports custom short codes', async () => {
      const { res, body } = await create({ url: 'https://example.com', customCode: 'my-link_1' });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(body.shortCode, 'my-link_1');
    });

    test('custom code already taken returns 409', async () => {
      await create({ url: 'https://example.com', customCode: 'taken' });
      const { res, body } = await create({ url: 'https://example.org', customCode: 'taken' });
      assert.strictEqual(res.status, 409);
      assert.strictEqual(body.error.code, 'CODE_TAKEN');
    });

    test('rejects invalid input with 400', async () => {
      const cases = [
        [{}, 'URL_REQUIRED'],
        [{ url: '' }, 'URL_REQUIRED'],
        [{ url: 42 }, 'URL_REQUIRED'],
        [{ url: 'not a url' }, 'INVALID_URL'],
        [{ url: 'javascript:alert(1)' }, 'INVALID_URL'],
        [{ url: 'ftp://example.com/file' }, 'INVALID_URL'],
        [{ url: 'https://user:pass@example.com' }, 'INVALID_URL'],
        [{ url: `https://example.com/${'a'.repeat(2050)}` }, 'URL_TOO_LONG'],
        [{ url: 'https://example.com', customCode: 'a b' }, 'INVALID_CODE'],
        [{ url: 'https://example.com', customCode: 'ab' }, 'INVALID_CODE'],
        [{ url: 'https://example.com', customCode: 'shorten' }, 'RESERVED_CODE'],
      ];
      for (const [input, code] of cases) {
        const { res, body } = await create(input);
        assert.strictEqual(res.status, 400, JSON.stringify(input).slice(0, 60));
        assert.strictEqual(body.error.code, code, JSON.stringify(input).slice(0, 60));
      }
    });

    test('rejects links to the shortener itself (redirect loops)', async () => {
      const { res, body } = await create({ url: `${base}/abc1234` });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(body.error.code, 'SELF_LINK');
    });

    test('malformed JSON returns 400', async () => {
      const res = await fetch(`${base}/shorten`, json('POST', '{"url": '));
      assert.strictEqual(res.status, 400);
      assert.strictEqual((await res.json()).error.code, 'INVALID_JSON');
    });

    test('each request gets a unique short code', async () => {
      const codes = new Set();
      for (let i = 0; i < 25; i++) codes.add((await create({ url: 'https://example.com' })).body.shortCode);
      assert.strictEqual(codes.size, 25);
    });

    /* ---------- Retrieve ---------- */

    test('GET /shorten/:code returns the original URL (200)', async () => {
      const { body: created } = await create({ url: 'https://example.com/a' });
      const res = await fetch(`${base}/shorten/${created.shortCode}`);
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.url, 'https://example.com/a');
      assert.strictEqual(body.id, created.id);
    });

    test('unknown or malformed codes return 404', async () => {
      for (const code of ['nope123', 'bad%20code', 'x'.repeat(40)]) {
        const res = await fetch(`${base}/shorten/${code}`);
        assert.strictEqual(res.status, 404, code);
        assert.strictEqual((await res.json()).error.code, 'NOT_FOUND');
      }
    });

    /* ---------- Update ---------- */

    test('PUT /shorten/:code updates the URL (200)', async () => {
      const { body: created } = await create({ url: 'https://example.com/old' });
      await new Promise((r) => setTimeout(r, 15));
      const res = await fetch(`${base}/shorten/${created.shortCode}`, json('PUT', { url: 'https://example.com/new' }));
      assert.strictEqual(res.status, 200);
      const body = await res.json();
      assert.strictEqual(body.url, 'https://example.com/new');
      assert.strictEqual(body.shortCode, created.shortCode);
      assert.strictEqual(body.createdAt, created.createdAt);
      assert.ok(Date.parse(body.updatedAt) > Date.parse(created.updatedAt));
    });

    test('PUT with an invalid URL returns 400, unknown code returns 404', async () => {
      const { body: created } = await create({ url: 'https://example.com' });
      const bad = await fetch(`${base}/shorten/${created.shortCode}`, json('PUT', { url: 'nope' }));
      assert.strictEqual(bad.status, 400);
      const missing = await fetch(`${base}/shorten/missing1`, json('PUT', { url: 'https://example.com' }));
      assert.strictEqual(missing.status, 404);
    });

    /* ---------- Delete ---------- */

    test('DELETE /shorten/:code removes the link (204, then 404)', async () => {
      const { body: created } = await create({ url: 'https://example.com' });
      const res = await fetch(`${base}/shorten/${created.shortCode}`, { method: 'DELETE' });
      assert.strictEqual(res.status, 204);
      assert.strictEqual(await res.text(), '');
      assert.strictEqual((await fetch(`${base}/shorten/${created.shortCode}`)).status, 404);
      assert.strictEqual((await fetch(`${base}/shorten/${created.shortCode}`, { method: 'DELETE' })).status, 404);
    });

    /* ---------- Stats & redirects ---------- */

    test('stats count accesses from the API and redirects', async () => {
      const { body: created } = await create({ url: 'https://example.com/target' });
      const code = created.shortCode;

      let stats = await (await fetch(`${base}/shorten/${code}/stats`)).json();
      assert.strictEqual(stats.accessCount, 0);
      assert.strictEqual(stats.lastAccessedAt, null);

      await fetch(`${base}/shorten/${code}`); // API retrieve: +1
      const redirect = await fetch(`${base}/${code}`, { redirect: 'manual' }); // redirect: +1
      assert.strictEqual(redirect.status, 301);
      assert.strictEqual(redirect.headers.get('location'), 'https://example.com/target');
      assert.match(redirect.headers.get('cache-control'), /no-store/);

      // HEAD requests (link previews) and stats calls don't count
      await fetch(`${base}/${code}`, { method: 'HEAD', redirect: 'manual' });

      stats = await (await fetch(`${base}/shorten/${code}/stats`)).json();
      assert.strictEqual(stats.accessCount, 2);
      assert.ok(stats.lastAccessedAt);
      assert.deepStrictEqual(Object.keys(stats).slice(0, 6), ['id', 'url', 'shortCode', 'createdAt', 'updatedAt', 'accessCount']);
      assert.strictEqual(stats.clicksByDay.length, 7);
      assert.strictEqual(stats.clicksByDay.at(-1).clicks, 2);
      assert.strictEqual(stats.clicksByDay[0].clicks, 0);
    });

    test('concurrent visits are all counted', async () => {
      const { body: created } = await create({ url: 'https://example.com' });
      await Promise.all(
        Array.from({ length: 20 }, () => fetch(`${base}/${created.shortCode}`, { redirect: 'manual' }))
      );
      const stats = await (await fetch(`${base}/shorten/${created.shortCode}/stats`)).json();
      assert.strictEqual(stats.accessCount, 20);
    });

    test('stats for an unknown code return 404', async () => {
      assert.strictEqual((await fetch(`${base}/shorten/missing1/stats`)).status, 404);
    });

    test('unknown short link shows the 404 page', async () => {
      const res = await fetch(`${base}/doesNotExist`, { redirect: 'manual' });
      assert.strictEqual(res.status, 404);
      assert.match(res.headers.get('content-type'), /html/);
    });

    test('"code+" redirects to the preview page', async () => {
      const { body: created } = await create({ url: 'https://example.com' });
      const res = await fetch(`${base}/${created.shortCode}+`, { redirect: 'manual' });
      assert.strictEqual(res.status, 302);
      assert.strictEqual(res.headers.get('location'), `/?preview=${created.shortCode}`);
      const stats = await (await fetch(`${base}/shorten/${created.shortCode}/stats`)).json();
      assert.strictEqual(stats.accessCount, 0, 'preview does not count as a visit');
    });

    /* ---------- Extras ---------- */

    test('QR code endpoint returns an SVG', async () => {
      const { body: created } = await create({ url: 'https://example.com' });
      const res = await fetch(`${base}/shorten/${created.shortCode}/qr`);
      assert.strictEqual(res.status, 200);
      assert.match(res.headers.get('content-type'), /image\/svg\+xml/);
      assert.match(await res.text(), /<svg/);
    });

    test('health check and frontend are served', async () => {
      const health = await (await fetch(`${base}/health`)).json();
      assert.deepStrictEqual(health, { status: 'ok', database: name });
      const page = await fetch(`${base}/`);
      assert.strictEqual(page.status, 200);
      assert.match(await page.text(), /Snip/);
      assert.strictEqual((await fetch(`${base}/shorten`)).status, 404);
    });
  });
}

test('rate limiter blocks too many writes with 429', async () => {
  const store = createMemoryStore();
  const ctx = await start(store, { writeLimitMax: 2 });
  const post = () => fetch(`${ctx.base}/shorten`, json('POST', { url: 'https://example.com' }));
  await post();
  await post();
  const res = await post();
  assert.strictEqual(res.status, 429);
  assert.strictEqual((await res.json()).error.code, 'RATE_LIMITED');
  ctx.server.close();
});
