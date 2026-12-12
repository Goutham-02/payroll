import { createUserSchema, updateUserSchema, uuidSchema } from '@payroll/shared';
import { Router } from 'express';
import { z } from 'zod';
import { UserController } from '../controllers/UserController.js';
import { requireRole } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';

const userIdParamSchema = z.object({ userId: uuidSchema });

export function createUserRoutes(authMiddleware, controller = new UserController()) {
  const router = Router();

  router.use(authMiddleware, requireRole('ADMIN'));

  router.get('/', controller.list);
  router.post('/', validateBody(createUserSchema), controller.create);
  router.patch(
    '/:userId',
    validateParams(userIdParamSchema),
    validateBody(updateUserSchema),
    controller.update,
  );

  return router;
}
