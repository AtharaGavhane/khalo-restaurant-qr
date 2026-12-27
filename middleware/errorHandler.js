'use strict';

function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

function errorHandler(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error('[Khalo Error]', err);
  }
  const message =
    status < 500
      ? err.message
      : process.env.NODE_ENV === 'production'
        ? 'An unexpected server error occurred.'
        : err.message || 'Internal server error.';
  res.status(status).json({ error: message });
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = { notFoundHandler, errorHandler, HttpError, asyncHandler };
