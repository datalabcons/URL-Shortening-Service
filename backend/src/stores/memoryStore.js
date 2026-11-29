// In-memory storage with the same interface as the PostgreSQL store.
// Used for quick local development without a database, and in tests.
// Data is lost when the server restarts.

function createMemoryStore() {
  let nextId = 1;
  const byCode = new Map();
  const clicks = []; // { id, at: Date }

  const copy = (link) => (link ? { ...link } : null);
  const now = () => new Date().toISOString();

  return {
    type: 'memory',

    async init() {},

    async create({ url, shortCode }) {
      if (byCode.has(shortCode)) {
        const dup = new Error('Short code already exists');
        dup.isDuplicate = true;
        throw dup;
      }
      const ts = now();
      const link = {
        id: String(nextId++),
        url,
        shortCode,
        createdAt: ts,
        updatedAt: ts,
        accessCount: 0,
        lastAccessedAt: null,
      };
      byCode.set(shortCode, link);
      return copy(link);
    },

    async findByCode(shortCode) {
      return copy(byCode.get(shortCode));
    },

    async recordAccess(shortCode) {
      const link = byCode.get(shortCode);
      if (!link) return null;
      link.accessCount += 1;
      link.lastAccessedAt = now();
      clicks.push({ id: link.id, at: new Date() });
      return copy(link);
    },

    async update(shortCode, url) {
      const link = byCode.get(shortCode);
      if (!link) return null;
      link.url = url;
      link.updatedAt = now();
      return copy(link);
    },

    async remove(shortCode) {
      const link = byCode.get(shortCode);
      if (!link) return false;
      byCode.delete(shortCode);
      for (let i = clicks.length - 1; i >= 0; i--) if (clicks[i].id === link.id) clicks.splice(i, 1);
      return true;
    },

    async clicksByDay(id, days = 7) {
      const result = [];
      const today = new Date();
      for (let i = days - 1; i >= 0; i--) {
        const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
        const date = d.toISOString().slice(0, 10);
        const count = clicks.filter((c) => c.id === id && c.at.toISOString().slice(0, 10) === date).length;
        result.push({ date, clicks: count });
      }
      return result;
    },

    async ping() {},
    async close() {},
    async reset() {
      byCode.clear();
      clicks.length = 0;
      nextId = 1;
    },
  };
}

module.exports = { createMemoryStore };
