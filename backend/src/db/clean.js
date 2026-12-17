import pg from 'pg';
import { getEnv } from '../config/env.js';
import { logger } from '../config/logger.js';

const { Client } = pg;

const BUSINESS_TABLES = [
  'audit_logs',
  'report_files',
  'verification_issues',
  'payroll_lines',
  'monthly_adjustments',
  'attendance_entries',
  'attendance_import_templates',
  'payroll_runs',
  'esi_contribution_periods',
  'pt_slabs',
  'statutory_config',
  'employee_salary_components',
  'employee_salaries',
  'salary_structure_components',
  'salary_structures',
  'salary_components',
  'employees',
  'company_registrations',
  'branches',
  'user_company_access',
  'companies',
  'refresh_tokens',
];

async function cleanDatabase() {
  const env = getEnv();
  const quotedTables = BUSINESS_TABLES.map((t) => `"${t}"`).join(', ');

  const client = new Client({ connectionString: env.DATABASE_URL });
  await client.connect();

  try {
    await client.query(`TRUNCATE TABLE ${quotedTables} RESTART IDENTITY CASCADE;`);
    logger.info({ tableCount: BUSINESS_TABLES.length }, 'Database cleaned successfully (auth preserved)');
  } finally {
    await client.end();
  }
}

cleanDatabase().catch((err) => {
  logger.error({ err }, 'Database cleanup failed');
  process.exit(1);
});
