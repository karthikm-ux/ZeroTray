#!/usr/bin/env bash
set -euo pipefail

# STACK=zerotray-test ./infra/deploy.sh backend|web makes or updates a separate test copy: its own database, storage,
# logins and website, sharing nothing with the live service. Every resource name comes from the stack name.
STACK=${STACK:-zerotray}
LIVE_STACK=zerotray
[[ $STACK =~ ^[a-z][a-z0-9-]{2,30}$ ]] || { echo "STACK must be lowercase letters, numbers and dashes" >&2; exit 2; }
ROOT=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
export SAM_CLI_TELEMETRY=0
export AWS_REGION=ap-southeast-2 AWS_DEFAULT_REGION=ap-southeast-2

# On Windows the SAM CLI is sam.cmd, which Git Bash can't run by the bare name `sam`.
SAM_WINDOWS="/c/Program Files/Amazon/AWSSAMCLI/bin/sam.cmd"
if ! command -v sam > /dev/null && [[ -f $SAM_WINDOWS ]]; then
  sam() { "$SAM_WINDOWS" "$@"; }
fi

# aws --output text, minus the \r the Windows AWS CLI puts before each newline
awstext() {
  aws "$@" --output text | tr -d '\r'
}

output() {
  awstext cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue"
}

# Amplify occasionally fails a manual deployment it can't find the upload for (MissingBuildArtifacts), so try twice.
publish() {
  local attempt
  rm -f "$WORK/site.zip"
  if command -v zip > /dev/null; then
    (cd "$2" && zip -qr "$WORK/site.zip" .)
  else
    (cd "$2" && python -m zipfile -c "$WORK/site.zip" .)
  fi
  for attempt in 1 2; do
    deploy_zip "$1" && return 0
    echo "Amplify deployment to $1 failed (attempt $attempt of 2)." >&2
  done
  return 1
}

