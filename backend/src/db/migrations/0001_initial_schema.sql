-- Initial Schema Migration for Multi-Company Indian Payroll Management System

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Enums
CREATE TYPE "role_name" AS ENUM ('ADMIN', 'CONSULTANT', 'DATA_ENTRY', 'VIEWER');
CREATE TYPE "registration_type" AS ENUM ('EPFO', 'ESIC', 'PT', 'LWF');
CREATE TYPE "gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');
CREATE TYPE "employee_status" AS ENUM ('ACTIVE', 'EXITED', 'ON_HOLD');
CREATE TYPE "component_type" AS ENUM ('EARNING', 'DEDUCTION');
CREATE TYPE "formula_type" AS ENUM ('FIXED', 'PERCENT_OF_BASIC', 'PERCENT_OF_GROSS', 'BALANCING');
CREATE TYPE "payroll_run_status" AS ENUM ('DRAFT', 'CALCULATED', 'VERIFIED', 'APPROVED', 'LOCKED');
CREATE TYPE "adjustment_type" AS ENUM (
  'BONUS', 'INCENTIVE', 'OT', 'ARREAR', 'ADVANCE', 'LOAN_RECOVERY', 'OTHER_DEDUCTION', 'OTHER_EARNING'
);
CREATE TYPE "esi_period_type" AS ENUM ('APR_SEP', 'OCT_MAR');
CREATE TYPE "issue_severity" AS ENUM ('BLOCKING', 'WARNING');
CREATE TYPE "report_type" AS ENUM (
  'PAYSHEET_XLSX', 'EPFO_ECR_TXT', 'ESIC_XLS', 'EPF_CALC_XLSX', 'ESI_CALC_XLSX'
);
CREATE TYPE "statutory_value_type" AS ENUM ('DECIMAL', 'INTEGER', 'ROUNDING_MODE', 'BOOLEAN');
CREATE TYPE "attendance_source" AS ENUM ('IMPORT', 'MANUAL');

-- 2. Companies & Branches
CREATE TABLE "companies" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" varchar(200) NOT NULL,
  "legal_name" varchar(250),
  "pan" varchar(10) NOT NULL,
  "tan" varchar(10),
  "address" text NOT NULL,
  "city" varchar(100) NOT NULL,
  "state" varchar(100) NOT NULL,
  "pincode" varchar(10) NOT NULL,
  "payroll_policy" jsonb NOT NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "idx_companies_name" ON "companies" ("name");

CREATE TABLE "branches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "code" varchar(30) NOT NULL,
  "name" varchar(150) NOT NULL,
  "address" text,
  "state" varchar(100) NOT NULL,
  "is_head_office" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "uq_branches_company_code" ON "branches" ("company_id", "code");
CREATE INDEX "idx_branches_company_id" ON "branches" ("company_id");

CREATE TABLE "company_registrations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "branch_id" uuid REFERENCES "branches"("id") ON DELETE SET NULL,
  "type" "registration_type" NOT NULL,
  "registration_code" varchar(100) NOT NULL,
  "state" varchar(100) NOT NULL,
  "effective_from" date NOT NULL,
  "effective_to" date,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "idx_company_registrations_company_type" ON "company_registrations" ("company_id", "type");
CREATE UNIQUE INDEX "uq_company_registrations_company_type_code" ON "company_registrations" ("company_id", "type", "registration_code");

-- 3. Auth & RBAC
CREATE TABLE "roles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" "role_name" NOT NULL UNIQUE,
  "description" text NOT NULL,
  "permissions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE "users" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "email" varchar(255) NOT NULL UNIQUE,
  "password_hash" text NOT NULL,
  "full_name" varchar(150) NOT NULL,
  "role_id" uuid NOT NULL REFERENCES "roles"("id") ON DELETE RESTRICT,
  "is_active" boolean NOT NULL DEFAULT true,
  "last_login_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "idx_users_role_id" ON "users" ("role_id");

CREATE TABLE "refresh_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token_hash" varchar(128) NOT NULL UNIQUE,
  "family_id" uuid NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "revoked_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "idx_refresh_tokens_user_id" ON "refresh_tokens" ("user_id");
CREATE INDEX "idx_refresh_tokens_family_id" ON "refresh_tokens" ("family_id");

CREATE TABLE "user_company_access" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "uq_user_company_access_user_company" ON "user_company_access" ("user_id", "company_id");
CREATE INDEX "idx_user_company_access_company_id" ON "user_company_access" ("company_id");

