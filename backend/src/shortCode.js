const crypto = require('crypto');

// Base62 alphabet: 62^7 ≈ 3.5 trillion possible 7-character codes.
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

// crypto.randomInt is unbiased and unpredictable, so codes can't be guessed
// in sequence the way auto-increment IDs could.
function generateShortCode(length = 7) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  }
  return code;
}

module.exports = { generateShortCode, ALPHABET };
