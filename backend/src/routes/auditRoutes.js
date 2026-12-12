import { uuidSchema } from '@payroll/shared';
import { Router } from 'express';
import { z } from 'zod';
import { AuditController } from '../controllers/AuditController.js';
import { validateQuery } from '../middleware/validate.js';

const auditFilterSchema = z.object({
  companyId: uuidSchema.optional().or(z.literal('')),
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(80).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export function createAuditRoutes(authMiddleware, controller = new AuditController()) {
  const router = Router();

  router.use(authMiddleware);
  router.get('/', validateQuery(auditFilterSchema), controller.list);

  return router;
}
