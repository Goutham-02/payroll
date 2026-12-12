import { and, desc, eq } from 'drizzle-orm';
import { reportFiles } from '../db/schema/index.js';
import { ScopedRepository } from './ScopedRepository.js';

export class ReportRepository extends ScopedRepository {
  constructor(db) {
    super(db);
  }

  async listReportsForRun(auth, companyId, payrollRunId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select({
        id: reportFiles.id,
        companyId: reportFiles.companyId,
        payrollRunId: reportFiles.payrollRunId,
        reportType: reportFiles.reportType,
        fileName: reportFiles.fileName,
        mimeType: reportFiles.mimeType,
        fileSizeBytes: reportFiles.fileSizeBytes,
        checksumSha256: reportFiles.checksumSha256,
        generatedBy: reportFiles.generatedBy,
        generatedAt: reportFiles.generatedAt,
      })
      .from(reportFiles)
      .where(
        and(
          eq(reportFiles.companyId, companyId),
          eq(reportFiles.payrollRunId, payrollRunId),
          this.companyScope(auth, reportFiles.companyId),
        ),
      )
      .orderBy(desc(reportFiles.generatedAt));
  }

  async listReportsForCompany(auth, companyId) {
    this.assertCompanyAccess(auth, companyId);
    return this.db
      .select({
        id: reportFiles.id,
        companyId: reportFiles.companyId,
        payrollRunId: reportFiles.payrollRunId,
        reportType: reportFiles.reportType,
        fileName: reportFiles.fileName,
        mimeType: reportFiles.mimeType,
        fileSizeBytes: reportFiles.fileSizeBytes,
        checksumSha256: reportFiles.checksumSha256,
        generatedBy: reportFiles.generatedBy,
        generatedAt: reportFiles.generatedAt,
      })
      .from(reportFiles)
      .where(and(eq(reportFiles.companyId, companyId), this.companyScope(auth, reportFiles.companyId)))
      .orderBy(desc(reportFiles.generatedAt));
  }

  async findReportById(auth, companyId, reportId) {
    this.assertCompanyAccess(auth, companyId);
    const rows = await this.db
      .select()
      .from(reportFiles)
      .where(
        and(
          eq(reportFiles.id, reportId),
          eq(reportFiles.companyId, companyId),
          this.companyScope(auth, reportFiles.companyId),
        ),
      )
      .limit(1);
    return rows[0] ?? null;
  }

  async createReportFile(auth, companyId, record) {
    this.assertCompanyAccess(auth, companyId);
    const [created] = await this.db
      .insert(reportFiles)
      .values({
        companyId,
        payrollRunId: record.payrollRunId,
        reportType: record.reportType,
        fileName: record.fileName,
        mimeType: record.mimeType,
        fileSizeBytes: record.fileSizeBytes,
        checksumSha256: record.checksumSha256,
        fileContent: record.fileContent,
        generatedBy: record.generatedBy,
      })
      .returning({
        id: reportFiles.id,
        companyId: reportFiles.companyId,
        payrollRunId: reportFiles.payrollRunId,
        reportType: reportFiles.reportType,
        fileName: reportFiles.fileName,
        mimeType: reportFiles.mimeType,
        fileSizeBytes: reportFiles.fileSizeBytes,
        checksumSha256: reportFiles.checksumSha256,
        generatedBy: reportFiles.generatedBy,
        generatedAt: reportFiles.generatedAt,
      });
    return created;
  }
}
