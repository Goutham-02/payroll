import jwt from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import { ForbiddenError, TenantAccessDeniedError, UnauthorizedError } from '../models/errors.js';
import { UserRepository } from '../repositories/UserRepository.js';

export const ACCESS_COOKIE_NAME = 'payroll_access_token';
export const REFRESH_COOKIE_NAME = 'payroll_refresh_token';

const AUTH_CACHE_TTL_MS = 30_000;
const authContextCache = new Map();

export function invalidateAuthCache(userId) {
  if (userId) {
    authContextCache.delete(userId);
  } else {
    authContextCache.clear();
  }
}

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

      const useCache = env.NODE_ENV !== 'test';
      const now = Date.now();
      let cached = useCache ? authContextCache.get(payload.sub) : undefined;
      if (cached && cached.expiresAt <= now) {
        authContextCache.delete(payload.sub);
        cached = undefined;
      }

      let user;
      let allowedCompanyIds;
      if (cached) {
        user = cached.user;
        allowedCompanyIds = cached.allowedCompanyIds;
      } else if (payload.role) {
        const [fetchedUser, fetchedCompanyIds] = await Promise.all([
          userRepo.findById(payload.sub),
          userRepo.getAllowedCompanyIds(payload.sub, payload.role),
        ]);
        user = fetchedUser;
        if (user && user.isActive) {
          allowedCompanyIds =
            user.roleName === payload.role
              ? fetchedCompanyIds
              : await userRepo.getAllowedCompanyIds(user.id, user.roleName);
        }
      } else {
        user = await userRepo.findById(payload.sub);
        if (user && user.isActive) {
          allowedCompanyIds = await userRepo.getAllowedCompanyIds(user.id, user.roleName);
        }
      }

      if (!user || !user.isActive) {
        throw new UnauthorizedError('Account is inactive or not found');
      }

      if (useCache && !cached) {
        authContextCache.set(user.id, {
          user,
          allowedCompanyIds,
          expiresAt: now + AUTH_CACHE_TTL_MS,
        });
      }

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
