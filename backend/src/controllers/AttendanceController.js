import { attendanceColumnMappingSchema } from '@payroll/shared';
import { ValidationError } from '../models/errors.js';
import { AttendanceService } from '../services/AttendanceService.js';

export class AttendanceController {
  constructor(attendanceService = new AttendanceService()) {
    this.attendanceService = attendanceService;
  }

  getGrid = async (req, res, next) => {
    try {
      const now = new Date();
      const month = Number(req.query.month ?? now.getMonth() + 1);
      const year = Number(req.query.year ?? now.getFullYear());
      const data = await this.attendanceService.getAttendanceGrid(
        req.auth,
        String(req.params.companyId),
        month,
        year,
      );
      res.status(200).json({ success: true, data });
    } catch (err) {
      next(err);
    }
  };

  preview = async (req, res, next) => {
    try {
      if (!req.file) {
        throw new ValidationError('Upload an Excel (.xlsx/.xls) or CSV (.csv) attendance file');
      }
      const headerRowIndex = Number(req.body.headerRowIndex ?? 1);
      const result = await this.attendanceService.previewFile(
        req.auth,
        String(req.params.companyId),
        req.file.buffer,
        req.file.originalname,
        headerRowIndex,
      );
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  importFile = async (req, res, next) => {
    try {
      if (!req.file) {
        throw new ValidationError('Upload an Excel (.xlsx/.xls) or CSV (.csv) attendance file');
      }
      const month = Number(req.body.month);
      const year = Number(req.body.year);
      if (!month || month < 1 || month > 12 || !year || year < 2000) {
        throw new ValidationError('Valid month (1-12) and year are required');
      }

      let rawMapping = req.body.columnMapping;
      if (typeof rawMapping === 'string') {
        try {
          rawMapping = JSON.parse(rawMapping);
        } catch {
          throw new ValidationError('columnMapping must be valid JSON');
        }
      }
      const parsedMapping = attendanceColumnMappingSchema.parse(rawMapping);

      const result = await this.attendanceService.importAttendance(
        req.auth,
        String(req.params.companyId),
        {
          fileBuffer: req.file.buffer,
          fileName: req.file.originalname,
          month,
          year,
          columnMapping: parsedMapping,
          headerRowIndex: Number(req.body.headerRowIndex ?? 1),
          saveTemplateName: req.body.saveTemplateName?.trim() || undefined,
        },
      );
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  saveGrid = async (req, res, next) => {
    try {
      const result = await this.attendanceService.saveGrid(
        req.auth,
        String(req.params.companyId),
        req.body,
      );
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };
}
