import mongoose from 'mongoose';
import multer from 'multer';
import { AppError } from '../utils/AppError.js';
import { sendError } from '../utils/apiResponse.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      details: err.details,
    });
  }

  if (err instanceof multer.MulterError) {
    const isTooLarge = err.code === 'LIMIT_FILE_SIZE';
    return sendError(res, {
      statusCode: isTooLarge ? 413 : 400,
      code: isTooLarge ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR',
      message:
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the maximum allowed size limit'
          : err.code === 'LIMIT_FILE_COUNT'
            ? 'Too many files uploaded in a single request'
            : `Multipart upload error: ${err.message}`,
    });
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return sendError(res, {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Database validation failed',
      details,
    });
  }

  if (err instanceof mongoose.Error.CastError) {
    return sendError(res, {
      statusCode: 400,
      code: 'INVALID_ID',
      message: `Invalid ${err.path}: ${err.value}`,
    });
  }

  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern || {});
    return sendError(res, {
      statusCode: 409,
      code: 'DUPLICATE_KEY',
      message: `Duplicate value for ${fields.join(', ') || 'unique field'}`,
    });
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    return sendError(res, {
      statusCode: 401,
      code: 'INVALID_TOKEN',
      message: 'Invalid or expired authentication token',
    });
  }

  console.error('Unhandled error:', err);
  return sendError(res, {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
  });
}
