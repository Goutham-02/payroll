# System Architecture Overview

## 1. Monorepo Layout & Tech Stack
- **`/frontend`**: React 18 + JavaScript (JSX) + Vite + Tailwind CSS (dark-mode-default Google Material Design 3 UI/UX), TanStack Query, React Router, React Hook Form + Zod.
- **`/backend`**: Node.js 20+ (strict ESM `import`) + Express MVC (`controllers/`, `services/`, `repositories/`, `engine/`, `generators/`, `models/`, `db/schema/`), Drizzle ORM on NeonDB PostgreSQL, `bcrypt` password hashing, JWT access cookie + refresh token rotation (`httpOnly`), Helmet, rate limiting, and Pino structured logging.
- **`/packages/shared`**: Single source of truth for Zod validation schemas, enums, error codes, and statutory constants.
- **Electron Packaging Readiness:** The Express API holds zero in-memory session state (tokens are signed JWTs / persisted refresh tokens in Postgres), allowing `/backend` and `/frontend/dist` to be bundled inside an Electron shell cleanly.

## 2. Multi-Tenancy & `ScopedRepository`
- Every business table includes `company_id` (`UUID`).
- Exception: `statutory_config` and `pt_slabs` support `company_id IS NULL` for shared Indian statutory baselines and `company_id IS NOT NULL` for legally permissible company-specific overrides (`OVERRIDABLE_STATUTORY_KEYS`).
- All database access passes through [`ScopedRepository`](file:///Users/user/Desktop/payroll/backend/src/repositories/ScopedRepository.js), requiring an authenticated `AuthContext` (`userId`, `role`, `allowedCompanyIds`).
- Overlapping effective-date statutory rules are prevented by PostgreSQL exclusion/trigger checks.

## 3. Pure Payroll & Verification Engines (`backend/src/engine/`)
- **`payrollEngine.js`:** Zero DB, zero I/O, `decimal.js` arithmetic only. Consumes employee, salary components, attendance, adjustments, resolved statutory config, company policy (`lopBasis`, `earnedWageRounding`, `esiErRoundingLevel`, `recentLeftMonths`), PT slabs, and ESI contribution period state.
- **`verificationEngine.js`:** Zero DB, zero I/O. Checks missing/invalid/duplicate UAN & ESIC IP numbers, zero attendance, negative net pay, EPS age >= 58, exited-but-paid, joined-after-month-end, and configurable gross variance thresholds.

## 4. Immutability, Snapshots & Audit Trail
- **`audit_logs`** is append-only (PostgreSQL trigger blocks `UPDATE` and `DELETE`) with PII fields redacted via `redactForAudit`.
- **Locked Runs (`status = 'LOCKED'`):** Protected in both service layer and PostgreSQL triggers. All reports read strictly from persisted `payroll_lines` and `payroll_runs.statutory_snapshot_json` without recomputing from live employee/salary tables. Only `ADMIN` can unlock with a mandatory audited reason.

## 5. Report Generation Pipeline (`backend/src/generators/`)
- Every generator executes `ReportPreFlightValidator` before writing output.
- **`PaysheetXlsxGenerator`:** Single `.xlsx` workbook containing `Paysheet` (landscape Form-T with live formulas, Indian-word net pay, headcount balance, and recently left list), `PF` (portrait with cross-sheet links and A/c 1/10/2/21 abstract), and `ESI` (portrait with cross-sheet links and configurable employer rounding level).
- **`EcrTxtGenerator`:** EPFO ECR 2.0 `#~#`-delimited integer records without header or trailing newline (`// VERIFY-WITH-SAMPLE`).
- **`EsicContributionXlsGenerator`:** Legacy Excel 97–2003 BIFF8 `.xls` via SheetJS (`// VERIFY-WITH-SAMPLE`).
- Generated files are persisted in `report_files` with SHA-256 checksums.
