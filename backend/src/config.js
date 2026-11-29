// All settings come from environment variables (see .env.example).

const toInt = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

module.exports = {
  port: toInt(process.env.PORT, 3000),
  databaseUrl: process.env.DATABASE_URL || '',
  // Public address used to build short links, e.g. https://snip.example.com.
  // If empty, it's worked out from each request.
  baseUrl: (process.env.BASE_URL || '').replace(/\/+$/, ''),
  shortCodeLength: Math.min(Math.max(toInt(process.env.SHORT_CODE_LENGTH, 7), 5), 12),
  // Rate limit for creating, updating and deleting links (per IP)
  writeLimitMax: toInt(process.env.WRITE_LIMIT_MAX, 30),
  // Rate limit for reading links and stats (per IP)
  readLimitMax: toInt(process.env.READ_LIMIT_MAX, 300),
  rateLimitWindowMs: toInt(process.env.RATE_LIMIT_WINDOW_MINUTES, 15) * 60 * 1000,
};
