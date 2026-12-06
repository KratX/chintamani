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

## Database (Google Cloud SQL for PostgreSQL)

This app connects to Cloud SQL for PostgreSQL via the Cloud SQL Auth Proxy Unix socket using `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, and `SQL_PASSWORD` (and `SQL_ADMIN_USER` / `SQL_ADMIN_PASSWORD` for schema migrations):

```bash
pnpm run db:push
```

## Production Deployment (Google Cloud Run + Cloud SQL)

The repository is pre-configured with a multi-stage `Dockerfile`, `.gcloudignore`, `cloudbuild.yaml`, `scripts/deploy-cloud-run.sh`, and native Node 22 entrypoint (`npm start` -> `node server.ts`).

### Option A: Deploy directly from Google AI Studio
Click **Deploy** in AI Studio to deploy straight to Google Cloud Run with your connected Cloud SQL instance and Firebase Auth configuration.

### Option B: One-Command Deploy Script (Mumbai `asia-south1`)

```bash
chmod +x scripts/deploy-cloud-run.sh
GCP_PROJECT_ID=your-project-id \
CLOUDSQL_INSTANCE_CONNECTION_NAME=your-project-id:asia-south1:your-instance \
SQL_DB_NAME=chintamani \
./scripts/deploy-cloud-run.sh
```

The script automatically discovers and mounts existing Google Cloud Secret Manager secrets (`SQL_USER`, `SQL_PASSWORD`, `BETTER_AUTH_SECRET`, `GEMINI_API_KEY`, payment/SMS/Redis/ImageKit/B2 keys) and verifies `GET /api/v1/health` right after rollout.

### Option C: CI/CD with Google Cloud Build

```bash
gcloud builds submit --config cloudbuild.yaml \
  --substitutions=_REGION=asia-south1,_SERVICE=chintamani-commerce,_CLOUDSQL_INSTANCE=PROJECT_ID:asia-south1:INSTANCE_NAME,_SQL_DB_NAME=chintamani
```

Never bake `.env` into container images — store production credentials in Google Cloud Secret Manager and inspect `/admin/overview` for the live Launch Readiness Checklist.
