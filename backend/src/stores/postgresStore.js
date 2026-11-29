// PostgreSQL storage for short URLs and their clicks.

const { Pool } = require('pg');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS short_urls (
  id               BIGSERIAL PRIMARY KEY,
  url              TEXT        NOT NULL,
  short_code       VARCHAR(32) NOT NULL UNIQUE,
  access_count     BIGINT      NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_accessed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS clicks (
  id           BIGSERIAL PRIMARY KEY,
  short_url_id BIGINT      NOT NULL REFERENCES short_urls(id) ON DELETE CASCADE,
  clicked_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS clicks_short_url_time_idx ON clicks (short_url_id, clicked_at);
`;

const UNIQUE_VIOLATION = '23505';

function toShortUrl(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    url: row.url,
    shortCode: row.short_code,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    accessCount: Number(row.access_count),
    lastAccessedAt: row.last_accessed_at ? row.last_accessed_at.toISOString() : null,
  };
}

function createPostgresStore(connectionString) {
  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    // Render's internal connection needs no SSL. For hosted databases such as
    // Neon, add ?sslmode=require to DATABASE_URL or set DATABASE_SSL=true.
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });

  // An idle client losing its connection must not crash the server.
  pool.on('error', (err) => console.error(`PostgreSQL pool error: ${err.message}`));

  return {
    type: 'postgres',

    async init() {
      await pool.query(SCHEMA);
    },

    async create({ url, shortCode }) {
      try {
        const { rows } = await pool.query(
          'INSERT INTO short_urls (url, short_code) VALUES ($1, $2) RETURNING *',
          [url, shortCode]
        );
        return toShortUrl(rows[0]);
      } catch (err) {
        if (err.code === UNIQUE_VIOLATION) {
          const dup = new Error('Short code already exists');
          dup.isDuplicate = true;
          throw dup;
        }
        throw err;
      }
    },

    async findByCode(shortCode) {
      const { rows } = await pool.query('SELECT * FROM short_urls WHERE short_code = $1', [shortCode]);
      return toShortUrl(rows[0]);
    },

    // Counts one visit: bumps the counter and logs the click in a single
    // statement, so simultaneous visits can't overwrite each other's count.
    async recordAccess(shortCode) {
      const { rows } = await pool.query(
        `WITH updated AS (
           UPDATE short_urls
              SET access_count = access_count + 1, last_accessed_at = now()
            WHERE short_code = $1
        RETURNING *
         ), logged AS (
           INSERT INTO clicks (short_url_id) SELECT id FROM updated
         )
         SELECT * FROM updated`,
        [shortCode]
      );
      return toShortUrl(rows[0]);
    },

    async update(shortCode, url) {
      const { rows } = await pool.query(
        'UPDATE short_urls SET url = $2, updated_at = now() WHERE short_code = $1 RETURNING *',
        [shortCode, url]
      );
      return toShortUrl(rows[0]);
    },

    async remove(shortCode) {
      const { rowCount } = await pool.query('DELETE FROM short_urls WHERE short_code = $1', [shortCode]);
      return rowCount > 0;
    },

    // Clicks per day (UTC) for the last `days` days, including days with 0 clicks.
    async clicksByDay(id, days = 7) {
      const { rows } = await pool.query(
        `SELECT to_char(d, 'YYYY-MM-DD') AS date, count(c.id)::int AS clicks
           FROM generate_series(
                  (now() AT TIME ZONE 'UTC')::date - ($2::int - 1),
                  (now() AT TIME ZONE 'UTC')::date,
                  interval '1 day'
                ) AS d
           LEFT JOIN clicks c
             ON c.short_url_id = $1
            AND (c.clicked_at AT TIME ZONE 'UTC')::date = d::date
          GROUP BY d
          ORDER BY d`,
        [id, days]
      );
      return rows;
    },

    async ping() {
      await pool.query('SELECT 1');
    },

    async close() {
      await pool.end();
    },

    // Used by tests to start from an empty database.
    async reset() {
      await pool.query('TRUNCATE short_urls, clicks RESTART IDENTITY CASCADE');
    },
  };
}

module.exports = { createPostgresStore };