deploy_zip() {
  local app branch=$1 job url status
  app=$(output SiteId)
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

# RELEASES_CDN=on|off switches shop app hosting to S3 + CloudFront (needs the AWS account verified for CloudFront).
# Left unset, the stack keeps its current setting.
backend() {
  local cdn=${RELEASES_CDN:-$(awstext cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Parameters[?ParameterKey=='ReleasesCdn'].ParameterValue" 2> /dev/null)}
  [[ $cdn == on ]] || cdn=off
  sam deploy --template-file "$ROOT/infra/template.yaml" --stack-name "$STACK" --capabilities CAPABILITY_IAM --resolve-s3 --confirm-changeset \
    --parameter-overrides "ReleasesCdn=$cdn" ${ALERT_EMAIL:+"AlertEmail=$ALERT_EMAIL"}
}

# Where shop apps download installers and updates: CloudFront when it is on, otherwise the Amplify downloads branch.
releases_url() {
  local url
  url=$(output ReleasesUrl)
  [[ $url ]] || url=$(output DownloadsUrl)
  echo "$url"
}

web() {
  local api blobs url releases
  # The privacy policy and terms name who runs ZeroTray. Never publish them with the placeholders still in.
  if grep -q "'\[" "$ROOT/frontend/src/legal/operator.js"; then
    echo "Fill in the operator's name, privacy contact email and city in frontend/src/legal/operator.js first." >&2
    return 1
  fi
  api=$(output ApiUrl) blobs=$(output BlobOrigin) url=$(output WebUrl) releases=$(releases_url)
  # The landing page is then pre-rendered into index.html (scripts/prerender.mjs), with the same settings.
  (cd "$ROOT/frontend" && export VITE_API_BASE_URL=$api VITE_BLOB_ORIGIN=$blobs VITE_INSTALLER_URL=$releases/ZeroTray-Setup.exe VITE_SITE_URL=$url &&
    npx vite build --outDir "$WORK/web" && node scripts/prerender.mjs "$WORK/web")
  publish app "$WORK/web"
  echo "Web app: $url"
}

# Map files (.blockmap) of past releases. An installed app downloads only the changed parts of an update when
# the map file of its own version is on the download site, so each release republishes the last KEEP_MAPS of them.
KEEP_MAPS=10
# Installers kept in the bucket: the newest is all an update needs; one more is kept to roll back by hand.
KEEP_INSTALLERS=2
# Apps up to 0.2.8 check the old Amplify address for updates. Keep publishing there until they have all moved
# to the CloudFront address; then run with LEGACY_DOWNLOADS=0 (and later remove the Amplify downloads branch).
LEGACY_DOWNLOADS=${LEGACY_DOWNLOADS:-1}
IMMUTABLE='public, max-age=31536000, immutable'

feed_version() {
  curl --fail --silent "$1/latest.yml" | tr -d '\r' | sed -n 's/^version: //p'
}

shop() {
  if [[ $STACK != "$LIVE_STACK" ]]; then
    echo "Shop app releases are only for the live service: a test build would install over the real ZeroTray app." >&2
    echo "To try the app against $STACK, run it from source (cd desktop && npm start) and set its Connection to:" >&2
    echo "  Relay address:    $(output ApiUrl)" >&2
    echo "  Customer website: $(output WebUrl)" >&2
    return 1
  fi
  local api web downloads releases bucket cdn version installer name live history=$ROOT/desktop/release-history
  api=$(output ApiUrl) web=$(output WebUrl) downloads=$(output DownloadsUrl)
  releases=$(releases_url) bucket=$(output ReleasesBucket) cdn=$(output ReleasesDistributionId)
  version=$(cd "$ROOT/desktop" && node -p "require('./package.json').version")
  installer=ZeroTray-Setup-$version.exe
  live=$(feed_version "$releases" || true)
  [[ $live ]] || live=$(feed_version "$downloads" || true)
  if [[ $live == "$version" ]]; then
    echo "Version $version is already live: bump it with 'npm version <next> --no-git-tag-version' in desktop/." >&2
    return 1
  fi
  node "$ROOT/infra/builder-config.mjs" "$api" "$web" "$releases" > "$WORK/builder.json"
  # Old builds are already published and their map files are in release-history, so start from an empty folder
  # instead of keeping every installer (about 120 MB each, plus the unpacked app).
  rm -rf "$ROOT/desktop/release"
  (cd "$ROOT/desktop" && npm run dist:win -- --config "$WORK/builder.json")
  mkdir -p "$history" "$WORK/downloads"
  # Bring back map files published from another PC.
  for name in $( (curl --fail --silent "$releases/blockmaps.txt"; curl --fail --silent "$downloads/blockmaps.txt") | tr -d '\r' | sort -u); do
    if [[ $name =~ ^ZeroTray-Setup-[0-9.]+\.exe\.blockmap$ && ! -s $history/$name ]]; then
      curl --fail --silent --show-error -o "$history/$name" "$releases/$name" || curl --fail --silent --show-error -o "$history/$name" "$downloads/$name"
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
  printf '<!doctype html><meta http-equiv="refresh" content="0;url=%s"><a href="%s">ZeroTray</a>\n' "$web" "$web" > "$WORK/downloads/index.html"

  if [[ -z $bucket ]]; then
    # CloudFront is off: the Amplify downloads branch is the only host.
    cp "$WORK/downloads/$installer" "$WORK/downloads/ZeroTray-Setup.exe"
    publish downloads "$WORK/downloads"
    echo "Installer: $downloads/ZeroTray-Setup.exe"
    return
  fi

  # S3 + CloudFront. Installer and map files first, the update feed last, so no app sees a version before its files.
  aws s3 cp "$WORK/downloads/$installer" "s3://$bucket/$installer" --cache-control "$IMMUTABLE" --content-type application/octet-stream --only-show-errors
  while read -r name; do
    aws s3 cp "$WORK/downloads/$name" "s3://$bucket/$name" --cache-control "$IMMUTABLE" --content-type application/octet-stream --only-show-errors
  done < "$WORK/downloads/blockmaps.txt"
  # The website and the signup email link to this fixed name. A copy made inside S3, so nothing is uploaded twice.
  aws s3 cp "s3://$bucket/$installer" "s3://$bucket/ZeroTray-Setup.exe" --metadata-directive REPLACE --cache-control 'public, max-age=300' --content-type application/octet-stream --only-show-errors
  aws s3 cp "$WORK/downloads/index.html" "s3://$bucket/index.html" --cache-control no-cache --content-type text/html --only-show-errors
  aws s3 cp "$WORK/downloads/blockmaps.txt" "s3://$bucket/blockmaps.txt" --cache-control no-cache --content-type text/plain --only-show-errors
  aws s3 cp "$WORK/downloads/latest.yml" "s3://$bucket/latest.yml" --cache-control no-cache --content-type text/yaml --only-show-errors
  aws cloudfront create-invalidation --distribution-id "$cdn" --paths /ZeroTray-Setup.exe /latest.yml /blockmaps.txt /index.html > /dev/null
  for name in $(aws s3api list-objects-v2 --bucket "$bucket" --query "Contents[?starts_with(Key, 'ZeroTray-Setup-') && ends_with(Key, '.exe')].Key" --output text | tr -d '\r' | tr '\t' '\n' | grep -E '^ZeroTray-Setup-[0-9.]+\.exe$' | sort -V | head -n "-$KEEP_INSTALLERS"); do
    aws s3 rm "s3://$bucket/$name" --only-show-errors
  done
  echo "Installer: $releases/ZeroTray-Setup.exe"

  if [[ $LEGACY_DOWNLOADS == 1 ]]; then
    cp "$WORK/downloads/$installer" "$WORK/downloads/ZeroTray-Setup.exe"
    publish downloads "$WORK/downloads"
    echo "Also published for apps still on the old address: $downloads"
  fi
}

[[ $STACK == "$LIVE_STACK" ]] || echo "Using the test stack $STACK, not the live service." >&2
case ${1:-} in
  backend | web | shop) "$1" ;;
  *) echo "usage: $0 backend|web|shop" >&2; exit 2 ;;
esac
