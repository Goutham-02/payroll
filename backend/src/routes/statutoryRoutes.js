import {
  createPtSlabSchema,
  upsertStatutoryConfigSchema,
  uuidSchema,
} from '@payroll/shared';
import { Router } from 'express';
import { z } from 'zod';
import { StatutoryController } from '../controllers/StatutoryController.js';
import { requireRole } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';

const configListQuery = z.object({
  companyId: uuidSchema.optional(),
  key: z.string().max(80).optional(),
});

const effectiveConfigQuery = z.object({
  companyId: uuidSchema,
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const ptListQuery = z.object({
  companyId: uuidSchema.optional(),
  state: z.string().max(100).optional(),
});

const effectivePtQuery = z.object({
  companyId: uuidSchema,
  state: z.string().min(2).max(100),
  jurisdiction: z.string().max(120).optional(),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export function createStatutoryRoutes(authMiddleware, controller = new StatutoryController()) {
  const router = Router();

  router.use(authMiddleware);

  router.get('/config', validateQuery(configListQuery), controller.listConfigs);
  router.get('/config/effective', validateQuery(effectiveConfigQuery), controller.getEffectiveConfig);
  router.post(
    '/config',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(upsertStatutoryConfigSchema),
    controller.createConfig,
  );

  router.get('/pt-slabs', validateQuery(ptListQuery), controller.listPtSlabs);
  router.get('/pt-slabs/effective', validateQuery(effectivePtQuery), controller.getEffectivePtSlabs);
  router.post(
    '/pt-slabs',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(createPtSlabSchema),
    controller.createPtSlab,
  );

  return router;
}
