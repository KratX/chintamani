# CHINTAMANI — Indian Sacred Craft & Devotional Essentials Platform

Full-stack TypeScript D2C e-commerce platform (React + Vite + Express + Drizzle ORM + PostgreSQL) built across all 12 stages of Master Blueprint v3.3 with 20 live Owner Admin Console modules, integer INR paise accounting, Asia/Kolkata IST dispatch calendars, zero-PII Kafka eventing, grounded Gemini AI Shopping Guide, and OWASP-hardened security controls.

## Quick Start (Local Development)

```bash
pnpm install
cp .env.example .env
# Fill in any optional cloud credentials in .env (runs cleanly in local sandbox mode out of the box)
pnpm run dev
```

Open `http://localhost:3000` for the storefront, `/admin` for the Owner Admin Console, and `/downloads` for patch and full-project ZIP exports.

### First-Run Owner Admin Setup
1. Navigate to `/admin` and claim the single Owner Admin account with a strong password (12+ characters).
2. Scan or enter the generated Base32 TOTP secret in your authenticator app and verify the 6-digit code.
3. Once claimed, first-run bootstrap permanently locks and all admin actions require TOTP MFA + write immutable `audit_events`.

## Verification Commands

```bash
pnpm run lint       # TypeScript strict typecheck (tsc --noEmit)
pnpm run test:unit  # Run all 70 Stage 1-12 unit & HTTP integration tests
pnpm run build      # Production Vite client bundle
```

## Database Migrations (Neon PostgreSQL)

Set `DATABASE_URL` (pooled runtime URL) and `MIGRATION_DATABASE_URL` (direct URL) in `.env`, then push the Drizzle schema (`src/db/schema.ts`):

```bash
pnpm run db:push
```

## Production Deployment (Google Cloud Run / Docker)

```bash
docker build -t chintamani-commerce .
docker run -p 3000:3000 --env-file .env chintamani-commerce
```

Configure production secrets via your cloud Secret Manager (never bake `.env` into Docker images). Verify deployment readiness at `GET /api/v1/health` and inspect `/admin/overview` for the live Launch Readiness Checklist.
