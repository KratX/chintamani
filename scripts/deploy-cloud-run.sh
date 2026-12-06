#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# CHINTAMANI — One-Command Google Cloud Run + Cloud SQL Deployment Script
#
# Required environment variables:
#   GCP_PROJECT_ID                   Google Cloud Project ID
#   CLOUDSQL_INSTANCE_CONNECTION_NAME  PROJECT:REGION:INSTANCE (e.g. my-proj:asia-south1:chintamani-pg)
#   SQL_DB_NAME                      Cloud SQL PostgreSQL database name
#
# Optional overrides:
#   GCP_REGION                       Default: asia-south1 (Mumbai)
#   CLOUD_RUN_SERVICE                Default: chintamani-commerce
#   APP_ENV                          Default: production (set to development for sandbox preview)
#   PAYMENT_PROVIDER                 Default: razorpay (sandbox if APP_ENV=development)
#   SMS_PROVIDER                     Default: msg91 (mock if APP_ENV=development)
#   APP_URL                          Public custom domain (e.g. https://chintamani.in)
#
# Expected Secret Manager secrets (auto-mounted if present in your project):
#   SQL_USER, SQL_PASSWORD, BETTER_AUTH_SECRET, GEMINI_API_KEY,
#   PAYMENT_KEY_ID, PAYMENT_KEY_SECRET, PAYMENT_WEBHOOK_SECRET,
#   SMS_API_KEY, SMS_DLT_ENTITY_ID, SMS_SENDER_ID,
#   UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN,
#   IMAGEKIT_PUBLIC_KEY, IMAGEKIT_PRIVATE_KEY, IMAGEKIT_URL_ENDPOINT,
#   B2_S3_ENDPOINT, B2_S3_REGION, B2_BUCKET_NAME, B2_ACCESS_KEY_ID, B2_SECRET_ACCESS_KEY,
#   RESEND_API_KEY
# ==============================================================================

if ! command -v gcloud >/dev/null 2>&1; then
  echo "Error: gcloud CLI is not installed. Install from https://cloud.google.com/sdk/docs/install" >&2
  exit 1
fi

: "${GCP_PROJECT_ID:?Set GCP_PROJECT_ID (e.g. export GCP_PROJECT_ID=my-gcp-project)}"
: "${CLOUDSQL_INSTANCE_CONNECTION_NAME:?Set CLOUDSQL_INSTANCE_CONNECTION_NAME (e.g. project:asia-south1:instance)}"
: "${SQL_DB_NAME:?Set SQL_DB_NAME (e.g. chintamani)}"

GCP_REGION="${GCP_REGION:-asia-south1}"
CLOUD_RUN_SERVICE="${CLOUD_RUN_SERVICE:-chintamani-commerce}"
APP_ENV="${APP_ENV:-production}"
PAYMENT_PROVIDER="${PAYMENT_PROVIDER:-$( [[ "$APP_ENV" == "production" ]] && echo "razorpay" || echo "sandbox" )}"
SMS_PROVIDER="${SMS_PROVIDER:-$( [[ "$APP_ENV" == "production" ]] && echo "msg91" || echo "mock" )}"

echo "==> Targeting project=${GCP_PROJECT_ID} region=${GCP_REGION} service=${CLOUD_RUN_SERVICE} app_env=${APP_ENV}"

# Discover which expected Secret Manager secrets already exist in the project
CANDIDATE_SECRETS=(
  SQL_USER
  SQL_PASSWORD
  BETTER_AUTH_SECRET
  GEMINI_API_KEY
  PAYMENT_KEY_ID
  PAYMENT_KEY_SECRET
  PAYMENT_WEBHOOK_SECRET
  SMS_API_KEY
  SMS_DLT_ENTITY_ID
  SMS_SENDER_ID
  UPSTASH_REDIS_REST_URL
  UPSTASH_REDIS_REST_TOKEN
  IMAGEKIT_PUBLIC_KEY
  IMAGEKIT_PRIVATE_KEY
  IMAGEKIT_URL_ENDPOINT
  B2_S3_ENDPOINT
  B2_S3_REGION
  B2_BUCKET_NAME
  B2_ACCESS_KEY_ID
  B2_SECRET_ACCESS_KEY
  RESEND_API_KEY
)

SECRET_BINDINGS=()
for secret_name in "${CANDIDATE_SECRETS[@]}"; do
  if gcloud secrets describe "${secret_name}" --project="${GCP_PROJECT_ID}" >/dev/null 2>&1; then
    SECRET_BINDINGS+=("${secret_name}=${secret_name}:latest")
  fi
done

ENV_VARS="NODE_ENV=production,APP_ENV=${APP_ENV},STORE_NAME=CHINTAMANI,STORE_TIMEZONE=Asia/Kolkata,STORE_CURRENCY=INR,SQL_HOST=/cloudsql/${CLOUDSQL_INSTANCE_CONNECTION_NAME},SQL_DB_NAME=${SQL_DB_NAME},PAYMENT_PROVIDER=${PAYMENT_PROVIDER},SMS_PROVIDER=${SMS_PROVIDER}"
if [[ -n "${APP_URL:-}" ]]; then
  ENV_VARS="${ENV_VARS},APP_URL=${APP_URL}"
fi

DEPLOY_ARGS=(
  run deploy "${CLOUD_RUN_SERVICE}"
  --project "${GCP_PROJECT_ID}"
  --source .
  --region "${GCP_REGION}"
  --platform managed
  --allow-unauthenticated
  --port 3000
  --cpu 1
  --memory 1Gi
  --concurrency 80
  --min-instances 0
  --max-instances 10
  --add-cloudsql-instances "${CLOUDSQL_INSTANCE_CONNECTION_NAME}"
  --set-env-vars "${ENV_VARS}"
)

if [[ ${#SECRET_BINDINGS[@]} -gt 0 ]]; then
  JOINED_SECRETS=$(IFS=,; echo "${SECRET_BINDINGS[*]}")
  echo "==> Mounting ${#SECRET_BINDINGS[@]} Secret Manager secret(s)"
  DEPLOY_ARGS+=(--set-secrets "${JOINED_SECRETS}")
else
  echo "==> Notice: No matching Secret Manager secrets found. Configure secrets before switching APP_ENV=production."
fi

gcloud "${DEPLOY_ARGS[@]}"

SERVICE_URL=$(gcloud run services describe "${CLOUD_RUN_SERVICE}" \
  --project="${GCP_PROJECT_ID}" \
  --region="${GCP_REGION}" \
  --format='value(status.url)')

echo ""
echo "==> Deployed successfully: ${SERVICE_URL}"
echo "==> Checking live health endpoint..."
curl -fsS "${SERVICE_URL}/api/v1/health" && echo ""
