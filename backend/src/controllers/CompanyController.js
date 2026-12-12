import { CompanyService } from '../services/CompanyService.js';

export class CompanyController {
  constructor(companyService = new CompanyService()) {
    this.companyService = companyService;
  }

  list = async (req, res, next) => {
    try {
      const rows = await this.companyService.listCompanies(req.auth);
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };

  pendingPayroll = async (req, res, next) => {
    try {
      const now = new Date();
      const month = Number(req.query.month ?? now.getMonth() + 1);
      const year = Number(req.query.year ?? now.getFullYear());
      const summary = await this.companyService.getPendingPayrollSummary(req.auth, month, year);
      res.status(200).json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  };

  getById = async (req, res, next) => {
    try {
      const company = await this.companyService.getCompany(
        req.auth,
        String(req.params.companyId),
      );
      res.status(200).json({ success: true, data: company });
    } catch (err) {
      next(err);
    }
  };

  create = async (req, res, next) => {
    try {
      const created = await this.companyService.createCompany(req.auth, req.body);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  update = async (req, res, next) => {
    try {
      const updated = await this.companyService.updateCompany(
        req.auth,
        String(req.params.companyId),
        req.body,
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  listBranches = async (req, res, next) => {
    try {
      const rows = await this.companyService.listBranches(
        req.auth,
        String(req.params.companyId),
      );
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };

  createBranch = async (req, res, next) => {
    try {
      const created = await this.companyService.createBranch(
        req.auth,
        String(req.params.companyId),
        req.body,
      );
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  updateBranch = async (req, res, next) => {
    try {
      const updated = await this.companyService.updateBranch(
        req.auth,
        String(req.params.companyId),
        String(req.params.branchId),
        req.body,
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  listRegistrations = async (req, res, next) => {
    try {
      const rows = await this.companyService.listRegistrations(
        req.auth,
        String(req.params.companyId),
      );
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };

  createRegistration = async (req, res, next) => {
    try {
      const created = await this.companyService.createRegistration(
        req.auth,
        String(req.params.companyId),
        req.body,
      );
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  updateRegistration = async (req, res, next) => {
    try {
      const updated = await this.companyService.updateRegistration(
        req.auth,
        String(req.params.companyId),
        String(req.params.registrationId),
        req.body,
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };
}
