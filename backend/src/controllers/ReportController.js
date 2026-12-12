import { ReportService } from '../services/ReportService.js';

export class ReportController {
  constructor(reportService = new ReportService()) {
    this.reportService = reportService;
  }

  list = async (req, res, next) => {
    try {
      const { month, year } = req.query;
      const result = await this.reportService.listReports(
        req.auth,
        req.params.companyId,
        month ? Number(month) : undefined,
        year ? Number(year) : undefined,
      );
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  preview = async (req, res, next) => {
    try {
      const { month, year } = req.query;
      const data = await this.reportService.previewWorkbook(req.auth, req.params.companyId, month, year);
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  generate = async (req, res, next) => {
    try {
      const { month, year, reportType } = req.body;
      const { report } = await this.reportService.generateReport(
        req.auth,
        req.params.companyId,
        month,
        year,
        reportType,
      );
      res.status(201).json({ success: true, data: report });
    } catch (err) {
      next(err);
    }
  };

  download = async (req, res, next) => {
    try {
      const file = await this.reportService.downloadReport(
        req.auth,
        req.params.companyId,
        req.params.reportId,
      );
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      res.setHeader('X-Checksum-Sha256', file.checksumSha256);
      res.status(200).send(Buffer.from(file.fileContent));
    } catch (err) {
      next(err);
    }
  };
}
