import { AuditRepository } from '../repositories/AuditRepository.js';

export class AuditController {
  constructor(auditRepo = new AuditRepository()) {
    this.auditRepo = auditRepo;
  }

  list = async (req, res, next) => {
    try {
      const { companyId, action, entityType, from, to, limit } = req.query;
      const rows = await this.auditRepo.listScoped(req.auth, {
        companyId: companyId || undefined,
        action: action || undefined,
        entityType: entityType || undefined,
        from: from ? new Date(from) : undefined,
        to: to ? new Date(to) : undefined,
        limit: limit ? Number(limit) : 100,
      });
      res.status(200).json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  };
}
