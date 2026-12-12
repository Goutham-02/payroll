import { ERROR_CODES } from '@payroll/shared';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError } from '../models/errors.js';

export function errorHandler(err, _req, res, _next) {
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

  if (typeof err === 'object' && err !== null && 'code' in err) {
    const pgCode = String(err.code);
    if (pgCode === '23505') {
      res.status(409).json({
        success: false,
        error: {
          code: ERROR_CODES.CONFLICT,
          message: 'A record with the same unique key already exists',
        },
      });
      return;
    }
    if (pgCode === '23514' || pgCode === 'P0001') {
      res.status(400).json({
        success: false,
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: err instanceof Error ? err.message : 'Database constraint violation',
        },
      });
      return;
    }
  }

  logger.error({ err }, 'Unhandled internal server error');
  res.status(500).json({
    success: false,
    error: {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: 'An unexpected error occurred',
    },
  });
}
