import {
  createEmployeeSchema,
  EMPLOYEE_STATUSES,
  exitEmployeeSchema,
  updateEmployeeSchema,
  uuidSchema,
} from '@payroll/shared';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { EmployeeController } from '../controllers/EmployeeController.js';
import { requireCompanyParam, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const companyIdParam = z.object({ companyId: uuidSchema });
const employeeIdParam = z.object({ companyId: uuidSchema, employeeId: uuidSchema });
const listQuerySchema = z.object({
  status: z.enum(EMPLOYEE_STATUSES).optional(),
  branchId: uuidSchema.optional(),
  search: z.string().max(100).optional(),
});

export function createEmployeeRoutes(authMiddleware, controller = new EmployeeController()) {
  const router = Router({ mergeParams: true });

  router.use(authMiddleware, validateParams(companyIdParam), requireCompanyParam('companyId'));

  router.get('/', validateQuery(listQuerySchema), controller.list);
  router.get('/:employeeId', validateParams(employeeIdParam), controller.getById);

  router.post(
    '/',
    requireRole('ADMIN', 'CONSULTANT', 'DATA_ENTRY'),
    validateBody(createEmployeeSchema),
    controller.create,
  );

  router.patch(
    '/:employeeId',
    validateParams(employeeIdParam),
    requireRole('ADMIN', 'CONSULTANT', 'DATA_ENTRY'),
    validateBody(updateEmployeeSchema),
    controller.update,
  );

  router.post(
    '/:employeeId/exit',
    validateParams(employeeIdParam),
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(exitEmployeeSchema),
    controller.exit,
  );

  router.post(
    '/import',
    requireRole('ADMIN', 'CONSULTANT', 'DATA_ENTRY'),
    upload.single('file'),
    controller.bulkImport,
  );

  return router;
}
