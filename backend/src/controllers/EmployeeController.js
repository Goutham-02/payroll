import { ValidationError } from '../models/errors.js';
import { EmployeeService } from '../services/EmployeeService.js';

export class EmployeeController {
  constructor(employeeService = new EmployeeService()) {
    this.employeeService = employeeService;
  }

  list = async (req, res, next) => {
    try {
      const { status, branchId, search } = req.query;
      const rows = await this.employeeService.listEmployees(
        req.auth,
        String(req.params.companyId),
        { status, branchId, search },
      );
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };

  getById = async (req, res, next) => {
    try {
      const employee = await this.employeeService.getEmployee(
        req.auth,
        String(req.params.companyId),
        String(req.params.employeeId),
      );
      res.status(200).json({ success: true, data: employee });
    } catch (err) {
      next(err);
    }
  };

  create = async (req, res, next) => {
    try {
      const created = await this.employeeService.createEmployee(
        req.auth,
        String(req.params.companyId),
        req.body,
      );
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  update = async (req, res, next) => {
    try {
      const updated = await this.employeeService.updateEmployee(
        req.auth,
        String(req.params.companyId),
        String(req.params.employeeId),
        req.body,
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  exit = async (req, res, next) => {
    try {
      const updated = await this.employeeService.processExit(
        req.auth,
        String(req.params.companyId),
        String(req.params.employeeId),
        req.body,
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };

  bulkImport = async (req, res, next) => {
    try {
      if (!req.file) {
        throw new ValidationError('Upload an Excel (.xlsx/.xls) or CSV (.csv) file');
      }
      const result = await this.employeeService.bulkImport(
        req.auth,
        String(req.params.companyId),
        req.file.buffer,
        req.file.originalname,
      );
      res.status(200).json({ success: true, data: result });
    } catch (err) {
      next(err);
    }
  };
}
