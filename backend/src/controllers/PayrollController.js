import { PayrollService } from '../services/PayrollService.js';
import { VerificationService } from '../services/VerificationService.js';

export class PayrollController {
  constructor(
    payrollService = new PayrollService(),
    verificationService = new VerificationService(),
  ) {
    this.payrollService = payrollService;
    this.verificationService = verificationService;
  }

  getHistory = async (req, res, next) => {
    try {
      const history = await this.payrollService.listHistory(
        req.auth,
        String(req.params.companyId),
      );
      res.status(200).json({ success: true, data: history });
    } catch (err) {
      next(err);
    }
  };

  getVerification = async (req, res, next) => {
    try {
      const now = new Date();
      const month = Number(req.query.month ?? now.getMonth() + 1);
      const year = Number(req.query.year ?? now.getFullYear());
      const result = await this.verificationService.getVerificationForMonth(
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

  runVerification = async (req, res, next) => {
    try {
      const { month, year } = req.body;
      const issues = await this.verificationService.runVerification(
        req.auth,
        String(req.params.companyId),
        month,
        year,
      );
      res.status(200).json({ success: true, data: issues });
    } catch (err) {
      next(err);
    }
  };

  acknowledgeIssue = async (req, res, next) => {
    try {
      const updated = await this.verificationService.acknowledgeIssue(
        req.auth,
        String(req.params.companyId),
        String(req.params.issueId),
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  getRun = async (req, res, next) => {
    try {
      const now = new Date();
      const month = Number(req.query.month ?? now.getMonth() + 1);
      const year = Number(req.query.year ?? now.getFullYear());
      const result = await this.payrollService.getRunDetails(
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

  getLine = async (req, res, next) => {
    try {
      const line = await this.payrollService.getLineDetails(
        req.auth,
        String(req.params.companyId),
        String(req.params.lineId),
      );
      res.status(200).json({ success: true, data: line });
    } catch (err) {
      next(err);
    }
  };

  calculate = async (req, res, next) => {
    try {
      const { month, year } = req.body;
      const result = await this.payrollService.calculateRun(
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

  verify = async (req, res, next) => {
    try {
      const { month, year } = req.body;
      const updated = await this.payrollService.transitionStatus(
        req.auth,
        String(req.params.companyId),
        month,
        year,
        'VERIFY',
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  approve = async (req, res, next) => {
    try {
      const { month, year } = req.body;
      const updated = await this.payrollService.transitionStatus(
        req.auth,
        String(req.params.companyId),
        month,
        year,
        'APPROVE',
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  lock = async (req, res, next) => {
    try {
      const { month, year } = req.body;
      const updated = await this.payrollService.transitionStatus(
        req.auth,
        String(req.params.companyId),
        month,
        year,
        'LOCK',
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  unlock = async (req, res, next) => {
    try {
      const { month, year, reason } = req.body;
      const updated = await this.payrollService.transitionStatus(
        req.auth,
        String(req.params.companyId),
        month,
        year,
        'UNLOCK',
        reason,
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };
}