-- 4. Employees
CREATE TABLE "employees" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "branch_id" uuid NOT NULL REFERENCES "branches"("id") ON DELETE RESTRICT,
  "employee_code" varchar(50) NOT NULL,
  "name" varchar(150) NOT NULL,
  "father_or_spouse_name" varchar(150),
  "gender" "gender" NOT NULL,
  "dob" date NOT NULL,
  "doj" date NOT NULL,
  "doe" date,
  "exit_reason" text,
  "uan_encrypted" text,
  "uan_hash" varchar(64),
  "uan_last4" varchar(4),
  "esi_ip_number" varchar(30),
  "bank_name" varchar(120),
  "bank_ifsc" varchar(11),
  "bank_account_encrypted" text,
  "bank_account_last4" varchar(4),
  "aadhaar_encrypted" text,
  "aadhaar_hash" varchar(64),
  "pan_encrypted" text,
  "status" "employee_status" NOT NULL DEFAULT 'ACTIVE',
  "pf_applicable" boolean NOT NULL DEFAULT true,
  "esi_applicable" boolean NOT NULL DEFAULT false,
  "pf_on_actual_wages" boolean NOT NULL DEFAULT false,
  "is_international_worker" boolean NOT NULL DEFAULT false,
  "pt_applicable" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "uq_employees_company_code" ON "employees" ("company_id", "employee_code");
CREATE UNIQUE INDEX "uq_employees_company_uan_hash" ON "employees" ("company_id", "uan_hash") WHERE "uan_hash" IS NOT NULL;
CREATE INDEX "idx_employees_company_status" ON "employees" ("company_id", "status");
CREATE INDEX "idx_employees_company_branch" ON "employees" ("company_id", "branch_id");
CREATE INDEX "idx_employees_company_esi_ip" ON "employees" ("company_id", "esi_ip_number");

-- 5. Salary Components, Structures & Revisions
CREATE TABLE "salary_components" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "code" varchar(50) NOT NULL,
  "name" varchar(150) NOT NULL,
  "type" "component_type" NOT NULL,
  "counts_for_epf_wage" boolean NOT NULL DEFAULT false,
  "counts_for_esi_wage" boolean NOT NULL DEFAULT false,
  "counts_for_pt_wage" boolean NOT NULL DEFAULT true,
  "is_fixed" boolean NOT NULL DEFAULT true,
  "is_pro_rata" boolean NOT NULL DEFAULT true,
  "formula_type" "formula_type" NOT NULL DEFAULT 'FIXED',
  "formula_value" numeric(14, 4),
  "display_order" integer NOT NULL DEFAULT 0,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "uq_salary_components_company_code" ON "salary_components" ("company_id", "code");
CREATE INDEX "idx_salary_components_company_id" ON "salary_components" ("company_id");

CREATE TABLE "salary_structures" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "name" varchar(150) NOT NULL,
  "description" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "uq_salary_structures_company_name" ON "salary_structures" ("company_id", "name");

CREATE TABLE "salary_structure_components" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "structure_id" uuid NOT NULL REFERENCES "salary_structures"("id") ON DELETE CASCADE,
  "component_id" uuid NOT NULL REFERENCES "salary_components"("id") ON DELETE RESTRICT,
  "default_amount" numeric(14, 2) NOT NULL DEFAULT 0.00,
  "formula_type" "formula_type" NOT NULL DEFAULT 'FIXED',
  "formula_value" numeric(14, 4)
);
CREATE UNIQUE INDEX "uq_salary_structure_components_struct_comp" ON "salary_structure_components" ("structure_id", "component_id");
CREATE INDEX "idx_salary_structure_components_company_id" ON "salary_structure_components" ("company_id");

CREATE TABLE "employee_salaries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "employee_id" uuid NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE,
  "structure_id" uuid REFERENCES "salary_structures"("id") ON DELETE SET NULL,
  "effective_from" date NOT NULL,
  "effective_to" date,
  "ctc_monthly" numeric(14, 2) NOT NULL DEFAULT 0.00,
  "gross_monthly" numeric(14, 2) NOT NULL DEFAULT 0.00,
  "revision_reason" text,
  "created_by" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "idx_employee_salaries_company_emp_eff" ON "employee_salaries" ("company_id", "employee_id", "effective_from");
CREATE UNIQUE INDEX "uq_employee_salaries_emp_eff_from" ON "employee_salaries" ("employee_id", "effective_from");

