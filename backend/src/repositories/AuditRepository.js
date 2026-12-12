import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { auditLogs } from '../db/schema/index.js';
import { ScopedRepository } from './ScopedRepository.js';

export class AuditRepository extends ScopedRepository {
  constructor(db) {
    super(db);
  }

  async append(entry) {
    await this.db.insert(auditLogs).values({
      companyId: entry.companyId,
      userId: entry.userId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      oldValue: entry.oldValue ?? null,
      newValue: entry.newValue ?? null,
      reason: entry.reason ?? null,
      ipAddress: entry.ipAddress ?? null,
      userAgent: entry.userAgent ?? null,
    });
  }

  async listScoped(auth, filter) {
    const scopeClause =
      auth.role === 'ADMIN' && !filter.companyId
        ? this.statutoryReadScope(auth, auditLogs.companyId)
        : this.companyScope(auth, auditLogs.companyId);

    const conditions = [scopeClause];

    if (filter.companyId) {
      this.assertCompanyAccess(auth, filter.companyId);
      conditions.push(eq(auditLogs.companyId, filter.companyId));
    }
    if (filter.action) {
      conditions.push(eq(auditLogs.action, filter.action));
    }
    if (filter.entityType) {
      conditions.push(eq(auditLogs.entityType, filter.entityType));
    }
    if (filter.from) {
      conditions.push(gte(auditLogs.createdAt, filter.from));
    }
    if (filter.to) {
      conditions.push(lte(auditLogs.createdAt, filter.to));
    }

    return this.db
      .select()
      .from(auditLogs)
      .where(and(...conditions))
      .orderBy(desc(auditLogs.createdAt))
      .limit(filter.limit ?? 100);
  }
}
