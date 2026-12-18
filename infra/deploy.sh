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

# Map files (.blockmap) of past releases. An installed app downloads only the changed parts of an update when
# the map file of its own version is on the downloads site, so each release republishes the last KEEP_MAPS of them.
KEEP_MAPS=10

shop() {
  local api web downloads version installer name history=$ROOT/desktop/release-history
  api=$(output ApiUrl) web=$(output WebUrl) downloads=$(output DownloadsUrl)
  version=$(cd "$ROOT/desktop" && node -p "require('./package.json').version")
  installer=ZeroTray-Setup-$version.exe
  live=$(curl --fail --silent "$downloads/latest.yml" | tr -d '\r' | sed -n 's/^version: //p')
  if [[ $live == "$version" ]]; then
    echo "Version $version is already live: bump it with 'npm version <next> --no-git-tag-version' in desktop/." >&2
    return 1
  fi
  node "$ROOT/infra/builder-config.mjs" "$api" "$web" "$downloads" > "$WORK/builder.json"
  (cd "$ROOT/desktop" && npm run dist:win -- --config "$WORK/builder.json")
  mkdir -p "$history" "$WORK/downloads"
  # Bring back map files published from another PC.
  for name in $(curl --fail --silent "$downloads/blockmaps.txt" | tr -d '\r'); do
    if [[ $name =~ ^ZeroTray-Setup-[0-9.]+\.exe\.blockmap$ && ! -s $history/$name ]]; then
      curl --fail --silent --show-error -o "$history/$name" "$downloads/$name"
    fi
  done
  cp "$ROOT/desktop/release/$installer.blockmap" "$history/"
  ls "$history" | grep -E '^ZeroTray-Setup-[0-9.]+\.exe\.blockmap$' | sort -V | tail -n "$KEEP_MAPS" > "$WORK/downloads/blockmaps.txt"
  while read -r name; do cp "$history/$name" "$WORK/downloads/"; done < "$WORK/downloads/blockmaps.txt"
  # Without the live version's map file every installed app would download the whole installer again.
  if [[ $live && ! -s $WORK/downloads/ZeroTray-Setup-$live.exe.blockmap ]]; then
    echo "Missing ZeroTray-Setup-$live.exe.blockmap (the live version's map file); not publishing." >&2
    return 1
  fi
  cp "$ROOT"/desktop/release/{"$installer",latest.yml} "$WORK/downloads/"
  # The website and the signup email link to this fixed name.
  cp "$ROOT/desktop/release/$installer" "$WORK/downloads/ZeroTray-Setup.exe"
  printf '<!doctype html><meta http-equiv="refresh" content="0;url=%s"><a href="%s">ZeroTray</a>\n' "$web" "$web" > "$WORK/downloads/index.html"
  publish downloads "$WORK/downloads"
  echo "Installer: $downloads/ZeroTray-Setup.exe"
}

case ${1:-} in
  backend | web | shop) "$1" ;;
  *) echo "usage: $0 backend|web|shop" >&2; exit 2 ;;
esac
