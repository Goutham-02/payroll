import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { AuthController } from './controllers/AuthController.js';
import { CompanyController } from './controllers/CompanyController.js';
import { EmployeeController } from './controllers/EmployeeController.js';
import { UserController } from './controllers/UserController.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { UserRepository } from './repositories/UserRepository.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createCompanyRoutes } from './routes/companyRoutes.js';
import { createEmployeeRoutes } from './routes/employeeRoutes.js';
import { createUserRoutes } from './routes/userRoutes.js';
import { AuthService } from './services/AuthService.js';
import { CompanyService } from './services/CompanyService.js';
import { EmployeeService } from './services/EmployeeService.js';
import { UserService } from './services/UserService.js';

export function createApp(deps = {}) {
  const env = getEnv();
  const app = express();

  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} is not allowed by CORS`));
        }
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  if (env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger }));
  }

  app.use('/api', apiRateLimiter);

  app.get('/api/v1/health', (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        timestamp: new Date().toISOString(),
      },
    });
  });

  const userRepo = deps.userRepo ?? new UserRepository();
  const authMiddleware = createAuthMiddleware(userRepo);

  const authController = new AuthController(deps.authService ?? new AuthService(userRepo));
  const userController = new UserController(deps.userService ?? new UserService(userRepo));
  const companyController = new CompanyController(deps.companyService ?? new CompanyService());
  const employeeController = new EmployeeController(deps.employeeService ?? new EmployeeService());

  app.use('/api/v1/auth', createAuthRoutes(authMiddleware, authController));
  app.use('/api/v1/users', createUserRoutes(authMiddleware, userController));
  app.use('/api/v1/companies', createCompanyRoutes(authMiddleware, companyController));
  app.use(
    '/api/v1/companies/:companyId/employees',
    createEmployeeRoutes(authMiddleware, employeeController),
  );

  app.use(errorHandler);

  return app;
}
