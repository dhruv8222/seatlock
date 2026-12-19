// An error with an HTTP status. Throw it anywhere and errorHandler replies.
class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function notFound(req, res, next) {
  next(new AppError(404, 'Route not found'));
}

// Express knows this is an error handler because it takes 4 arguments.
function errorHandler(err, req, res, next) {
  // MongoDB unique index violation. The only unique field so far is User.email.
  if (err.code === 11000) {
    return res.status(409).json({ message: 'Email is already registered' });
  }

  // Mongoose could not convert a value, e.g. /api/events/not-an-id
  if (err.name === 'CastError') {
    return res.status(400).json({ message: `Invalid ${err.path}` });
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
