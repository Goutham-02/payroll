import { payrollPeriodSchema, unlockPayrollSchema, uuidSchema } from '@payroll/shared';
import { Router } from 'express';
import { z } from 'zod';
import { PayrollController } from '../controllers/PayrollController.js';
import { requireCompanyParam, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';

const companyParam = z.object({ companyId: uuidSchema });
const lineParam = z.object({ companyId: uuidSchema, lineId: uuidSchema });
const issueParam = z.object({ companyId: uuidSchema, issueId: uuidSchema });
const runQuery = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export function createPayrollRoutes(authMiddleware, controller = new PayrollController()) {
  const router = Router({ mergeParams: true });

  router.use(authMiddleware, validateParams(companyParam), requireCompanyParam('companyId'));

  router.get('/', validateQuery(runQuery), controller.getRun);
  router.get('/history', controller.getHistory);
  router.get('/verification', validateQuery(runQuery), controller.getVerification);
  router.get('/lines/:lineId', validateParams(lineParam), controller.getLine);

  router.post(
    '/verification/run',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(payrollPeriodSchema),
    controller.runVerification,
  );
  router.post(
    '/verification/:issueId/acknowledge',
    requireRole('ADMIN', 'CONSULTANT'),
    validateParams(issueParam),
    controller.acknowledgeIssue,
  );

  router.post(
    '/calculate',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(payrollPeriodSchema),
    controller.calculate,
  );
  router.post(
    '/recalculate',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(payrollPeriodSchema),
    controller.calculate,
  );
  router.post(
    '/verify',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(payrollPeriodSchema),
    controller.verify,
  );
  router.post(
    '/approve',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(payrollPeriodSchema),
    controller.approve,
  );
  router.post(
    '/lock',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(payrollPeriodSchema),
    controller.lock,
  );
  router.post(
    '/unlock',
    requireRole('ADMIN'),
    validateBody(unlockPayrollSchema),
    controller.unlock,
  );

  return router;
}
