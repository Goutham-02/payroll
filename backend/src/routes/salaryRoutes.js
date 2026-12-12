import {
  createSalaryComponentSchema,
  createSalaryRevisionSchema,
  createSalaryStructureSchema,
  updateSalaryComponentSchema,
  updateSalaryStructureSchema,
  uuidSchema,
} from '@payroll/shared';
import { Router } from 'express';
import { z } from 'zod';
import { SalaryController } from '../controllers/SalaryController.js';
import { requireCompanyParam, requireRole } from '../middleware/auth.js';
import { validateBody, validateParams } from '../middleware/validate.js';

const companyParam = z.object({ companyId: uuidSchema });
const componentParam = z.object({ companyId: uuidSchema, componentId: uuidSchema });
const structureParam = z.object({ companyId: uuidSchema, structureId: uuidSchema });
const employeeParam = z.object({ companyId: uuidSchema, employeeId: uuidSchema });

export function createSalaryRoutes(authMiddleware, controller = new SalaryController()) {
  const router = Router({ mergeParams: true });

  router.use(authMiddleware, validateParams(companyParam), requireCompanyParam('companyId'));

  // Components
  router.get('/salary-components', controller.listComponents);
  router.post(
    '/salary-components',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(createSalaryComponentSchema),
    controller.createComponent,
  );
  router.patch(
    '/salary-components/:componentId',
    validateParams(componentParam),
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(updateSalaryComponentSchema),
    controller.updateComponent,
  );

  // Structures
  router.get('/salary-structures', controller.listStructures);
  router.post(
    '/salary-structures',
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(createSalaryStructureSchema),
    controller.createStructure,
  );
  router.patch(
    '/salary-structures/:structureId',
    validateParams(structureParam),
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(updateSalaryStructureSchema),
    controller.updateStructure,
  );

  // Employee Salary Revisions & History
  router.get(
    '/employees/:employeeId/salaries',
    validateParams(employeeParam),
    controller.listEmployeeSalaries,
  );
  router.post(
    '/employees/:employeeId/salaries',
    validateParams(employeeParam),
    requireRole('ADMIN', 'CONSULTANT'),
    validateBody(createSalaryRevisionSchema),
    controller.createSalaryRevision,
  );

  return router;
}
