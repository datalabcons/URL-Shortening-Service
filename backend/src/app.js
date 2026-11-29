const path = require('path');
const express = require('express');
const QRCode = require('qrcode');
const { rateLimit } = require('express-rate-limit');
const { ApiError } = require('./errors');

const FRONTEND_DIR = path.join(__dirname, '..', '..', 'frontend');

function createApp({ linkService, store, config }) {
  const app = express();

  app.set('trust proxy', 1); // real client IPs and https behind Render's proxy
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy':
        "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'",
    });
    next();
  });

  app.use(express.json({ limit: '10kb' }));

  // Public base address for short links, e.g. https://snip.onrender.com
  const baseUrlFor = (req) => config.baseUrl || `${req.protocol}://${req.get('host')}`;
  const ownHost = (req) => new URL(baseUrlFor(req)).host;
  const withShortUrl = (req, link) => ({
    ...linkService.publicView(link),
    shortUrl: `${baseUrlFor(req)}/${link.shortCode}`,
  });

  const limiter = (limit) =>
    rateLimit({
      windowMs: config.rateLimitWindowMs,
      limit,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (req, res) =>
        res.status(429).json({
          error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a few minutes and try again.' },
        }),
    });
  const writeLimit = limiter(config.writeLimitMax);
  const readLimit = limiter(config.readLimitMax);

  /* ---------------- REST API ---------------- */

  app.get('/health', async (req, res) => {
    try {
      await store.ping();
      res.json({ status: 'ok', database: store.type });
    } catch {
      res.status(503).json({ status: 'error', database: store.type });
    }
  });

  // Create a short URL
  app.post('/shorten', writeLimit, async (req, res) => {
    const { url, customCode } = req.body || {};
    const link = await linkService.create({ url, customCode }, ownHost(req));
    res.status(201).location(`/shorten/${link.shortCode}`).json(withShortUrl(req, link));
  });

  // Retrieve the original URL (counts as an access, per the roadmap flow)
  app.get('/shorten/:shortCode', readLimit, async (req, res) => {
    const link = await linkService.access(req.params.shortCode);
    res.json(withShortUrl(req, link));
  });

  // Update the original URL
  app.put('/shorten/:shortCode', writeLimit, async (req, res) => {
    const link = await linkService.update(req.params.shortCode, (req.body || {}).url, ownHost(req));
    res.json(withShortUrl(req, link));
  });

  // Delete a short URL
  app.delete('/shorten/:shortCode', writeLimit, async (req, res) => {
    await linkService.remove(req.params.shortCode);
    res.status(204).end();
  });

  // Statistics (does not count as an access)
  app.get('/shorten/:shortCode/stats', readLimit, async (req, res) => {
    const stats = await linkService.stats(req.params.shortCode);
    res.set('Cache-Control', 'no-store');
    res.json({ ...stats, shortUrl: `${baseUrlFor(req)}/${stats.shortCode}` });
  });

  // QR code for the short link, as an SVG image
  app.get('/shorten/:shortCode/qr', readLimit, async (req, res) => {
    const link = await linkService.get(req.params.shortCode);
    const svg = await QRCode.toString(`${baseUrlFor(req)}/${link.shortCode}`, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
    });
    res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(svg);
  });

  app.use('/shorten', (req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown API endpoint.' } });
  });

  /* ---------------- Frontend ---------------- */

  app.use(express.static(FRONTEND_DIR, { index: 'index.html' }));

  /* ---------------- Redirects (catch-all /:shortCode) ---------------- */

  app.get('/:shortCode', async (req, res, next) => {
    let { shortCode } = req.params;

    // "/abc123+" shows a preview of where the link goes instead of redirecting
    if (shortCode.endsWith('+')) {
      shortCode = shortCode.slice(0, -1);
      return res.redirect(302, `/?preview=${encodeURIComponent(shortCode)}`);
    }

    try {
      // HEAD requests (link checkers, chat app previews) don't count as visits
      const link =
        req.method === 'HEAD' ? await linkService.get(shortCode) : await linkService.access(shortCode);

      // 301 as in the project diagram. "no-store" stops browsers from caching
      // the redirect, so every visit reaches the server and is counted.
      res.set('Cache-Control', 'no-store, max-age=0');
      res.redirect(301, link.url);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return next();
      throw err;
    }
  });

  /* ---------------- Not found & errors ---------------- */

  app.use((req, res) => {
    res.status(404).sendFile(path.join(FRONTEND_DIR, '404.html'));
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof ApiError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message } });
    }
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON.' } });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Request body is too large.' } });
    }
    console.error(err);
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong on our side.' } });
  });

  return app;
}

module.exports = { createApp };
