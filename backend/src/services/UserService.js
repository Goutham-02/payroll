import bcrypt from 'bcrypt';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../models/errors.js';
import { UserRepository } from '../repositories/UserRepository.js';
import { AuditService } from './AuditService.js';

export class UserService {
  constructor(
    userRepo = new UserRepository(),
    auditService = new AuditService(),
    options = { singleAdminOnly: true },
  ) {
    this.userRepo = userRepo;
    this.auditService = auditService;
    this.singleAdminOnly = options.singleAdminOnly ?? true;
  }

  async listUsers() {
    return this.userRepo.listAllUsers();
  }

  async createUser(auth, input) {
    if (this.singleAdminOnly) {
      throw new ForbiddenError('Single-admin mode: creating additional users is disabled');
    }
    const existing = await this.userRepo.findByEmail(input.email);
    if (existing) {
      throw new ConflictError(`User with email ${input.email} already exists`);
    }

    const role = await this.userRepo.findRoleByName(input.role);
    if (!role) {
      throw new ValidationError(`Unknown role ${input.role}`);
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const created = await this.userRepo.createUser({
      email: input.email,
      passwordHash,
      fullName: input.fullName,
      roleId: role.id,
      companyIds: input.companyIds,
    });

    await this.auditService.record({
      auth,
      companyId: null,
      action: 'USER_CREATE',
      entityType: 'user',
      entityId: created.id,
      newValue: {
        email: created.email,
        fullName: created.fullName,
        role: input.role,
        companyIds: input.companyIds,
      },
    });

    return {
      id: created.id,
      email: created.email,
      fullName: created.fullName,
      role: input.role,
      isActive: created.isActive,
      companyIds: input.companyIds,
    };
  }

  async updateUser(auth, userId, input) {
    const existing = await this.userRepo.findById(userId);
    if (!existing) {
      throw new NotFoundError('User');
    }

    let roleId;
    if (input.role) {
      const role = await this.userRepo.findRoleByName(input.role);
      if (!role) {
        throw new ValidationError(`Unknown role ${input.role}`);
      }
      roleId = role.id;
    }

    const updated = await this.userRepo.updateUser(userId, {
      fullName: input.fullName,
      roleId,
      isActive: input.isActive,
      companyIds: input.companyIds,
    });

    if (!updated) {
      throw new NotFoundError('User');
    }

    await this.auditService.record({
      auth,
      companyId: null,
      action: 'USER_UPDATE',
      entityType: 'user',
      entityId: userId,
      oldValue: {
        fullName: existing.fullName,
        role: existing.roleName,
        isActive: existing.isActive,
      },
      newValue: {
        fullName: updated.fullName,
        role: input.role ?? existing.roleName,
        isActive: updated.isActive,
        companyIds: input.companyIds,
      },
    });

    return {
      id: updated.id,
      email: updated.email,
      fullName: updated.fullName,
      role: input.role ?? existing.roleName,
      isActive: updated.isActive,
    };
  }
}
