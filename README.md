# Chintamani

**Editorial D2C e-commerce platform and operations suite for Indian sacred craft and devotional essentials.**

[Live Storefront](https://chintamani.ai.studio)

Chintamani showcases **64 active works** across sand-cast Moradabad brass oil lamps (led by the signature **Royal Brass Elephant Diya**), hand-knotted 108-bead Rudraksha malas, hammered puja thalis, and engraved copper pendants. Built around transparent craftsmanship—every object lists exact gram weights, material disclosures, and tax-inclusive INR pricing—it pairs a newly redesigned editorial storefront with a grounded **Ask Chintamani** AI craft concierge, a full-stack Indian commerce backend, and a redesigned Owner Admin Console with read-only showcase preview mode.

---

## Highlights

### Editorial Storefront
- **Redesigned Landing Page & Foundry Lookbook (`/`, `/shop`)**: Warm parchment & espresso design system (**Playfair Display** + **Outfit** + tabular **IBM Plex Mono**) featuring the hero **Royal Brass Elephant Diya** spotlight with live variant gram-weight switching, four-workshop stacked crossfade tabs, interactive 6-collection hairline ledger, custom accessible sort listbox, `Editorial` / `Compact` view toggle, and `⌘K` offline command search across all products, collections, and journal essays.
- **64-Item Curated Catalogue**: 4 active craft families (*Brass Diya*, *Rudraksha Mala*, *Puja Thali Set*, *Hindu Amulet* — 16 pieces each), **6 curated collections**, **3 paired ritual bundles**, variant weight/size selectors, quick-view modal, and dedicated product detail pages.
- **Ask Chintamani — Grounded AI Craft Concierge**: Floating bottom-right chat pill (and inline **Ask craft guide** trigger on product pages) opening a multi-turn slide-over concierge powered by **`gemini-3.5-flash-lite`** (`@google/genai`) with:
  - True multi-turn conversation memory (last 6 PII-redacted turns, including shown items for accurate follow-ups)
  - Ambient page awareness (`Viewing: <product or collection>` pill and collection-scoped grounding)
  - Contextual product cards (`0` cards for greetings/dispatch/policy/same-page lookups, `1` card for a specific other product, `1–3` cards only for browsing/gifting recommendations)
  - Progressive typewriter reveal, **Stop / Retry** (`AbortController`), Copy & Helpful/Not helpful actions, auto-growing pill composer (`Enter` to send, `Shift+Enter` for newline), scroll-locked drawer, and `sessionStorage` tab persistence
  - Automatic catalogue-search fallback when `GEMINI_API_KEY` or `AI_ENABLED` is paused/capped, plus prompt-injection guards, strict active-catalogue ID grounding, and zero medical/superstition claims
- **Editorial Journal & Policies**: **6 published journal notes** (plus legal metrology disclosures, shipping policies, and dynamic XML sitemap + `robots.txt`).

### Indian D2C Commerce Engine
- **Exact Integer-Paise INR Accounting**: All prices, discounts, shipping fees, COD fees, and GST breakdowns are computed in integer paise to prevent floating-point rounding drift.
- **India Post PIN Serviceability & IST Dispatch**: PIN-code lookup, shipping zone rules, post-discount free-shipping thresholds, and a Mon–Sat `Asia/Kolkata` (IST) holiday-aware dispatch calendar.
- **Checkout, Gift Orders & COD Controls**: Signed checkout quotes, idempotent order placement, gift checkout with printable gift slips, per-order COD OTP confirmation, repeat-RTO suppression, and HMAC-verified payment webhooks.
- **Inventory & Reconciliation**: Double-entry inventory ledger, cart reservations, FIFO backorder queues, and late-capture UPI reconciliation.

### Owner Admin Console (`/admin`)
- **Single-Owner RBAC + TOTP MFA + Read-Only Demo Preview**: One-time first-run owner claim protected by authenticator app TOTP + recovery codes and immutable audit logs, plus a one-click **Open read-only preview** seeded in development with live showcase orders, promotions, support tickets, and verified reviews tied to the real 64-item catalogue.
- **20 Plain-English Operations Modules**: Manage catalogue, bundles, collections, inventory, promotions, PIN shipping zones, holiday calendars, orders, COD/RTO QC, payments reconciliation, gated GST invoicing, support tickets with private evidence uploads, verified-purchase review moderation, CMS/SEO redirects, AI governance & kill-switch (`/admin/ai-console`), and formula-safe CSV accounting exports.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Playfair Display, Outfit, IBM Plex Mono |
| **Motion** | GSAP (`ScrollTrigger`, `Flip`), Motion |
| **Backend** | Node.js 22 (native TypeScript), Express, Zod, Helmet, Pino |
| **Database & ORM** | PostgreSQL (Google Cloud SQL), Drizzle ORM, `pg` connection pooling |
| **Auth & Security** | Firebase Authentication (Google Sign-In), TOTP MFA, ownership-scoped DAL |
| **Cloud & Integrations** | Google Cloud Run, Cloud Build, Secret Manager, Upstash Redis & QStash, ImageKit, Backblaze B2, Gemini API (`gemini-3.5-flash-lite`) |

---

## Project Structure

```text
.
├── server.ts                   # Express server, API mounting, security headers & SPA serving
├── src/
│   ├── adapters/               # Payment gateway, SMS, rate limiter, Kafka/QStash, media & AI adapters
│   ├── assets/images/          # 59 studio product & editorial photographs
│   ├── components/
│   │   ├── storefront/         # Landing page, Foundry Lookbook (/shop), PDP, AI concierge drawer & checkout
│   │   └── admin/              # MFA-gated Owner Admin Console workspaces (20 modules)
│   ├── dal/                    # Ownership-scoped Data Access Layer (IDOR protection)
│   ├── data/                   # 64-item catalogue, 6 collections, 6 journal notes, showcase seed & PIN directory
│   ├── db/                     # Drizzle PostgreSQL schema (58 tables), pool & drizzle.config.ts
│   ├── domain/                 # Pure domain logic (INR pricing, IST calendar, GST, CSV sanitization)
│   ├── lib/                    # Environment validation, Firebase client/admin, crypto & logging
│   ├── routes/                 # Versioned /api/v1/* Express routers
│   └── services/               # Storefront & operations business services
├── tests/unit/                 # Unit and HTTP integration test suite (node:test)
├── scripts/
│   └── deploy-cloud-run.sh     # One-command Google Cloud Run + Cloud SQL deployment script
├── Dockerfile                  # Multi-stage production container (Node 22 Alpine, non-root)
├── cloudbuild.yaml             # Google Cloud Build CI/CD pipeline
└── .env.example                # Environment variable contract
```

---

## Local Development

### Prerequisites
- **Node.js** `>= 20.0.0` (Node 22 recommended)
- **pnpm** `>= 10.0.0`

### Setup & Run

```bash
pnpm install
cp .env.example .env
pnpm run dev
```

The app starts on `http://localhost:3000`:
- `/` — Editorial storefront (new landing page featuring the **Royal Brass Elephant Diya**)
- `/shop` — Foundry Lookbook (64 weighed pieces)
- `/collections/:slug` — 6 curated collections (e.g., *Deepawali & Evening Light*, *Temple Fauna & Heritage Motifs*)
- `/journal` — 6 published craft essays
- `/admin` — Owner Admin Console (first visit claims the single owner account with TOTP MFA, or click **Open read-only preview** in development)

To activate live **Ask Chintamani** Gemini replies locally (instead of the automatic catalogue-search fallback), set these in your local `.env` (never commit `.env`):

```env
GEMINI_API_KEY=your-gemini-api-key
AI_ENABLED=true
AI_DAILY_BUDGET_MINOR=10000
```

### Verification Scripts

```bash
pnpm run lint        # TypeScript strict typecheck (tsc --noEmit)
pnpm run test:unit   # Run all 92 unit & HTTP integration tests
pnpm run build       # Build production Vite bundle into dist/
```

---

## Database Setup (PostgreSQL + Drizzle)

Chintamani uses Drizzle ORM with PostgreSQL via the `pg` connection pool (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, and admin credentials `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` for schema pushes):

```bash
pnpm run db:push
```

---

## Deployment (Google Cloud Run + Cloud SQL)

The repository includes a multi-stage `Dockerfile`, `.gcloudignore`, `cloudbuild.yaml`, and deployment script configured for Mumbai (`asia-south1`).

### 1. Deploy via Script (macOS / Linux / Git Bash)

```bash
chmod +x scripts/deploy-cloud-run.sh
GCP_PROJECT_ID=your-project-id \
CLOUDSQL_INSTANCE_CONNECTION_NAME=your-project-id:asia-south1:your-instance \
SQL_DB_NAME=your-db-name \
./scripts/deploy-cloud-run.sh
```

The script automatically discovers and attaches matching Google Cloud Secret Manager secrets (`SQL_USER`, `SQL_PASSWORD`, `BETTER_AUTH_SECRET`, `GEMINI_API_KEY`, payment/SMS/Redis/ImageKit/B2 keys) and verifies `GET /api/v1/health` after rollout.

### 2. Deploy via Google Cloud Build

```bash
gcloud builds submit --config cloudbuild.yaml \
  --substitutions=_REGION=asia-south1,_SERVICE=chintamani-commerce,_CLOUDSQL_INSTANCE=PROJECT_ID:asia-south1:INSTANCE_NAME,_SQL_DB_NAME=YOUR_DB
```

### Production Cutover Checklist
- Add your Cloud Run domain to **Firebase Console → Authentication → Settings → Authorized domains** for Google Sign-In.
- Store production credentials in **Google Cloud Secret Manager** (never commit `.env` or bake secrets into images): `SQL_USER`, `SQL_PASSWORD`, `BETTER_AUTH_SECRET` (32+ chars), and your live payment (`razorpay` / `cashfree`) and SMS (`msg91` / `fast2sms`) credentials.
- Set `APP_ENV=production`, verify `GET /api/v1/health`, and review `/admin/overview` for the live Launch Readiness Checklist.
