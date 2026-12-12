import { describe, expect, it } from 'vitest';
import {
  ForbiddenError,
  StatutoryOverrideError,
  TenantAccessDeniedError,
} from '../../src/models/errors.js';
import { ScopedRepository } from '../../src/repositories/ScopedRepository.js';

class TestScopedRepo extends ScopedRepository {
  constructor() {
    super({});
  }

  checkCompany(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
  }

  checkStatutoryWrite(auth, companyId, key) {
    this.assertStatutoryWriteAccess(auth, companyId, key);
  }
}

const companyA = '11111111-1111-4111-8111-111111111111';
const companyB = '22222222-2222-4222-8222-222222222222';

const consultantAuth = {
  userId: 'aaaa1111-1111-4111-8111-111111111111',
  email: 'consultant@example.com',
  fullName: 'Consultant A',
  role: 'CONSULTANT',
  allowedCompanyIds: [companyA],
  ipAddress: '127.0.0.1',
  userAgent: 'vitest',
};

const adminAuth = {
  ...consultantAuth,
  role: 'ADMIN',
  allowedCompanyIds: [companyA, companyB],
};

describe('ScopedRepository multi-tenancy and statutory rule boundaries', () => {
  const repo = new TestScopedRepo();

  it('allows access to authorized company and denies unauthorized company', () => {
    expect(() => repo.checkCompany(consultantAuth, companyA)).not.toThrow();
    expect(() => repo.checkCompany(consultantAuth, companyB)).toThrow(TenantAccessDeniedError);
  });

  it('keeps global statutory rules read-only for non-ADMIN company users', () => {
    expect(() => repo.checkStatutoryWrite(consultantAuth, null, 'EPF_EE_RATE')).toThrow(
      ForbiddenError,
    );
    expect(() => repo.checkStatutoryWrite(adminAuth, null, 'EPF_EE_RATE')).not.toThrow();
  });

  it('restricts company-specific statutory overrides to legally permitted keys only', () => {
    expect(() => repo.checkStatutoryWrite(consultantAuth, companyA, 'EPF_ROUNDING')).not.toThrow();
    expect(() => repo.checkStatutoryWrite(consultantAuth, companyA, 'ESI_ROUNDING')).not.toThrow();
    expect(() => repo.checkStatutoryWrite(consultantAuth, companyA, 'EPF_EE_RATE')).toThrow(
      StatutoryOverrideError,
    );
    expect(() => repo.checkStatutoryWrite(consultantAuth, companyA, 'ESI_WAGE_CEILING')).toThrow(
      StatutoryOverrideError,
    );
    expect(() => repo.checkStatutoryWrite(consultantAuth, companyB, 'EPF_ROUNDING')).toThrow(
      TenantAccessDeniedError,
    );
  });
});
