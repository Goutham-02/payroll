import { NotFoundError } from '../models/errors.js';
import { CompanyRepository } from '../repositories/CompanyRepository.js';
import { AuditService } from './AuditService.js';

export class CompanyService {
  constructor(companyRepo = new CompanyRepository(), auditService = new AuditService()) {
    this.companyRepo = companyRepo;
    this.auditService = auditService;
  }

  async listCompanies(auth) {
    return this.companyRepo.listScoped(auth);
  }

  async getPendingPayrollSummary(auth, month, year) {
    return this.companyRepo.listPendingPayrollForMonth(auth, month, year);
  }

  async getCompany(auth, companyId) {
    const company = await this.companyRepo.findByIdScoped(auth, companyId);
    if (!company) {
      throw new NotFoundError('Company');
    }
    const [branchList, registrations] = await Promise.all([
      this.companyRepo.listBranches(auth, companyId),
      this.companyRepo.listRegistrations(auth, companyId),
    ]);
    return { ...company, branches: branchList, registrations };
  }

  async createCompany(auth, input) {
    const created = await this.companyRepo.createCompany(auth, input);
    await this.auditService.record({
      auth,
      companyId: created.id,
      action: 'COMPANY_CREATE',
      entityType: 'company',
      entityId: created.id,
      newValue: { name: created.name, state: created.state },
    });
    return created;
  }

  async updateCompany(auth, companyId, input) {
    const existing = await this.companyRepo.findByIdScoped(auth, companyId);
    if (!existing) {
      throw new NotFoundError('Company');
    }
    const updated = await this.companyRepo.updateCompany(auth, companyId, input);
    if (!updated) {
      throw new NotFoundError('Company');
    }
    await this.auditService.record({
      auth,
      companyId,
      action: 'COMPANY_UPDATE',
      entityType: 'company',
      entityId: companyId,
      oldValue: {
        name: existing.name,
        payrollPolicy: existing.payrollPolicy,
        isActive: existing.isActive,
      },
      newValue: {
        name: updated.name,
        payrollPolicy: updated.payrollPolicy,
        isActive: updated.isActive,
      },
    });
    return updated;
  }

  async listBranches(auth, companyId) {
    return this.companyRepo.listBranches(auth, companyId);
  }

  async createBranch(auth, companyId, input) {
    const created = await this.companyRepo.createBranch(auth, companyId, input);
    await this.auditService.record({
      auth,
      companyId,
      action: 'BRANCH_CREATE',
      entityType: 'branch',
      entityId: created.id,
      newValue: { code: created.code, name: created.name, state: created.state },
    });
    return created;
  }

  async updateBranch(auth, companyId, branchId, input) {
    const existing = await this.companyRepo.findBranchById(auth, companyId, branchId);
    if (!existing) {
      throw new NotFoundError('Branch');
    }
    const updated = await this.companyRepo.updateBranch(auth, companyId, branchId, input);
    if (!updated) {
      throw new NotFoundError('Branch');
    }
    await this.auditService.record({
      auth,
      companyId,
      action: 'BRANCH_UPDATE',
      entityType: 'branch',
      entityId: branchId,
      oldValue: { name: existing.name, state: existing.state },
      newValue: { name: updated.name, state: updated.state },
    });
    return updated;
  }

  async listRegistrations(auth, companyId) {
    return this.companyRepo.listRegistrations(auth, companyId);
  }

  async createRegistration(auth, companyId, input) {
    if (input.branchId) {
      const branch = await this.companyRepo.findBranchById(auth, companyId, input.branchId);
      if (!branch) {
        throw new NotFoundError('Branch');
      }
    }
    const created = await this.companyRepo.createRegistration(auth, companyId, input);
    await this.auditService.record({
      auth,
      companyId,
      action: 'REGISTRATION_CREATE',
      entityType: 'company_registration',
      entityId: created.id,
      newValue: {
        type: created.type,
        registrationCode: created.registrationCode,
        state: created.state,
      },
    });
    return created;
  }

  async updateRegistration(auth, companyId, registrationId, input) {
    const updated = await this.companyRepo.updateRegistration(
      auth,
      companyId,
      registrationId,
      input,
    );
    if (!updated) {
      throw new NotFoundError('CompanyRegistration');
    }
    await this.auditService.record({
      auth,
      companyId,
      action: 'REGISTRATION_UPDATE',
      entityType: 'company_registration',
      entityId: registrationId,
      newValue: {
        type: updated.type,
        registrationCode: updated.registrationCode,
        state: updated.state,
      },
    });
    return updated;
  }
}
