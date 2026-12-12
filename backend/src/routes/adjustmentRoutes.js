import { createAdjustmentSchema, uuidSchema } from '@payroll/shared';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AdjustmentController } from '../controllers/AdjustmentController.js';
import { requireCompanyParam, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const companyParam = z.object({ companyId: uuidSchema });
const adjustmentParam = z.object({ companyId: uuidSchema, adjustmentId: uuidSchema });
const listQuery = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export function createAdjustmentRoutes(authMiddleware, controller = new AdjustmentController()) {
  const router = Router({ mergeParams: true });

  router.use(authMiddleware, validateParams(companyParam), requireCompanyParam('companyId'));

  router.get('/', validateQuery(listQuery), controller.list);
  router.post(
    '/',
    requireRole('ADMIN', 'CONSULTANT', 'DATA_ENTRY'),
    validateBody(createAdjustmentSchema),
    controller.create,
  );
  router.delete(
    '/:adjustmentId',
    validateParams(adjustmentParam),
    requireRole('ADMIN', 'CONSULTANT', 'DATA_ENTRY'),
    controller.remove,
  );
  router.post(
    '/import',
    requireRole('ADMIN', 'CONSULTANT', 'DATA_ENTRY'),
    upload.single('file'),
    controller.bulkImport,
  );

  return router;
}
