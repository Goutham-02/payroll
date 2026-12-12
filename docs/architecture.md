# System Architecture Overview

## 1. Multi-Tenancy & ScopedRepository
- Every business table includes `company_id` (UUID).
- Exception: `statutory_config` and `pt_slabs` support `company_id IS NULL` for shared Indian statutory baselines and `company_id IS NOT NULL` for legally permissible company-specific overrides.
- All database access passes through `ScopedRepository`, which requires `AuthContext` (`userId`, `role`, `allowedCompanyIds`).
- Global statutory rows (`company_id IS NULL`) are read-only for non-`ADMIN` users, and company-level overrides are restricted to an explicit allowlist of legally configurable keys (`OVERRIDABLE_STATUTORY_KEYS`).

## 2. Sensitive Field Encryption
- `uan`, `bank_account`, `aadhaar`, and `pan` are encrypted at the application layer using **AES-256-GCM** (`iv:authTag:ciphertext`) before persistence.
- `uan_hash` and `aadhaar_hash` store keyed **HMAC-SHA256** blind indexes for uniqueness enforcement and duplicate detection without storing plaintext.
- Pino logger redacts all sensitive keys (`password`, `token`, `uan`, `bankAccount`, `aadhaar`, `pan`).

## 3. Immutability & Audit Trail
- `audit_logs` is append-only (enforced by PostgreSQL trigger blocking `UPDATE` and `DELETE`).
- Locked payroll runs (`status = 'LOCKED'`) are immutable at both the service layer and PostgreSQL trigger level (`payroll_lines`, `attendance_entries`, `monthly_adjustments`, and financial summary fields).
- Approved/locked payroll runs retain the exact statutory config snapshot used during calculation.
