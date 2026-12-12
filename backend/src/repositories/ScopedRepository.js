import { OVERRIDABLE_STATUTORY_KEYS } from '@payroll/shared';
import { inArray, isNull, or, sql } from 'drizzle-orm';
import { getDb } from '../config/db.js';
import {
  ForbiddenError,
  StatutoryOverrideError,
  TenantAccessDeniedError,
} from '../models/errors.js';

/**
 * Single multi-tenant repository base class.
 * Every business table query MUST run through a subclass of ScopedRepository
 * that requires an authenticated user's AuthContext (allowedCompanyIds).
 */
export class ScopedRepository {
  constructor(db) {
    this.db = db ?? getDb();
  }

  assertCompanyAccess(auth, companyId) {
    if (!companyId || !auth.allowedCompanyIds.includes(companyId)) {
      throw new TenantAccessDeniedError(companyId);
    }
  }

  companyScope(auth, companyIdColumn) {
    if (auth.allowedCompanyIds.length === 0) {
      return sql`1 = 0`;
    }
    return inArray(companyIdColumn, [...auth.allowedCompanyIds]);
  }

  statutoryReadScope(auth, companyIdColumn) {
    if (auth.allowedCompanyIds.length === 0) {
      return isNull(companyIdColumn);
    }
    return or(isNull(companyIdColumn), inArray(companyIdColumn, [...auth.allowedCompanyIds]));
  }

  assertStatutoryWriteAccess(auth, companyId, statutoryKey) {
    if (companyId === null) {
      if (auth.role !== 'ADMIN') {
        throw new ForbiddenError('Global statutory rules are read-only for company users');
      }
      return;
    }

    this.assertCompanyAccess(auth, companyId);

    if (statutoryKey !== undefined && !OVERRIDABLE_STATUTORY_KEYS.includes(statutoryKey)) {
      throw new StatutoryOverrideError(
        `Statutory parameter "${statutoryKey}" is mandatory law and cannot be overridden per company`,
      );
    }
  }
}