CREATE TABLE "employee_salary_components" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "employee_salary_id" uuid NOT NULL REFERENCES "employee_salaries"("id") ON DELETE CASCADE,
  "component_id" uuid NOT NULL REFERENCES "salary_components"("id") ON DELETE RESTRICT,
  "amount" numeric(14, 2) NOT NULL
);
CREATE UNIQUE INDEX "uq_employee_salary_components_sal_comp" ON "employee_salary_components" ("employee_salary_id", "component_id");
CREATE INDEX "idx_employee_salary_components_company_id" ON "employee_salary_components" ("company_id");

-- 6. Statutory Config, PT Slabs & ESI Periods
CREATE TABLE "statutory_config" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid REFERENCES "companies"("id") ON DELETE CASCADE,
  "key" varchar(80) NOT NULL,
  "value" varchar(120) NOT NULL,
  "value_type" "statutory_value_type" NOT NULL,
  "is_company_overridable" boolean NOT NULL DEFAULT false,
  "description" text,
  "effective_from" date NOT NULL,
  "effective_to" date,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_statutory_company_overridable_key" CHECK (
    "company_id" IS NULL OR "key" IN (
      'EPF_ROUNDING',
      'ESI_ROUNDING',
      'PT_ROUNDING',
      'NET_PAY_ROUNDING',
      'EPF_ADMIN_MIN_AMOUNT',
      'EPF_ALLOW_VOLUNTARY_HIGHER_WAGE'
    )
  ),
  CONSTRAINT "chk_statutory_effective_dates" CHECK (
    "effective_to" IS NULL OR "effective_to" >= "effective_from"
  )
);
CREATE INDEX "idx_statutory_config_company_key_eff" ON "statutory_config" ("company_id", "key", "effective_from");
CREATE UNIQUE INDEX "uq_statutory_config_company_key_eff_from"
  ON "statutory_config" ("company_id", "key", "effective_from") NULLS NOT DISTINCT;

CREATE TABLE "pt_slabs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid REFERENCES "companies"("id") ON DELETE CASCADE,
  "state" varchar(100) NOT NULL,
  "jurisdiction" varchar(120),
  "gender" "gender",
  "from_amount" numeric(14, 2) NOT NULL,
  "to_amount" numeric(14, 2),
  "tax_amount" numeric(14, 2) NOT NULL,
  "month_override" smallint,
  "effective_from" date NOT NULL,
  "effective_to" date,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_pt_slabs_amounts" CHECK ("to_amount" IS NULL OR "to_amount" >= "from_amount"),
  CONSTRAINT "chk_pt_slabs_month_override" CHECK (
    "month_override" IS NULL OR ("month_override" >= 1 AND "month_override" <= 12)
  ),
  CONSTRAINT "chk_pt_slabs_effective_dates" CHECK (
    "effective_to" IS NULL OR "effective_to" >= "effective_from"
  )
);
CREATE INDEX "idx_pt_slabs_company_state_eff" ON "pt_slabs" ("company_id", "state", "jurisdiction", "effective_from");
CREATE UNIQUE INDEX "uq_pt_slabs_unique_rule"
  ON "pt_slabs" ("company_id", "state", "jurisdiction", "gender", "month_override", "from_amount", "effective_from")
  NULLS NOT DISTINCT;

CREATE TABLE "esi_contribution_periods" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "employee_id" uuid NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE,
  "period_type" "esi_period_type" NOT NULL,
  "period_year" integer NOT NULL,
  "period_start" date NOT NULL,
  "period_end" date NOT NULL,
  "is_eligible_at_start" boolean NOT NULL,
  "initial_esi_wage" numeric(14, 2) NOT NULL,
  "crossed_ceiling_in_month" smallint,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "uq_esi_periods_company_emp_period"
  ON "esi_contribution_periods" ("company_id", "employee_id", "period_type", "period_year");
CREATE INDEX "idx_esi_periods_company_emp" ON "esi_contribution_periods" ("company_id", "employee_id", "period_year");

-- 7. Attendance, Adjustments, Payroll Runs & Lines
CREATE TABLE "attendance_import_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "name" varchar(120) NOT NULL,
  "column_mapping" jsonb NOT NULL,
  "header_row_index" integer NOT NULL DEFAULT 1,
  "is_default" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "uq_attendance_templates_company_name" ON "attendance_import_templates" ("company_id", "name");

