import { saveAttendanceGridSchema, uuidSchema } from '@payroll/shared';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AttendanceController } from '../controllers/AttendanceController.js';
import { requireCompanyParam, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const companyParam = z.object({ companyId: uuidSchema });
const gridQuery = z.object({
  month: z.coerce.number().int().min(1).max(12).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export function createAttendanceRoutes(authMiddleware, controller = new AttendanceController()) {
  const router = Router({ mergeParams: true });

  router.use(authMiddleware, validateParams(companyParam), requireCompanyParam('companyId'));

  router.get('/', validateQuery(gridQuery), controller.getGrid);
  router.post(
    '/preview',
    requireRole('ADMIN', 'CONSULTANT', 'DATA_ENTRY'),
    upload.single('file'),
    controller.preview,
  );
  router.post(
    '/import',
    requireRole('ADMIN', 'CONSULTANT', 'DATA_ENTRY'),
    upload.single('file'),
    controller.importFile,
  );
  router.put(
    '/',
    requireRole('ADMIN', 'CONSULTANT', 'DATA_ENTRY'),
    validateBody(saveAttendanceGridSchema),
    controller.saveGrid,
  );

  return router;
}
