#!/usr/bin/env bash
set -euo pipefail

STACK=zerotray
ROOT=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
export SAM_CLI_TELEMETRY=0
export AWS_REGION=ap-southeast-2 AWS_DEFAULT_REGION=ap-southeast-2

# aws --output text, minus the \r the Windows AWS CLI puts before each newline
awstext() {
  aws "$@" --output text | tr -d '\r'
}

output() {
  awstext cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue"
}

publish() {
  local app branch=$1 dir=$2 job url status
  app=$(output SiteId)
  if command -v zip > /dev/null; then
    (cd "$dir" && zip -qr "$WORK/site.zip" .)
  else
    (cd "$dir" && python -m zipfile -c "$WORK/site.zip" .)
  fi
  read -r job url < <(awstext amplify create-deployment --app-id "$app" --branch-name "$branch" --query '[jobId,zipUploadUrl]')
  curl --fail --silent --show-error -H 'Content-Type: application/zip' -T "$WORK/site.zip" "$url"
  aws amplify start-deployment --app-id "$app" --branch-name "$branch" --job-id "$job" > /dev/null
  while status=$(awstext amplify get-job --app-id "$app" --branch-name "$branch" --job-id "$job" --query job.summary.status); do
    case $status in
      SUCCEED) return 0 ;;
      FAILED | CANCELLED) echo "Amplify deployment $job: $status" >&2; return 1 ;;
    esac
    sleep 3
  done
  return 1
}

backend() {
  sam deploy --template-file "$ROOT/infra/template.yaml" --stack-name "$STACK" --capabilities CAPABILITY_IAM --resolve-s3 --confirm-changeset \
    ${ALERT_EMAIL:+--parameter-overrides "AlertEmail=$ALERT_EMAIL"}
}

web() {
  local api blobs url downloads
  api=$(output ApiUrl) blobs=$(output BlobOrigin) url=$(output WebUrl) downloads=$(output DownloadsUrl)
  (cd "$ROOT/frontend" && VITE_API_BASE_URL=$api VITE_BLOB_ORIGIN=$blobs VITE_INSTALLER_URL=$downloads/ZeroTray-Setup.exe npx vite build --outDir "$WORK/web")
  publish app "$WORK/web"
  echo "Web app: $url"
}

shop() {
  local api web downloads
  api=$(output ApiUrl) web=$(output WebUrl) downloads=$(output DownloadsUrl)
  node "$ROOT/infra/builder-config.mjs" "$api" "$web" "$downloads" > "$WORK/builder.json"
  (cd "$ROOT/desktop" && npm run dist:win -- --config "$WORK/builder.json")
  mkdir "$WORK/downloads"
  cp "$ROOT"/desktop/release/{ZeroTray-Setup.exe,latest.yml} "$WORK/downloads/"
  printf '<!doctype html><meta http-equiv="refresh" content="0;url=%s"><a href="%s">ZeroTray</a>\n' "$web" "$web" > "$WORK/downloads/index.html"
  publish downloads "$WORK/downloads"
  echo "Installer: $downloads/ZeroTray-Setup.exe"
}

case ${1:-} in
  backend | web | shop) "$1" ;;
  *) echo "usage: $0 backend|web|shop" >&2; exit 2 ;;
esac
