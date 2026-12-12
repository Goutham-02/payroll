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
