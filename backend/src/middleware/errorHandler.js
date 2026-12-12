import { ERROR_CODES } from '@payroll/shared';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError } from '../models/errors.js';

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Validation failed',
        details: err.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
    });
    return;
  }

  if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.too.large') {
    res.status(413).json({
      success: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Request payload exceeds maximum allowed size',
      },
    });
    return;
  }

  if (typeof err === 'object' && err !== null && 'code' in err) {
    const errCode = String(err.code);
    if (errCode === 'LIMIT_FILE_SIZE' || errCode === 'LIMIT_UNEXPECTED_FILE') {
      res.status(400).json({
        success: false,
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Uploaded file exceeds size limit or uses an unsupported field',
        },
      });
      return;
    }
    if (errCode === '23505') {
      res.status(409).json({
        success: false,
        error: {
          code: ERROR_CODES.CONFLICT,
          message: 'A record with the same unique key already exists',
        },
      });
      return;
    }
    if (errCode === '23503') {
      res.status(409).json({
        success: false,
        error: {
          code: ERROR_CODES.CONFLICT,
          message: 'Operation violates a referenced record dependency',
        },
      });
      return;
    }
    if (errCode === '22P02' || errCode === '23502' || errCode === '23514' || errCode === 'P0001') {
      res.status(400).json({
        success: false,
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message:
            errCode === 'P0001' && err instanceof Error
              ? err.message
              : 'Database input or constraint validation failed',
        },
      });
      return;
    }
    if (errCode === '53000' || errCode === '53300') {
      logger.error({ errCode, path: req?.path }, 'Database capacity/connection error');
      res.status(503).json({
        success: false,
        error: {
          code: ERROR_CODES.INTERNAL_ERROR,
          message: 'Database service temporarily unavailable; please retry shortly',
        },
      });
      return;
    }
  }

  logger.error({ err, method: req?.method, path: req?.path }, 'Unhandled internal server error');
  res.status(500).json({
    success: false,
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected error occurred',
    },
  });
}
