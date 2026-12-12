import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import { ForbiddenError, TenantAccessDeniedError, UnauthorizedError } from '../models/errors.js';
import { UserRepository } from '../repositories/UserRepository.js';

export const ACCESS_COOKIE_NAME = 'payroll_access_token';
export const REFRESH_COOKIE_NAME = 'payroll_refresh_token';

export function createAuthMiddleware(userRepo = new UserRepository()) {
  return async (req, _res, next) => {
    try {
      const token = req.cookies?.[ACCESS_COOKIE_NAME];
      if (!token) {
        throw new UnauthorizedError('Missing authentication cookie');
      }

      const env = getEnv();
      let payload;
      try {
        payload = jwt.verify(token, env.JWT_SECRET);
      } catch {
        throw new UnauthorizedError('Invalid or expired access token');
      }

      const user = await userRepo.findById(payload.sub);
      if (!user || !user.isActive) {
        throw new UnauthorizedError('Account is inactive or not found');
      }

      const allowedCompanyIds = await userRepo.getAllowedCompanyIds(user.id, user.roleName);

      req.auth = {
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.roleName,
        allowedCompanyIds,
        ipAddress: req.ip ?? null,
        userAgent: req.get('user-agent') ?? null,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.auth) {
      next(new UnauthorizedError());
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      next(new ForbiddenError(`Role ${req.auth.role} is not permitted for this operation`));
      return;
    }
    next();
  };
}

export function requireCompanyParam(paramName = 'companyId') {
  return (req, _res, next) => {
    if (!req.auth) {
      next(new UnauthorizedError());
      return;
    }
    const rawParam = req.params[paramName];
    const companyId = typeof rawParam === 'string' ? rawParam : undefined;
    if (!companyId || !req.auth.allowedCompanyIds.includes(companyId)) {
      next(new TenantAccessDeniedError(companyId));
      return;
    }
    next();
  };
}
