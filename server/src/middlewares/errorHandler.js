// An error with an HTTP status. Throw it anywhere and errorHandler replies.
// details (optional) are extra JSON fields, e.g. { reason: 'wrong_event' }.
class AppError extends Error {
  constructor(status, message, details = {}) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function notFound(req, res, next) {
  next(new AppError(404, 'Route not found'));
}

// Express knows this is an error handler because it takes 4 arguments.
function errorHandler(err, req, res, next) {
  // MongoDB unique index violation on User.email.
  if (err.code === 11000 && err.keyPattern?.email) {
    return res.status(409).json({ message: 'Email is already registered' });
  }

  // A badly formed id, e.g. /api/events/not-an-id, can't match anything.
  if (err.name === 'CastError' && err.kind === 'ObjectId') {
    return res.status(404).json({ message: 'Not found' });
  }

  // Our own errors have messages written for users, even a 502.
  if (err instanceof AppError) {
    return res.status(err.status).json({ message: err.message, ...err.details });
  }

  const status = err.status || 500;
  if (status >= 500) {
    // Log the details for us, but never send them to the client.
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong' });
  }
  res.status(status).json({ message: err.message });
}

module.exports = { AppError, notFound, errorHandler };
