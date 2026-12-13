# Multi-Company Indian Payroll Management System

Production-quality multi-tenant payroll, statutory compliance (EPF/EPS/EDLI/ESI/PT), verification, and statutory report generation suite built for an Indian HR consultant managing multiple client firms.

## Architecture & Documentation

- [Architecture Overview](file:///Users/user/Desktop/payroll/docs/architecture.md)
- [Operations, Backups & 12×500 Benchmark](file:///Users/user/Desktop/payroll/docs/operations-and-backups.md)
- [VERIFY-WITH-SAMPLE Portal Format Registry](file:///Users/user/Desktop/payroll/docs/verify-with-sample.md)
- [Paysheet Workbook Format Notes](file:///Users/user/Desktop/payroll/docs/format-notes.md)

### Stack

- **`/frontend`**: React 18 + JavaScript (JSX) + Vite + Tailwind CSS (dark-mode-default Google Material Design 3 UI/UX), TanStack Query, TanStack Table, React Hook Form + Zod.
- **`/backend`**: Node.js (strict ESM `import`) + Express MVC (`controllers/`, `services/`, `repositories/`, `engine/`, `generators/`, `models/`, `db/schema/`), Drizzle ORM on NeonDB PostgreSQL, Pino logging, `bcrypt`, JWT (`JWT_SECRET`) in `httpOnly` cookies + refresh token rotation, AES-256-GCM encryption + HMAC-SHA256 blind indexes.
- **`/packages/shared`**: Shared Zod schemas, enums, error codes, and statutory constants.

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure separate environment files

Copy `.env.example` into `.env` in both `backend/` and `frontend/`:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Fill in `DATABASE_URL`, `DATABASE_URL_POOLED` (NeonDB), `JWT_SECRET`, `DATA_ENCRYPTION_KEY`, and `DATA_HASH_KEY` in `backend/.env`.

Generate 32-byte hex keys (`64` hex chars each) for `DATA_ENCRYPTION_KEY` and `DATA_HASH_KEY` with:

```bash
node -e "import('node:crypto').then(c => console.log(c.randomBytes(32).toString('hex')))"
```

### 3. Run database migrations & seed

```bash
npm run db:migrate
npm run db:seed
```

- Seeded single admin login: username `admin`, password `Qwerty@987` (with 2 demo companies × 25 employees each + baseline statutory config & Karnataka PT slabs).

### 4. Start development servers

```bash
npm run dev
```

- Backend API: `http://localhost:4000`
- Frontend Web: `http://localhost:5173`

## Useful Commands

- `npm run lint` — ESLint across all workspaces (enforces ESM `import`)
- `npm run build` — Build frontend Vite bundle
- `npm run test` — Run all Vitest unit, golden-file, generator, benchmark, and Supertest API tests

## Windows desktop app and updates

The Windows installer packages the React interface in Electron. It does **not** bundle the API or PostgreSQL: run the existing backend and database separately. For the default build, the API must be reachable at `http://localhost:4000/api/v1` on the Windows PC. Add `http://localhost:4179` to the backend's `CORS_ORIGINS` (including in existing `.env` files); port 4179 must be available on the PC.

To use a hosted API, set the GitHub repository Actions variable `VITE_API_BASE_URL` to its HTTPS API URL, including `/api/v1`, before creating a release. Add `http://localhost:4179` to that API's `CORS_ORIGINS`, and set `COOKIE_SAME_SITE=none` and `COOKIE_SECURE=true` for cross-site authentication. Apply and test the backend configuration before distributing the installer. These cookie settings allow cross-site requests, so restrict the API's allowed origins to trusted clients.

Build an unsigned x64 installer locally with `npm ci` and `npm run desktop:build`; output is written to `release/`. Windows may show a publisher warning for unsigned installers. A Windows runner is recommended for release builds.

To release, push a stable version tag greater than the installed version, for example `git tag v1.0.1` then `git push origin v1.0.1`. The Windows GitHub Actions workflow runs checks, builds the installer and publishes it along with update metadata to GitHub Releases. The updater is configured for public releases at `Goutham-02/payroll`; a private repository requires a different authenticated distribution setup. After installing, open Settings and select **Check for updates**. The app downloads a newer release and offers **Restart and install**. Save work before restarting. A release will not be available until the workflow has completed successfully.
