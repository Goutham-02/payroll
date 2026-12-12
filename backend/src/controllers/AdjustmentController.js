import { ValidationError } from '../models/errors.js';
import { AdjustmentService } from '../services/AdjustmentService.js';

export class AdjustmentController {
  constructor(adjustmentService = new AdjustmentService()) {
    this.adjustmentService = adjustmentService;
  }

  list = async (req, res, next) => {
    try {
      const now = new Date();
      const month = Number(req.query.month ?? now.getMonth() + 1);
      const year = Number(req.query.year ?? now.getFullYear());
      const result = await this.adjustmentService.listAdjustments(
        req.auth,
        String(req.params.companyId),
        month,
        year,
      );
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };

  create = async (req, res, next) => {
    try {
      const created = await this.adjustmentService.createAdjustment(
        req.auth,
        String(req.params.companyId),
        req.body,
      );
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  remove = async (req, res, next) => {
    try {
      const deleted = await this.adjustmentService.deleteAdjustment(
        req.auth,
        String(req.params.companyId),
        String(req.params.adjustmentId),
      );
      res.status(200).json({ success: true, data: deleted });
    } catch (err) {
      next(err);
    }
  };

  bulkImport = async (req, res, next) => {
    try {
      if (!req.file) {
        throw new ValidationError('Upload an Excel (.xlsx/.xls) or CSV (.csv) adjustments file');
      }
      const month = Number(req.body.month);
      const year = Number(req.body.year);
      if (!month || month < 1 || month > 12 || !year || year < 2000) {
        throw new ValidationError('Valid month (1-12) and year are required');
      }
      const result = await this.adjustmentService.bulkImport(
        req.auth,
        String(req.params.companyId),
        {
          fileBuffer: req.file.buffer,
          fileName: req.file.originalname,
          month,
          year,
        },
      );
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };
}
