import {
  createBranchSchema,
  createCompanySchema,
  createRegistrationSchema,
  updateBranchSchema,
  updateCompanySchema,
  updateRegistrationSchema,
  uuidSchema,
} from '@payroll/shared';
import { Router } from 'express';
import { z } from 'zod';
import { CompanyController } from '../controllers/CompanyController.js';
import { requireCompanyParam, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';

const companyIdParam = z.object({ companyId: uuidSchema });
const branchIdParam = z.object({ companyId: uuidSchema, branchId: uuidSchema });
const regIdParam = z.object({ companyId: uuidSchema, registrationId: uuidSchema });
const pendingQuerySchema = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export function createCompanyRoutes(authMiddleware, controller = new CompanyController()) {
  const router = Router();

  router.use(authMiddleware);

  router.get('/', controller.list);
  router.get('/payroll-pending', validateQuery(pendingQuerySchema), controller.pendingPayroll);
  router.post('/', requireRole('ADMIN'), validateBody(createCompanySchema), controller.create);

  router.get(
    '/:companyId',
    validateParams(companyIdParam),
    requireCompanyParam('companyId'),
    controller.getById,
  );
  router.patch(
    '/:companyId',
    validateParams(companyIdParam),
    requireCompanyParam('companyId'),
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(updateCompanySchema),
    controller.update,
  );

  router.get(
    '/:companyId/branches',
    validateParams(companyIdParam),
    requireCompanyParam('companyId'),
    controller.listBranches,
  );
  router.post(
    '/:companyId/branches',
    validateParams(companyIdParam),
    requireCompanyParam('companyId'),
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(createBranchSchema),
    controller.createBranch,
  );
  router.patch(
    '/:companyId/branches/:branchId',
    validateParams(branchIdParam),
    requireCompanyParam('companyId'),
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(updateBranchSchema),
    controller.updateBranch,
  );

  router.get(
    '/:companyId/registrations',
    validateParams(companyIdParam),
    requireCompanyParam('companyId'),
    controller.listRegistrations,
  );
  router.post(
    '/:companyId/registrations',
    validateParams(companyIdParam),
    requireCompanyParam('companyId'),
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(createRegistrationSchema),
    controller.createRegistration,
  );
  router.patch(
    '/:companyId/registrations/:registrationId',
    validateParams(regIdParam),
    requireCompanyParam('companyId'),
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(updateRegistrationSchema),
    controller.updateRegistration,
  );

  return router;
}
