# DEPLOYMENT.md

## 1. Environment Variables (Names Only — Never Commit Values)
Frontend `.env` / `.env.local`:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY` (or legacy `VITE_SUPABASE_ANON_KEY`)
- `VITE_APP_ENV` (`development` | `staging` | `production`)

## 2. Manual Database Execution
- Follow [SUPABASE_MANUAL_SETUP.md](file:///c:/Vespera/docs/SUPABASE_MANUAL_SETUP.md) and [STAFF_CREATION_SETUP_GUIDE.md](file:///c:/Vespera/docs/STAFF_CREATION_SETUP_GUIDE.md) to execute [database_setup.sql](file:///c:/Vespera/database/database_setup.sql) (`Sections 1–52`) in the Supabase SQL Editor.

## 3. Supabase Edge Functions (`manage-staff`)
- Source: `supabase/functions/manage-staff/index.ts` (deployed manually via `npx supabase functions deploy manage-staff` with JWT verification enabled).
- Runtime env vars provided automatically by Supabase (never stored in repository): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- Optional secret: `ALLOWED_ORIGINS` (comma-separated production origins for CORS).

## 4. Build, CI & Vercel Hosting
- `npm run lint` · `npm test` · `npm run build` (outputs static Vite bundle to `dist/`).
- [vercel.json](file:///c:/Vespera/vercel.json) pins `framework: "vite"`, `outputDirectory: "dist"`, and SPA fallback rewrites to `/index.html` so direct navigation/refresh on `/admin/*`, `/staff/*`, and storefront routes never triggers Vercel `404 NOT_FOUND`.
- Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel Project Settings -> Environment Variables before expecting live data on Vercel.
