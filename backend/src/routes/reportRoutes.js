import { generateReportSchema, uuidSchema } from '@payroll/shared';
import { Router } from 'express';
import { z } from 'zod';
import { ReportController } from '../controllers/ReportController.js';
import { requireCompanyParam, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';

const companyParam = z.object({ companyId: uuidSchema });
const reportParam = z.object({ companyId: uuidSchema, reportId: uuidSchema });
const listQuery = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export function createReportRoutes(authMiddleware, controller = new ReportController()) {
  const router = Router({ mergeParams: true });

  router.use(authMiddleware, validateParams(companyParam), requireCompanyParam('companyId'));

  router.get('/', validateQuery(listQuery), controller.list);
  router.get('/:reportId/download', validateParams(reportParam), controller.download);

  router.post(
    '/generate',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(generateReportSchema),
    controller.generate,
  );

  return router;
}
