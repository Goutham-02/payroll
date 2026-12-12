import { SalaryService } from '../services/SalaryService.js';

export class SalaryController {
  constructor(salaryService = new SalaryService()) {
    this.salaryService = salaryService;
  }

  listComponents = async (req, res, next) => {
    try {
      const rows = await this.salaryService.listComponents(req.auth, String(req.params.companyId));
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };

  createComponent = async (req, res, next) => {
    try {
      const created = await this.salaryService.createComponent(
        req.auth,
        String(req.params.companyId),
        req.body,
      );
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  updateComponent = async (req, res, next) => {
    try {
      const updated = await this.salaryService.updateComponent(
        req.auth,
        String(req.params.companyId),
        String(req.params.componentId),
        req.body,
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  listStructures = async (req, res, next) => {
    try {
      const rows = await this.salaryService.listStructures(req.auth, String(req.params.companyId));
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };

  createStructure = async (req, res, next) => {
    try {
      const created = await this.salaryService.createStructure(
        req.auth,
        String(req.params.companyId),
        req.body,
      );
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  updateStructure = async (req, res, next) => {
    try {
      const updated = await this.salaryService.updateStructure(
        req.auth,
        String(req.params.companyId),
        String(req.params.structureId),
        req.body,
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  listEmployeeSalaries = async (req, res, next) => {
    try {
      const rows = await this.salaryService.listEmployeeSalaries(
        req.auth,
        String(req.params.companyId),
        String(req.params.employeeId),
      );
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };

  createSalaryRevision = async (req, res, next) => {
    try {
      const created = await this.salaryService.createSalaryRevision(
        req.auth,
        String(req.params.companyId),
        String(req.params.employeeId),
        req.body,
      );
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };
}
