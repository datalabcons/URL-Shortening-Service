// An error that maps to an HTTP status and a JSON error response.
class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const notFound = (shortCode) =>
  new ApiError(404, 'NOT_FOUND', `No short URL found for code "${shortCode}".`);

module.exports = { ApiError, notFound };
