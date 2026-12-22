#!/usr/bin/env bash
# Run in an explicitly selected Firebase/GCP project with billing enabled.
set -euo pipefail

: "${PROJECT_ID:?Set PROJECT_ID to the dedicated EditEar project}"
: "${APP_ORIGIN:?Set APP_ORIGIN to the HTTPS App Hosting origin}"
: "${STT_PROVIDERS:?Set the verified OpenRouter STT provider allowlist}"
: "${STT_SECRET_VERSION:?Set the numeric Secret Manager version for OPENROUTER_API_KEY}"
APP_ORIGINS="${APP_ORIGINS:-$APP_ORIGIN}"
REGION="${REGION:-us-central1}"
BUCKET="${BUCKET:-${PROJECT_ID}-editear-media}"
STT_MODEL="${STT_MODEL:-openai/whisper-large-v3}"
ENVIRONMENT="${ENVIRONMENT:-production}"
[[ "$ENVIRONMENT" == production ]] || { echo "Cloud deployment is supported only for production" >&2; exit 1; }
BILLING_ENABLED="${BILLING_ENABLED:-1}"
BILLING_ENV="EDIT_EAR_BILLING_ENABLED=$BILLING_ENABLED"
if [[ "$BILLING_ENABLED" == 1 ]]; then
  : "${STRIPE_CREATOR_PRICE_ID:?Set the Stripe Creator price ID}"
  : "${STRIPE_STUDIO_PRICE_ID:?Set the Stripe Studio price ID}"
  : "${STRIPE_PORTAL_CONFIGURATION_ID:?Set the Stripe Portal configuration ID}"
  : "${STRIPE_API_SECRET_VERSION:?Set the pinned STRIPE_API_KEY version}"
  : "${STRIPE_WEBHOOK_SECRET_VERSION:?Set the pinned STRIPE_WEBHOOK_SECRET version}"
  [[ "$STRIPE_API_SECRET_VERSION" =~ ^[0-9]+$ && "$STRIPE_WEBHOOK_SECRET_VERSION" =~ ^[0-9]+$ ]] || {
    echo "Use pinned Stripe secret versions" >&2; exit 1;
  }
  BILLING_ENV="$BILLING_ENV|STRIPE_CREATOR_PRICE_ID=$STRIPE_CREATOR_PRICE_ID|STRIPE_STUDIO_PRICE_ID=$STRIPE_STUDIO_PRICE_ID|STRIPE_PORTAL_CONFIGURATION_ID=$STRIPE_PORTAL_CONFIGURATION_ID|EDIT_EAR_BILLING_ORIGIN=$APP_ORIGIN|EDIT_EAR_BILLING_EXPECT_LIVE=1|STRIPE_AUTOMATIC_TAX=${STRIPE_AUTOMATIC_TAX:-0}|STRIPE_REQUIRE_TERMS=${STRIPE_REQUIRE_TERMS:-0}"
fi
ACCOUNT_ENV="EDIT_EAR_REQUIRE_TERMS=${REQUIRE_TERMS:-1}|GA_MEASUREMENT_ID=${GA_MEASUREMENT_ID:-}"
if [[ -n "${GA_API_SECRET_VERSION:-}" ]]; then
  : "${GA_MEASUREMENT_ID:?Set the GA4 web stream measurement ID}"
  [[ "$GA_API_SECRET_VERSION" =~ ^[0-9]+$ ]] || { echo "Use a pinned GA secret version" >&2; exit 1; }
fi
SOURCE_REVISION="$(git rev-parse HEAD)"
if [[ -n "$(git status --porcelain)" ]]; then
  SOURCE_REVISION="$SOURCE_REVISION.dirty"
