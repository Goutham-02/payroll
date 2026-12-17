import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { ERROR_CODES } from '@payroll/shared';
import { getEnv } from './config/env.js';
import { logger } from './config/logger.js';
import { AdjustmentController } from './controllers/AdjustmentController.js';
import { AttendanceController } from './controllers/AttendanceController.js';
import { AuditController } from './controllers/AuditController.js';
import { AuthController } from './controllers/AuthController.js';
import { CompanyController } from './controllers/CompanyController.js';
import { EmployeeController } from './controllers/EmployeeController.js';
import { PayrollController } from './controllers/PayrollController.js';
import { ReportController } from './controllers/ReportController.js';
import { SalaryController } from './controllers/SalaryController.js';
import { StatutoryController } from './controllers/StatutoryController.js';
import { UserController } from './controllers/UserController.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { UserRepository } from './repositories/UserRepository.js';
import { createAdjustmentRoutes } from './routes/adjustmentRoutes.js';
import { createAttendanceRoutes } from './routes/attendanceRoutes.js';
import { createAuditRoutes } from './routes/auditRoutes.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createCompanyRoutes } from './routes/companyRoutes.js';
import { createEmployeeRoutes } from './routes/employeeRoutes.js';
import { createPayrollRoutes } from './routes/payrollRoutes.js';
import { createReportRoutes } from './routes/reportRoutes.js';
import { createSalaryRoutes } from './routes/salaryRoutes.js';
import { createStatutoryRoutes } from './routes/statutoryRoutes.js';
import { createUserRoutes } from './routes/userRoutes.js';
import { AdjustmentService } from './services/AdjustmentService.js';
import { AttendanceService } from './services/AttendanceService.js';
import { AuthService } from './services/AuthService.js';
import { CompanyService } from './services/CompanyService.js';
import { EmployeeService } from './services/EmployeeService.js';
import { PayrollService } from './services/PayrollService.js';
import { ReportService } from './services/ReportService.js';
import { SalaryService } from './services/SalaryService.js';
import { StatutoryService } from './services/StatutoryService.js';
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
    cors((req, callback) => {
      const origin = req.get('origin');
      const requestOrigin = req.get('host') ? `${req.protocol}://${req.get('host')}` : null;
      if (!origin || origin === requestOrigin || allowedOrigins.includes(origin)) {
        callback(null, { origin: true, credentials: true });
      } else {
        callback(new Error(`Origin ${origin} is not allowed by CORS`));
      }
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
  const salaryController = new SalaryController(deps.salaryService ?? new SalaryService());
  const statutoryController = new StatutoryController(
    deps.statutoryService ?? new StatutoryService(),
  );
  const attendanceController = new AttendanceController(
    deps.attendanceService ?? new AttendanceService(),
  );
  const adjustmentController = new AdjustmentController(
    deps.adjustmentService ?? new AdjustmentService(),
  );
  const payrollController = new PayrollController(
    deps.payrollService ?? new PayrollService(),
    deps.verificationService,
  );
  const reportController = new ReportController(deps.reportService ?? new ReportService());
  const auditController = new AuditController(deps.auditRepo);

  app.use('/api/v1/auth', createAuthRoutes(authMiddleware, authController));
  app.use('/api/v1/users', createUserRoutes(authMiddleware, userController));
  app.use('/api/v1/companies', createCompanyRoutes(authMiddleware, companyController));
  app.use(
    '/api/v1/companies/:companyId/employees',
    createEmployeeRoutes(authMiddleware, employeeController),
  );
  app.use('/api/v1/companies/:companyId', createSalaryRoutes(authMiddleware, salaryController));
  app.use(
    '/api/v1/companies/:companyId/attendance',
    createAttendanceRoutes(authMiddleware, attendanceController),
  );
  app.use(
    '/api/v1/companies/:companyId/adjustments',
    createAdjustmentRoutes(authMiddleware, adjustmentController),
  );
  app.use(
    '/api/v1/companies/:companyId/payroll',
    createPayrollRoutes(authMiddleware, payrollController),
  );
  app.use(
    '/api/v1/companies/:companyId/reports',
    createReportRoutes(authMiddleware, reportController),
  );
  app.use('/api/v1/statutory', createStatutoryRoutes(authMiddleware, statutoryController));
  app.use('/api/v1/audit-logs', createAuditRoutes(authMiddleware, auditController));

  app.use('/api', (_req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: ERROR_CODES.NOT_FOUND,
        message: 'API endpoint not found',
      },
    });
  });

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const frontendDistDir = path.resolve(__dirname, '../../frontend/dist');
  const frontendIndexHtml = path.join(frontendDistDir, 'index.html');
  if (env.NODE_ENV === 'production' && fs.existsSync(frontendIndexHtml)) {
    app.use(express.static(frontendDistDir));
    app.get('*', (_req, res) => {
      res.sendFile(frontendIndexHtml);
    });
  }

  app.use(errorHandler);

  return app;
}
