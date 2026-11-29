// Business logic for short links. Routes call this; this calls the store.

const { ApiError, notFound } = require('./errors');
const { normaliseUrl, validateCustomCode, isPossibleCode } = require('./validation');
const { generateShortCode } = require('./shortCode');

const MAX_ATTEMPTS = 5;

// The response shape from the roadmap.sh spec (stats add accessCount).
function publicView(link) {
  return {
    id: link.id,
    url: link.url,
    shortCode: link.shortCode,
    createdAt: link.createdAt,
    updatedAt: link.updatedAt,
  };
}

function createLinkService({ store, config }) {
  async function create({ url, customCode }, ownHost) {
    const cleanUrl = normaliseUrl(url, ownHost);
    const custom = validateCustomCode(customCode);

    if (custom) {
      try {
        return await store.create({ url: cleanUrl, shortCode: custom });
      } catch (err) {
        if (err.isDuplicate) {
          throw new ApiError(409, 'CODE_TAKEN', `The code "${custom}" is already taken. Try another one.`);
        }
        throw err;
      }
    }

    // Random codes can (very rarely) collide. The database's UNIQUE
    // constraint catches it, and we simply try a new code.
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        return await store.create({ url: cleanUrl, shortCode: generateShortCode(config.shortCodeLength) });
      } catch (err) {
        if (!err.isDuplicate) throw err;
      }
    }
    throw new ApiError(503, 'CODE_GENERATION_FAILED', 'Could not generate a unique short code. Please try again.');
  }

  async function get(shortCode) {
    if (!isPossibleCode(shortCode)) throw notFound(shortCode);
    const link = await store.findByCode(shortCode);
    if (!link) throw notFound(shortCode);
    return link;
  }

  // Look up a link and count the visit.
  async function access(shortCode) {
    if (!isPossibleCode(shortCode)) throw notFound(shortCode);
    const link = await store.recordAccess(shortCode);
    if (!link) throw notFound(shortCode);
    return link;
  }

  async function update(shortCode, url, ownHost) {
    if (!isPossibleCode(shortCode)) throw notFound(shortCode);
    const cleanUrl = normaliseUrl(url, ownHost);
    const link = await store.update(shortCode, cleanUrl);
    if (!link) throw notFound(shortCode);
    return link;
  }

  async function remove(shortCode) {
    if (!isPossibleCode(shortCode) || !(await store.remove(shortCode))) throw notFound(shortCode);
  }

  async function stats(shortCode) {
    const link = await get(shortCode);
    const clicksByDay = await store.clicksByDay(link.id, 7);
    return { ...publicView(link), accessCount: link.accessCount, lastAccessedAt: link.lastAccessedAt, clicksByDay };
  }

  return { create, get, access, update, remove, stats, publicView };
}

module.exports = { createLinkService, publicView };