CREATE TABLE "payroll_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "month" smallint NOT NULL,
  "year" integer NOT NULL,
  "status" "payroll_run_status" NOT NULL DEFAULT 'DRAFT',
  "days_in_month" smallint NOT NULL,
  "total_employees" integer NOT NULL DEFAULT 0,
  "total_gross" numeric(14, 2) NOT NULL DEFAULT 0.00,
  "total_deductions" numeric(14, 2) NOT NULL DEFAULT 0.00,
  "total_net_pay" numeric(14, 2) NOT NULL DEFAULT 0.00,
  "total_employer_cost" numeric(14, 2) NOT NULL DEFAULT 0.00,
  "statutory_snapshot_json" jsonb,
  "calculated_at" timestamptz,
  "calculated_by" uuid REFERENCES "users"("id") ON DELETE RESTRICT,
  "verified_at" timestamptz,
  "verified_by" uuid REFERENCES "users"("id") ON DELETE RESTRICT,
  "approved_at" timestamptz,
  "approved_by" uuid REFERENCES "users"("id") ON DELETE RESTRICT,
  "locked_at" timestamptz,
  "locked_by" uuid REFERENCES "users"("id") ON DELETE RESTRICT,
  "unlock_reason" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_payroll_runs_month" CHECK ("month" >= 1 AND "month" <= 12),
  CONSTRAINT "chk_payroll_runs_year" CHECK ("year" >= 2000 AND "year" <= 2100)
);
CREATE UNIQUE INDEX "uq_payroll_runs_company_month_year" ON "payroll_runs" ("company_id", "month", "year");
CREATE INDEX "idx_payroll_runs_company_status" ON "payroll_runs" ("company_id", "status");

CREATE TABLE "attendance_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "payroll_run_id" uuid NOT NULL REFERENCES "payroll_runs"("id") ON DELETE CASCADE,
  "employee_id" uuid NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE,
  "days_in_month" numeric(6, 2) NOT NULL,
  "present_days" numeric(6, 2) NOT NULL DEFAULT 0.00,
  "paid_leave_days" numeric(6, 2) NOT NULL DEFAULT 0.00,
  "weekly_off_days" numeric(6, 2) NOT NULL DEFAULT 0.00,
  "holiday_days" numeric(6, 2) NOT NULL DEFAULT 0.00,
  "lop_days" numeric(6, 2) NOT NULL DEFAULT 0.00,
  "ot_hours" numeric(8, 2) NOT NULL DEFAULT 0.00,
  "ncp_days" numeric(6, 2) NOT NULL DEFAULT 0.00,
  "payable_days" numeric(6, 2) NOT NULL DEFAULT 0.00,
  "esi_zero_wage_reason_code" varchar(10),
  "source" "attendance_source" NOT NULL DEFAULT 'MANUAL',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "uq_attendance_entries_run_emp" ON "attendance_entries" ("payroll_run_id", "employee_id");
CREATE INDEX "idx_attendance_entries_company_run" ON "attendance_entries" ("company_id", "payroll_run_id");

CREATE TABLE "monthly_adjustments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "payroll_run_id" uuid NOT NULL REFERENCES "payroll_runs"("id") ON DELETE CASCADE,
  "employee_id" uuid NOT NULL REFERENCES "employees"("id") ON DELETE CASCADE,
  "type" "adjustment_type" NOT NULL,
  "description" text NOT NULL,
  "amount" numeric(14, 2) NOT NULL,
  "counts_for_epf" boolean NOT NULL DEFAULT false,
  "counts_for_esi" boolean NOT NULL DEFAULT false,
  "counts_for_pt" boolean NOT NULL DEFAULT false,
  "created_by" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "idx_monthly_adjustments_company_run_emp" ON "monthly_adjustments" ("company_id", "payroll_run_id", "employee_id");

