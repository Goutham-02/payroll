import { loginSchema } from '@payroll/shared';
import { Router } from 'express';
import { AuthController } from '../controllers/AuthController.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';

export function createAuthRoutes(authMiddleware, controller = new AuthController()) {
  const router = Router();

  router.post('/login', authRateLimiter, validateBody(loginSchema), controller.login);
  router.post('/refresh', authRateLimiter, controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authMiddleware, controller.me);

  return router;
}
