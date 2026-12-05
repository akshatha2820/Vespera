# Vespera Admin Panel — Phase 1

Pure JavaScript React + Vite + Tailwind CSS Admin Panel paired with a consolidated 30-section PostgreSQL/Supabase schema (`database/database_setup.sql`).

## Setup
1. Follow [docs/SUPABASE_MANUAL_SETUP.md](file:///c:/Vespera/docs/SUPABASE_MANUAL_SETUP.md) to execute [database/database_setup.sql](file:///c:/Vespera/database/database_setup.sql) in the Supabase SQL Editor and bootstrap your first Master Admin.
2. Install dependencies & configure `.env`:
   ```bash
   npm install
   cp .env.example .env
   ```
   Fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (public publishable/anon key only).
3. Start development server:
   ```bash
   npm run dev
   ```

## Verification Scripts
- `npm run lint` — ESLint check
- `npm test` — Vitest functional, SQL integrity, RBAC, validation & UI tests
- `npm run build` — Production Vite bundle