CREATE TABLE "payroll_lines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "payroll_run_id" uuid NOT NULL REFERENCES "payroll_runs"("id") ON DELETE CASCADE,
  "employee_id" uuid NOT NULL REFERENCES "employees"("id") ON DELETE RESTRICT,
  "employee_code" varchar(50) NOT NULL,
  "employee_name" varchar(150) NOT NULL,
  "branch_id" uuid NOT NULL REFERENCES "branches"("id") ON DELETE RESTRICT,
  "payable_days" numeric(6, 2) NOT NULL,
  "lop_days" numeric(6, 2) NOT NULL,
  "ncp_days" numeric(6, 2) NOT NULL,
  "earnings_json" jsonb NOT NULL,
  "deductions_json" jsonb NOT NULL,
  "gross_wages" numeric(14, 2) NOT NULL,
  "earned_gross" numeric(14, 2) NOT NULL,
  "epf_wage" numeric(14, 2) NOT NULL,
  "eps_wage" numeric(14, 2) NOT NULL,
  "edli_wage" numeric(14, 2) NOT NULL,
  "ee_epf" numeric(14, 2) NOT NULL,
  "er_eps" numeric(14, 2) NOT NULL,
  "er_epf_diff" numeric(14, 2) NOT NULL,
  "edli" numeric(14, 2) NOT NULL,
  "admin_charges" numeric(14, 2) NOT NULL,
  "esi_wage" numeric(14, 2) NOT NULL,
  "ee_esi" numeric(14, 2) NOT NULL,
  "er_esi" numeric(14, 2) NOT NULL,
  "pt" numeric(14, 2) NOT NULL,
  "total_deductions" numeric(14, 2) NOT NULL,
  "net_pay" numeric(14, 2) NOT NULL,
  "refund_of_advances" numeric(14, 2) NOT NULL DEFAULT 0.00,
  "esi_zero_wage_reason_code" varchar(10),
  "formula_trail_json" jsonb NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "uq_payroll_lines_run_emp" ON "payroll_lines" ("payroll_run_id", "employee_id");
CREATE INDEX "idx_payroll_lines_company_run" ON "payroll_lines" ("company_id", "payroll_run_id");

CREATE TABLE "verification_issues" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "payroll_run_id" uuid NOT NULL REFERENCES "payroll_runs"("id") ON DELETE CASCADE,
  "employee_id" uuid REFERENCES "employees"("id") ON DELETE CASCADE,
  "issue_code" varchar(80) NOT NULL,
  "severity" "issue_severity" NOT NULL,
  "message" text NOT NULL,
  "details_json" jsonb,
  "is_acknowledged" boolean NOT NULL DEFAULT false,
  "acknowledged_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "acknowledged_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "idx_verification_issues_company_run" ON "verification_issues" ("company_id", "payroll_run_id");

CREATE TABLE "report_files" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "payroll_run_id" uuid NOT NULL REFERENCES "payroll_runs"("id") ON DELETE CASCADE,
  "report_type" "report_type" NOT NULL,
  "file_name" varchar(255) NOT NULL,
  "mime_type" varchar(150) NOT NULL,
  "file_size_bytes" integer NOT NULL,
  "checksum_sha256" varchar(64) NOT NULL,
  "file_content" bytea NOT NULL,
  "generated_by" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "generated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "idx_report_files_company_run_type" ON "report_files" ("company_id", "payroll_run_id", "report_type");

-- 8. Append-only Audit Logs
CREATE TABLE "audit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid REFERENCES "companies"("id") ON DELETE SET NULL,
  "user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "action" varchar(80) NOT NULL,
  "entity_type" varchar(80) NOT NULL,
  "entity_id" varchar(80) NOT NULL,
  "old_value" jsonb,
  "new_value" jsonb,
  "reason" text,
  "ip_address" varchar(64),
  "user_agent" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "idx_audit_logs_company_created" ON "audit_logs" ("company_id", "created_at");
CREATE INDEX "idx_audit_logs_entity" ON "audit_logs" ("entity_type", "entity_id");
CREATE INDEX "idx_audit_logs_user_created" ON "audit_logs" ("user_id", "created_at");

-- 9. Database Triggers for Immutability & Rule Overlap Prevention

-- 9A. Append-only audit_logs
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only; % operations are forbidden', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- 9B. Prevent overlapping effective-date versions in statutory_config (including NULL company_id)
CREATE OR REPLACE FUNCTION prevent_statutory_config_overlap()
RETURNS trigger AS $$
DECLARE
  new_end date := COALESCE(NEW.effective_to, '9999-12-31'::date);
  conflict_count integer;
BEGIN
  SELECT COUNT(*) INTO conflict_count
  FROM "statutory_config" sc
  WHERE sc.id <> NEW.id
    AND sc.company_id IS NOT DISTINCT FROM NEW.company_id
    AND sc.key = NEW.key
    AND daterange(sc.effective_from, COALESCE(sc.effective_to, '9999-12-31'::date), '[]')
        && daterange(NEW.effective_from, new_end, '[]');

  IF conflict_count > 0 THEN
    RAISE EXCEPTION 'Overlapping effective-date range for statutory_config key=% (company_id=%)', NEW.key, NEW.company_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_statutory_config_no_overlap
  BEFORE INSERT OR UPDATE ON "statutory_config"
  FOR EACH ROW EXECUTE FUNCTION prevent_statutory_config_overlap();