fi
PIPELINE_VERSION="$(sed -n 's/^CONFIG_VERSION = "\([^"]*\)"/\1/p' backend/editear/settings.py)"
if [[ "${ALLOW_UNVALIDATED_PRODUCTION:-0}" == 1 ]]; then
  echo "Production release explicitly approved without the completed evaluation gate: $SOURCE_REVISION" >&2
else
  : "${RELEASE_MANIFEST:?Provide the signed-off four-language evaluation manifest}"
  [[ "$SOURCE_REVISION" != *.dirty ]] || { echo "Production checkout must match a committed evaluation revision" >&2; exit 1; }
  python3 evaluation/gate.py "$RELEASE_MANIFEST" --expect-build "$SOURCE_REVISION" --expect-pipeline "$PIPELINE_VERSION" \
    --expect-model "$STT_MODEL" --expect-providers "$STT_PROVIDERS" \
    --alignment-config-key "${ALIGNMENT_CONFIG_KEY:-}" --alignment-config-sha "${ALIGNMENT_CONFIG_SHA256:-}"
fi
python3 - "$APP_ORIGIN" "$APP_ORIGINS" <<'PYVALID'
import sys
from urllib.parse import urlsplit
canonical, allowed = sys.argv[1], sys.argv[2].split(",")
if canonical not in allowed or any(
    not (parsed.scheme == "https" and parsed.netloc and not (parsed.path or parsed.query or parsed.fragment))
    for parsed in map(urlsplit, allowed)
):
    raise SystemExit("APP_ORIGINS must contain APP_ORIGIN and only HTTPS origins")
PYVALID
[[ "$STT_SECRET_VERSION" =~ ^[0-9]+$ ]] || { echo "Use a pinned secret version" >&2; exit 1; }

g() { gcloud --project "$PROJECT_ID" "$@"; }
g services enable run.googleapis.com cloudtasks.googleapis.com cloudscheduler.googleapis.com \
  firestore.googleapis.com storage.googleapis.com secretmanager.googleapis.com \
  artifactregistry.googleapis.com cloudbuild.googleapis.com iamcredentials.googleapis.com identitytoolkit.googleapis.com

g secrets versions describe "$STT_SECRET_VERSION" --secret OPENROUTER_API_KEY --format='value(state)' | grep -qx ENABLED
if [[ "$BILLING_ENABLED" == 1 ]]; then
  g secrets versions describe "$STRIPE_API_SECRET_VERSION" --secret STRIPE_API_KEY --format='value(state)' | grep -qx ENABLED
  g secrets versions describe "$STRIPE_WEBHOOK_SECRET_VERSION" --secret STRIPE_WEBHOOK_SECRET --format='value(state)' | grep -qx ENABLED
fi
if [[ -n "${GA_API_SECRET_VERSION:-}" ]]; then
  g secrets versions describe "$GA_API_SECRET_VERSION" --secret GA_API_SECRET --format='value(state)' | grep -qx ENABLED
fi
g firestore databases describe --database='(default)' >/dev/null 2>&1 ||
  g firestore databases create --database='(default)' --location="$REGION" --type=firestore-native
g artifacts repositories describe editear --location="$REGION" >/dev/null 2>&1 ||
  g artifacts repositories create editear --location="$REGION" --repository-format=docker
g storage buckets describe "gs://$BUCKET" >/dev/null 2>&1 ||
  g storage buckets create "gs://$BUCKET" --location="$REGION" --uniform-bucket-level-access --public-access-prevention
cors_file=$(mktemp)
trap 'rm -f "$cors_file"' EXIT
python3 - "$APP_ORIGINS" >"$cors_file" <<'PY'
import json, sys
print(json.dumps([{"origin":sys.argv[1].split(","),"method":["GET","HEAD","PUT","POST"],
                   "responseHeader":["Content-Type","Content-Range","Range","Location"],"maxAgeSeconds":3600}]))
PY
g storage buckets update "gs://$BUCKET" --cors-file="$cors_file" --soft-delete-duration=0
g storage buckets update "gs://$BUCKET" --lifecycle-file=deploy/lifecycle.json

for account in editear-api editear-worker editear-invoker; do
  g iam service-accounts describe "$account@$PROJECT_ID.iam.gserviceaccount.com" >/dev/null 2>&1 ||
    g iam service-accounts create "$account"
done
API="editear-api@$PROJECT_ID.iam.gserviceaccount.com"
WORKER="editear-worker@$PROJECT_ID.iam.gserviceaccount.com"
INVOKER="editear-invoker@$PROJECT_ID.iam.gserviceaccount.com"
invoker_sub="$(g iam service-accounts describe "$INVOKER" --format='value(uniqueId)')"
project_number="$(g projects describe "$PROJECT_ID" --format='value(projectNumber)')"
[[ "$invoker_sub" =~ ^[0-9]+$ && "$project_number" =~ ^[0-9]+$ ]] || {
  echo "Could not resolve the task identity or project number" >&2; exit 1;
}
api_url="https://editear-api-$project_number.$REGION.run.app"

for account in "$API" "$WORKER"; do
  g projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$account" --role=roles/datastore.user --condition=None >/dev/null
  g storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$account" --role=roles/storage.objectUser >/dev/null
done
g projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$API" --role=roles/firebaseauth.viewer --condition=None >/dev/null
g iam roles describe editearUserDeleter >/dev/null 2>&1 ||
  g iam roles create editearUserDeleter --title="EditEar user deletion" --permissions=firebaseauth.users.delete --stage=GA
g projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$API" --role="projects/$PROJECT_ID/roles/editearUserDeleter" --condition=None >/dev/null
g projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$API" --role=roles/cloudtasks.enqueuer --condition=None >/dev/null
g iam service-accounts add-iam-policy-binding "$API" --member="serviceAccount:$API" --role=roles/iam.serviceAccountTokenCreator >/dev/null
g iam service-accounts add-iam-policy-binding "$INVOKER" --member="serviceAccount:$API" --role=roles/iam.serviceAccountUser >/dev/null
g secrets add-iam-policy-binding OPENROUTER_API_KEY --member="serviceAccount:$WORKER" --role=roles/secretmanager.secretAccessor >/dev/null
if [[ "$BILLING_ENABLED" == 1 ]]; then
  for secret in STRIPE_API_KEY STRIPE_WEBHOOK_SECRET; do
    g secrets add-iam-policy-binding "$secret" --member="serviceAccount:$API" --role=roles/secretmanager.secretAccessor >/dev/null
  done
fi

g tasks queues describe editear --location="$REGION" >/dev/null 2>&1 ||
  g tasks queues create editear --location="$REGION" --max-dispatches-per-second=1 --max-concurrent-dispatches=4 --max-attempts=5

tag="$REGION-docker.pkg.dev/$PROJECT_ID/editear/backend:$(git rev-parse --short HEAD)-$(date +%s)"
g builds submit backend --tag "$tag"
digest="$(g artifacts docker images describe "$tag" --format='value(image_summary.digest)')"
[[ "$digest" == sha256:* ]] || { echo "Could not resolve image digest" >&2; exit 1; }
image="${tag%:*}@$digest"
common_env="GOOGLE_CLOUD_PROJECT=$PROJECT_ID|EDIT_EAR_MODE=cloud|EDIT_EAR_BUCKET=$BUCKET|OPENROUTER_STT_MODEL=$STT_MODEL|OPENROUTER_STT_PROVIDERS=$STT_PROVIDERS|EDIT_EAR_ALIGNMENT_CONFIG_KEY=${ALIGNMENT_CONFIG_KEY:-}|EDIT_EAR_ALIGNMENT_CONFIG_SHA256=${ALIGNMENT_CONFIG_SHA256:-}|EDIT_EAR_BUILD_REVISION=$SOURCE_REVISION"
job="projects/$PROJECT_ID/locations/$REGION/jobs/editear-worker"

g run jobs deploy editear-worker --region="$REGION" --service-account="$WORKER" \
  --tasks=1 --parallelism=1 --max-retries=0 --task-timeout=3600s \
  --container=worker --image="$image" --cpu=4 --memory=16Gi --command=python --args=-m,editear.worker --set-env-vars="^|^$common_env" \
  --set-secrets="OPENROUTER_API_KEY=OPENROUTER_API_KEY:$STT_SECRET_VERSION"
g run jobs add-iam-policy-binding editear-worker --region="$REGION" --member="serviceAccount:$API" \
  --role=roles/run.jobsExecutorWithOverrides >/dev/null

api_secret_args=()
api_secrets=()
if [[ "$BILLING_ENABLED" == 1 ]]; then
  api_secrets+=("STRIPE_API_KEY=STRIPE_API_KEY:$STRIPE_API_SECRET_VERSION" "STRIPE_WEBHOOK_SECRET=STRIPE_WEBHOOK_SECRET:$STRIPE_WEBHOOK_SECRET_VERSION")
fi
if [[ -n "${GA_API_SECRET_VERSION:-}" ]]; then
  g secrets add-iam-policy-binding GA_API_SECRET --member="serviceAccount:$API" --role=roles/secretmanager.secretAccessor >/dev/null
  api_secrets+=("GA_API_SECRET=GA_API_SECRET:$GA_API_SECRET_VERSION")
fi
if (( ${#api_secrets[@]} )); then
  api_secret_args+=(--update-secrets="$(IFS=,; echo "${api_secrets[*]}")")
fi
g run deploy editear-api --region="$REGION" --image="$image" --service-account="$API" --no-invoker-iam-check \
  --cpu=2 --memory=4Gi --concurrency=1 --max-instances=8 --timeout=300s \
  --set-env-vars="^|^$common_env|$BILLING_ENV|$ACCOUNT_ENV|EDIT_EAR_ORIGINS=$APP_ORIGINS|EDIT_EAR_SIGNER_EMAIL=$API|EDIT_EAR_REGION=$REGION|EDIT_EAR_QUEUE=editear|EDIT_EAR_TASKS_EMAIL=$INVOKER|EDIT_EAR_INVOKER_SUB=$invoker_sub|EDIT_EAR_API_URL=$api_url|EDIT_EAR_JOB=$job|EDIT_EAR_ALLOWED_UIDS=${ALLOWED_UIDS:-}|EDIT_EAR_ALLOWED_EMAILS=${ALLOWED_EMAILS:-}" ${api_secret_args[@]+"${api_secret_args[@]}"}

scheduler_args=(--location="$REGION" --schedule='*/5 * * * *' --uri="$api_url/internal/recover" \
  --http-method=POST --oidc-service-account-email="$INVOKER" --oidc-token-audience="$api_url" --time-zone=Etc/UTC)
if g scheduler jobs describe editear-recover --location="$REGION" >/dev/null 2>&1; then
  g scheduler jobs update http editear-recover "${scheduler_args[@]}"
else
  g scheduler jobs create http editear-recover "${scheduler_args[@]}"
fi
echo "NEXT_PUBLIC_API_BASE_URL=$api_url"
echo "Configure Firebase App Hosting with this URL and the project's Web SDK config."
