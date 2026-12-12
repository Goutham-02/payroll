import { and, asc, eq } from 'drizzle-orm';
import { verificationIssues } from '../db/schema/index.js';
import { ScopedRepository } from './ScopedRepository.js';

export class VerificationRepository extends ScopedRepository {
  constructor(db) {
    super(db);
  }

  async listForRun(auth, companyId, payrollRunId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select()
      .from(verificationIssues)
      .where(
        and(
          eq(verificationIssues.companyId, companyId),
          eq(verificationIssues.payrollRunId, payrollRunId),
          this.companyScope(auth, verificationIssues.companyId),
        ),
      )
      .orderBy(asc(verificationIssues.createdAt));
  }

  async findById(auth, companyId, issueId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(verificationIssues)
      .where(
        and(
          eq(verificationIssues.id, issueId),
          eq(verificationIssues.companyId, companyId),
          this.companyScope(auth, verificationIssues.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async replaceForRun(auth, companyId, payrollRunId, issues) {
    this.assertCompanyAccess(auth, companyId);
    return this.db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(verificationIssues)
        .where(
          and(
            eq(verificationIssues.companyId, companyId),
            eq(verificationIssues.payrollRunId, payrollRunId),
          ),
        );

      const ackedByKey = new Map();
      for (const e of existing) {
        if (e.isAcknowledged) {
          ackedByKey.set(`${e.employeeId ?? 'RUN'}:${e.issueCode}`, {
            isAcknowledged: true,
            acknowledgedBy: e.acknowledgedBy,
            acknowledgedAt: e.acknowledgedAt,
          });
        }
      }

      await tx
        .delete(verificationIssues)
        .where(
          and(
            eq(verificationIssues.companyId, companyId),
            eq(verificationIssues.payrollRunId, payrollRunId),
          ),
        );

      if (issues.length === 0) {
        return [];
      }

      const toInsert = issues.map((issue) => {
        const key = `${issue.employeeId ?? 'RUN'}:${issue.issueCode}`;
        const prevAck = ackedByKey.get(key);
        return {
          companyId,
          payrollRunId,
          employeeId: issue.employeeId ?? null,
          issueCode: issue.issueCode,
          severity: issue.severity,
          message: issue.message,
          detailsJson: issue.detailsJson ?? null,
          isAcknowledged: Boolean(prevAck?.isAcknowledged),
          acknowledgedBy: prevAck?.acknowledgedBy ?? null,
          acknowledgedAt: prevAck?.acknowledgedAt ?? null,
        };
      });

      return tx.insert(verificationIssues).values(toInsert).returning();
    });
  }

  async acknowledgeIssue(auth, companyId, issueId, userId) {
    this.assertCompanyAccess(auth, companyId);
    const [updated] = await this.db
      .update(verificationIssues)
      .set({
        isAcknowledged: true,
        acknowledgedBy: userId,
        acknowledgedAt: new Date(),
      })
      .where(
        and(
          eq(verificationIssues.id, issueId),
          eq(verificationIssues.companyId, companyId),
          this.companyScope(auth, verificationIssues.companyId),
        ),
      )
      .returning();
    return updated ?? null;
  }
}