-- 9C. Prevent overlapping effective-date / salary-band versions in pt_slabs (including NULL company_id)
CREATE OR REPLACE FUNCTION prevent_pt_slabs_overlap()
RETURNS trigger AS $$
DECLARE
  new_end date := COALESCE(NEW.effective_to, '9999-12-31'::date);
  new_to numeric := COALESCE(NEW.to_amount, 999999999999.99);
  conflict_count integer;
BEGIN
  SELECT COUNT(*) INTO conflict_count
  FROM "pt_slabs" ps
  WHERE ps.id <> NEW.id
    AND ps.company_id IS NOT DISTINCT FROM NEW.company_id
    AND ps.state = NEW.state
    AND ps.jurisdiction IS NOT DISTINCT FROM NEW.jurisdiction
    AND ps.gender IS NOT DISTINCT FROM NEW.gender
    AND ps.month_override IS NOT DISTINCT FROM NEW.month_override
    AND daterange(ps.effective_from, COALESCE(ps.effective_to, '9999-12-31'::date), '[]')
        && daterange(NEW.effective_from, new_end, '[]')
    AND numrange(ps.from_amount, COALESCE(ps.to_amount, 999999999999.99), '[]')
        && numrange(NEW.from_amount, new_to, '[]');

  IF conflict_count > 0 THEN
    RAISE EXCEPTION 'Overlapping PT slab version for state=%, jurisdiction=%, company_id=%', NEW.state, NEW.jurisdiction, NEW.company_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_pt_slabs_no_overlap
  BEFORE INSERT OR UPDATE ON "pt_slabs"
  FOR EACH ROW EXECUTE FUNCTION prevent_pt_slabs_overlap();

-- 9D. Locked payroll_runs immutability
CREATE OR REPLACE FUNCTION prevent_locked_payroll_run_mutation()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.status = 'LOCKED' THEN
    RAISE EXCEPTION 'Cannot delete a LOCKED payroll run';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status = 'LOCKED' THEN
    -- Only explicit unlock (transitioning away from LOCKED with a non-empty unlock_reason) is permitted
    IF NEW.status = 'LOCKED' OR NEW.unlock_reason IS NULL OR btrim(NEW.unlock_reason) = '' THEN
      RAISE EXCEPTION 'LOCKED payroll run is immutable; unlock requires ADMIN reason';
    END IF;
    -- Financial snapshot fields must stay untouched during unlock transition
    IF NEW.total_gross IS DISTINCT FROM OLD.total_gross
       OR NEW.total_deductions IS DISTINCT FROM OLD.total_deductions
       OR NEW.total_net_pay IS DISTINCT FROM OLD.total_net_pay
       OR NEW.statutory_snapshot_json IS DISTINCT FROM OLD.statutory_snapshot_json THEN
      RAISE EXCEPTION 'Cannot modify computed payroll totals on a LOCKED run';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_payroll_runs_lock_immutable
  BEFORE UPDATE OR DELETE ON "payroll_runs"
  FOR EACH ROW EXECUTE FUNCTION prevent_locked_payroll_run_mutation();

CREATE OR REPLACE FUNCTION prevent_locked_payroll_child_mutation()
RETURNS trigger AS $$
DECLARE
  target_run_id uuid;
  run_status "payroll_run_status";
BEGIN
  target_run_id := COALESCE(NEW.payroll_run_id, OLD.payroll_run_id);
  SELECT status INTO run_status FROM "payroll_runs" WHERE id = target_run_id;
  IF run_status = 'LOCKED' THEN
    RAISE EXCEPTION 'Payroll run % is LOCKED; child records are immutable', target_run_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_payroll_lines_lock_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON "payroll_lines"
  FOR EACH ROW EXECUTE FUNCTION prevent_locked_payroll_child_mutation();

CREATE TRIGGER trg_attendance_entries_lock_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON "attendance_entries"
  FOR EACH ROW EXECUTE FUNCTION prevent_locked_payroll_child_mutation();

CREATE TRIGGER trg_monthly_adjustments_lock_immutable
  BEFORE INSERT OR UPDATE OR DELETE ON "monthly_adjustments"
  FOR EACH ROW EXECUTE FUNCTION prevent_locked_payroll_child_mutation();
