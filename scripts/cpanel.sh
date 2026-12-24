#!/usr/bin/env bash
# Builds the website and pushes the result to the `cpanel` branch, which cPanel's
# Setup Node.js App runs straight from its Git repository:
#   NEXT_PUBLIC_CONVEX_URL=... NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=... npm run deploy:cpanel
# Only these two public values go in the build. No secret key is needed.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${NEXT_PUBLIC_CONVEX_URL:?is missing}" "${NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:?is missing}"
env -u CLERK_SECRET_KEY STANDALONE=1 npm run build:web
source=$(git rev-parse --short HEAD)
app=$(mktemp -d)
trap 'git worktree remove --force "$app"' EXIT
if git fetch -q origin cpanel; then git worktree add -q --detach "$app" FETCH_HEAD
else git worktree add -q --detach "$app" && git -C "$app" checkout -q --orphan cpanel-first; fi
git -C "$app" rm -rfq .
# In a subfolder, because cPanel wants node_modules in the application root for itself.
mkdir "$app/site"
cp -rL apps/web/.next/standalone/. "$app/site"
cp -r apps/web/.next/static "$app/site/apps/web/.next/static"
# Next.js copies local .env files into the build. They may hold secrets, and aren't needed.
find "$app/site" -name '.env*' -not -path '*/node_modules/*' -delete
# Next.js also writes this computer's folder path into two files. The repo is public, so blank it.
node -e '
const fs = require("fs"), here = JSON.stringify(process.cwd()).slice(1, -1);
for (const f of process.argv.slice(1)) fs.writeFileSync(f, fs.readFileSync(f, "utf8").split(here).join("."));
' "$app/site/apps/web/server.js" "$app/site/apps/web/.next/required-server-files.json"
# HOSTNAME=127.0.0.1 makes Next.js send requests round in a loop, so use its default.
echo 'delete process.env.HOSTNAME; require("./site/apps/web/server.js");' > "$app/server.js"
# cPanel's Restart and Stop buttons leave the old process serving old pages, so its
# "Deploy HEAD Commit" button runs this instead. Only processes running from this site's
# folder are stopped; the next visit starts the new build.
cat > "$app/restart.sh" <<'EOF'
here=$(cd "$(dirname "$0")" && pwd -P)
for p in /proc/[0-9]*; do
  case "$(readlink "$p/cwd" 2>/dev/null)" in
    "$here"/site/*) kill "${p#/proc/}" && echo "Stopped ${p#/proc/}" ;;
  esac
done
exit 0
EOF
printf '%s\n' '---' 'deployment:' '  tasks:' '    - /bin/bash restart.sh' > "$app/.cpanel.yml"
# Files cPanel makes in the application root.
printf '%s\n' /node_modules /tmp /public /.htaccess /stderr.log > "$app/.gitignore"
git -C "$app" add .gitignore .cpanel.yml restart.sh server.js
git -C "$app" -c core.autocrlf=false -c core.longpaths=true add -f site
git -C "$app" commit -qm "Website built from $source"
git -C "$app" push -q origin HEAD:refs/heads/cpanel
echo "Pushed. In cPanel: Git Version Control > chatduka > Pull or Deploy > Update from Remote, then Deploy HEAD Commit."
