const { ApiError } = require('./errors');

const MAX_URL_LENGTH = 2048;

// Codes that would clash with the app's own routes and files.
const RESERVED_CODES = new Set([
  'shorten', 'api', 'health', 'stats', 'admin', 'static', 'assets',
  'favicon', 'robots', 'index', 'app', 'styles', 'login', 'logout',
]);

// Validate and tidy a long URL.
// - adds https:// if the scheme is missing ("example.com/page")
// - only allows http and https (blocks javascript:, data:, file: etc.)
// - refuses links to this service itself, which would create redirect loops
function normaliseUrl(raw, ownHost) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new ApiError(400, 'URL_REQUIRED', 'Please provide a "url" to shorten.');
  }

  let input = raw.trim();
  if (input.length > MAX_URL_LENGTH) {
    throw new ApiError(400, 'URL_TOO_LONG', `URL must be ${MAX_URL_LENGTH} characters or fewer.`);
  }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(input)) input = `https://${input}`;

  let parsed;
  try {
    parsed = new URL(input);
  } catch {
    throw new ApiError(400, 'INVALID_URL', 'That doesn\'t look like a valid URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ApiError(400, 'INVALID_URL', 'Only http:// and https:// links can be shortened.');
  }

  const host = parsed.hostname;
  const isIp = /^[\d.]+$/.test(host) || host.startsWith('[');
  if (!isIp && host !== 'localhost' && !host.includes('.')) {
    throw new ApiError(400, 'INVALID_URL', 'That doesn\'t look like a valid web address.');
  }
  if (parsed.username || parsed.password) {
    throw new ApiError(400, 'INVALID_URL', 'Links with usernames or passwords are not allowed.');
  }

  if (ownHost && parsed.host.toLowerCase() === ownHost.toLowerCase()) {
    throw new ApiError(400, 'SELF_LINK', 'You can\'t shorten a link that points to this service.');
  }

  return parsed.href;
}

// Custom codes: 3-32 letters, numbers, hyphens or underscores.
function validateCustomCode(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw !== 'string') {
    throw new ApiError(400, 'INVALID_CODE', 'Custom code must be text.');
  }
  const code = raw.trim();
  if (!/^[A-Za-z0-9_-]{3,32}$/.test(code)) {
    throw new ApiError(
      400,
      'INVALID_CODE',
      'Custom code must be 3–32 characters: letters, numbers, hyphens or underscores.'
    );
  }
  if (RESERVED_CODES.has(code.toLowerCase())) {
    throw new ApiError(400, 'RESERVED_CODE', `"${code}" is reserved. Please choose another code.`);
  }
  return code;
}

// Short codes in URLs are only ever letters, digits, - and _.
function isPossibleCode(code) {
  return typeof code === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(code);
}

module.exports = { normaliseUrl, validateCustomCode, isPossibleCode, RESERVED_CODES };
