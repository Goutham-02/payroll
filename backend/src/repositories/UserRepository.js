import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb } from '../config/db.js';
import { companies, refreshTokens, roles, userCompanyAccess, users } from '../db/schema/index.js';
import { invalidateAuthCache } from '../middleware/auth.js';

export class UserRepository {
  constructor(db) {
    this.db = db ?? getDb();
  }

  async findByEmail(email) {
    const rows = await this.db
      .select({
        id: users.id,
        email: users.email,
        passwordHash: users.passwordHash,
        fullName: users.fullName,
        roleId: users.roleId,
        roleName: roles.name,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);

    return rows[0] ?? null;
  }

  async findById(userId) {
    const rows = await this.db
      .select({
        id: users.id,
        email: users.email,
        passwordHash: users.passwordHash,
        fullName: users.fullName,
        roleId: users.roleId,
        roleName: roles.name,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(users.id, userId))
      .limit(1);

    return rows[0] ?? null;
  }

  async getAllowedCompanyIds(userId, roleName) {
    if (roleName === 'ADMIN') {
      const allCompanies = await this.db.select({ id: companies.id }).from(companies);
      return allCompanies.map((c) => c.id);
    }
    const accessRows = await this.db
      .select({ companyId: userCompanyAccess.companyId })
      .from(userCompanyAccess)
      .where(eq(userCompanyAccess.userId, userId));
    return accessRows.map((r) => r.companyId);
  }

  async listAllUsers() {
    const userRows = await this.db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: roles.name,
        isActive: users.isActive,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id));

    const accessRows = await this.db.select().from(userCompanyAccess);
    const accessByUser = new Map();
    for (const row of accessRows) {
      const existing = accessByUser.get(row.userId) ?? [];
      existing.push(row.companyId);
      accessByUser.set(row.userId, existing);
    }

    return userRows.map((u) => ({
      ...u,
      companyIds: accessByUser.get(u.id) ?? [],
    }));
  }

  async findRoleByName(name) {
    const rows = await this.db.select().from(roles).where(eq(roles.name, name)).limit(1);
    return rows[0] ?? null;
  }

  async createUser(input) {
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          email: input.email.toLowerCase(),
          passwordHash: input.passwordHash,
          fullName: input.fullName,
          roleId: input.roleId,
        })
        .returning();

      if (!created) {
        throw new Error('Failed to create user');
      }

      if (input.companyIds.length > 0) {
        const validCompanies = await tx
          .select({ id: companies.id })
          .from(companies)
          .where(inArray(companies.id, input.companyIds));

        if (validCompanies.length > 0) {
          await tx
            .insert(userCompanyAccess)
            .values(validCompanies.map((c) => ({ userId: created.id, companyId: c.id })))
            .onConflictDoNothing();
        }
      }
      return created;
    });
  }

  async updateUser(userId, updates) {
    return this.db.transaction(async (tx) => {
      const setPayload = { updatedAt: new Date() };
      if (updates.fullName !== undefined) setPayload.fullName = updates.fullName;
      if (updates.roleId !== undefined) setPayload.roleId = updates.roleId;
      if (updates.isActive !== undefined) setPayload.isActive = updates.isActive;

      const [updated] = await tx
        .update(users)
        .set(setPayload)
        .where(eq(users.id, userId))
        .returning();

      if (!updated) {
        return null;
      }

      if (updates.companyIds !== undefined) {
        await tx.delete(userCompanyAccess).where(eq(userCompanyAccess.userId, userId));
        if (updates.companyIds.length > 0) {
          await tx
            .insert(userCompanyAccess)
            .values(updates.companyIds.map((companyId) => ({ userId, companyId })))
            .onConflictDoNothing();
        }
      }
      invalidateAuthCache(userId);
      return updated;
    });
  }

  async recordLastLogin(userId) {
    await this.db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, userId));
  }

  async createRefreshToken(input) {
    const [row] = await this.db.insert(refreshTokens).values(input).returning();
    return row;
  }

  async findRefreshTokenByHash(tokenHash) {
    const rows = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);
    return rows[0] ?? null;
  }

  async revokeRefreshTokenById(id) {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.id, id), isNull(refreshTokens.revokedAt)));
  }

  async revokeRefreshTokenFamily(familyId) {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
  }
}
