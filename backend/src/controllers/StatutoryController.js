import { StatutoryService } from '../services/StatutoryService.js';

export class StatutoryController {
  constructor(statutoryService = new StatutoryService()) {
    this.statutoryService = statutoryService;
  }

  listConfigs = async (req, res, next) => {
    try {
      const rows = await this.statutoryService.listConfigs(req.auth, {
        companyId: req.query.companyId,
        key: req.query.key,
      });
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };

  getEffectiveConfig = async (req, res, next) => {
    try {
      const asOf = req.query.asOf ?? new Date().toISOString().slice(0, 10);
      const resolved = await this.statutoryService.getEffectiveConfig(
        req.auth,
        String(req.query.companyId),
        asOf,
      );
      res.status(200).json({ success: true, data: resolved });
    } catch (err) {
      next(err);
    }
  };

  createConfig = async (req, res, next) => {
    try {
      const created = await this.statutoryService.createConfig(req.auth, req.body);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  listPtSlabs = async (req, res, next) => {
    try {
      const rows = await this.statutoryService.listPtSlabs(req.auth, {
        companyId: req.query.companyId,
        state: req.query.state,
      });
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };

  getEffectivePtSlabs = async (req, res, next) => {
    try {
      const asOf = req.query.asOf ?? new Date().toISOString().slice(0, 10);
      const slabs = await this.statutoryService.getEffectivePtSlabs(
        req.auth,
        String(req.query.companyId),
        String(req.query.state),
        req.query.jurisdiction ?? null,
        asOf,
      );
      res.status(200).json({ success: true, data: slabs });
    } catch (err) {
      next(err);
    }
  };

  createPtSlab = async (req, res, next) => {
    try {
      const created = await this.statutoryService.createPtSlab(req.auth, req.body);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };
}
