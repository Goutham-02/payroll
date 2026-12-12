# Multi-Company Indian Payroll Management System

Production-grade multi-tenant payroll, statutory compliance (EPF/EPS/EDLI/ESI/PT), and statutory report generation system built for Indian HR consultants managing multiple client firms.

## Architecture

- **`/frontend`**: React 18 + JavaScript (JSX) + Vite + Tailwind CSS (Google Material Design 3 UI/UX), TanStack Query, TanStack Table, React Hook Form + Zod.
- **`/backend`**: Node.js (ESM `import` everywhere) + Express + JavaScript in MVC architecture (`controllers/`, `services/`, `repositories/`, `models/`, `db/schema/`), Drizzle ORM on NeonDB PostgreSQL, Pino logging, Argon2, JWT in `httpOnly` cookies + refresh token rotation, AES-256-GCM field encryption.
- **`/packages/shared`**: Shared Zod schemas and constants.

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

### 3. Run database migrations & seed
```bash
npm run db:migrate
npm run db:seed
```

### 4. Start development servers
```bash
npm run dev
```
- Backend API: `http://localhost:4000`
- Frontend Web: `http://localhost:5173`

## Useful Commands
- `npm run lint` — ESLint across all workspaces (enforces ESM `import`)
- `npm run build` — Build frontend bundle
- `npm run test` — Run Vitest unit & Supertest API tests
