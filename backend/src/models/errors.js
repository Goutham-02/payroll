import { ERROR_CODES } from '@payroll/shared';

export class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message, details) {
    super(400, ERROR_CODES.VALIDATION_ERROR, message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, ERROR_CODES.UNAUTHORIZED, message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super(403, ERROR_CODES.FORBIDDEN, message);
  }
}

export class TenantAccessDeniedError extends AppError {
  constructor(companyId) {
    super(
      403,
      ERROR_CODES.TENANT_ACCESS_DENIED,
      companyId
        ? `Access denied for company ${companyId}`
        : 'Access denied for the requested company',
    );
  }
}

export class NotFoundError extends AppError {
  constructor(entity = 'Resource') {
    super(404, ERROR_CODES.NOT_FOUND, `${entity} not found`);
  }
}

export class ConflictError extends AppError {
  constructor(message, details) {
    super(409, ERROR_CODES.CONFLICT, message, details);
  }
}

export class StatutoryOverrideError extends AppError {
  constructor(message) {
    super(403, ERROR_CODES.STATUTORY_OVERRIDE_FORBIDDEN, message);
  }
}
