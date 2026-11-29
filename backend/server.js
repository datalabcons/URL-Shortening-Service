require('dotenv').config();

const config = require('./src/config');
const { createPostgresStore } = require('./src/stores/postgresStore');
const { createMemoryStore } = require('./src/stores/memoryStore');
const { createLinkService } = require('./src/linkService');
const { createApp } = require('./src/app');

async function main() {
  let store;
  if (config.databaseUrl) {
    store = createPostgresStore(config.databaseUrl);
    await store.init(); // creates the tables if they don't exist yet
    console.log('Connected to PostgreSQL.');
  } else {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('DATABASE_URL is required in production.');
    }
    console.warn('⚠️  DATABASE_URL is not set: using an in-memory store. Links will be lost on restart.');
    store = createMemoryStore();
  }

  const linkService = createLinkService({ store, config });
  const app = createApp({ linkService, store, config });

  const server = app.listen(config.port, () => {
    console.log(`URL shortener running at http://localhost:${config.port}`);
  });

  const shutdown = async () => {
    server.close();
    await store.close().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(`Failed to start: ${err.message}`);
  process.exit(1);
});
