# Operations, Backups & Hardening Runbook

## 1. PostgreSQL / NeonDB Backup Strategy

### Point-in-Time Recovery (NeonDB)
- Use NeonDB branch snapshots / PITR before every schema migration (`npm run db:migrate`) or bulk seed operation.
- Create an isolated schema/preview branch when testing Drizzle migrations against production-shaped data before applying to `main`.

### Logical Backups (`pg_dump`)
Run scheduled daily logical backups against the **direct** (unpooled) connection string `DATABASE_URL`:

```bash
pg_dump "$DATABASE_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="payroll_backup_$(date +%Y%m%d_%H%M%S).dump"
```

Verify restores periodically into an isolated NeonDB scratch branch:

```bash
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --dbname="$SCRATCH_DATABASE_URL" \
  payroll_backup_YYYYMMDD_HHMMSS.dump
```

### Critical Key Co-Backup Rule
- **`DATA_ENCRYPTION_KEY`** (32-byte AES-256-GCM key) and **`DATA_HASH_KEY`** (HMAC-SHA256 blind index key) MUST be backed up in your secrets manager alongside database snapshots.
- Restoring a database snapshot without the matching `DATA_ENCRYPTION_KEY` leaves `uan_encrypted`, `bank_account_encrypted`, `aadhaar_encrypted`, and `pan_encrypted` undecryptable.

## 2. Error Handling & Resilience
- **Typed Error Envelope (`backend/src/middleware/errorHandler.js`):** All API failures return `{ success: false, error: { code, message, details? } }`:
  - `AppError` subclasses (`ValidationError`, `UnauthorizedError`, `ForbiddenError`, `TenantAccessDeniedError`, `NotFoundError`)
  - `ZodError` input validation (`400`)
  - Payload size limit (`413`) and multipart limits (`400`)
  - PostgreSQL constraint errors (`23505` unique conflict -> `409`, `23503` FK violation -> `409`, `22P02` / `23502` / `23514` / `P0001` trigger violation -> `400`, `53000` / `53300` quota or connection capacity -> `503`)
  - Catch-all JSON `404` for unknown `/api/*` routes
- **Logging & PII Redaction (`backend/src/config/logger.js`):** Pino redacts `password`, `passwordHash`, `uan`, `uanEncrypted`, `bankAccountNumber`, `bankAccountEncrypted`, `aadhaar`, `aadhaarEncrypted`, `pan`, `panEncrypted`, `accessToken`, `refreshToken`, and auth headers/cookies.
- **Graceful Shutdown (`backend/src/server.js`):** `SIGINT` / `SIGTERM` stop accepting new connections, close the PostgreSQL pool, and enforce a 10-second force-exit guard.

## 3. Scale & Performance Benchmark (12 Companies × 500 Employees)
Measured in [`backend/test/unit/performance12x500.test.js`](file:///Users/user/Desktop/payroll/backend/test/unit/performance12x500.test.js) using `decimal.js` end-to-end:
- **6,000 payroll calculations + verification rule evaluations** across 12 client companies (500 active employees each): **~191.0 ms**
- **500-employee full statutory report batch generation** (`PaysheetXlsxGenerator` 3-sheet workbook + `EcrTxtGenerator` `.txt` + `EsicContributionXlsGenerator` `.xls`): **~247.0 ms**
- **Database Pool & Query Hygiene:** `getPool()` caps connections at `max: 10` per worker over NeonDB pooled URL (`DATABASE_URL_POOLED`), while batch upserts (`saveCalculatedRun`, `replaceForRun`) run inside single transactions.
