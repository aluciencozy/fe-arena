#!/usr/bin/env bash
set -euo pipefail

# Only expose the built guest client. No dev server, auth or database credentials.
ip="${LAN_IP:-$(node -e '
  const addresses = Object.values(require("node:os").networkInterfaces()).flat();
  const lan = addresses.find(i => i.family === "IPv4" && !i.internal &&
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address));
  if (lan) process.stdout.write(lan.address);
')}"
if [[ -z "$ip" ]]; then
  echo 'No private IPv4 address found. Set LAN_IP to the address of your Wi-Fi interface.' >&2
  exit 1
fi
export VITE_SOCKET_URL="http://$ip:3002"
export FRONTEND_ORIGINS="http://$ip:4173"
export VITE_SUPABASE_URL="" VITE_SUPABASE_PUBLISHABLE_KEY=""
export SUPABASE_URL="" SUPABASE_PUBLISHABLE_KEY="" SUPABASE_SECRET_KEY=""
npm run build --prefix frontend
NODE_ENV=development PORT=3002 backend/node_modules/.bin/tsx backend/index.ts &
api=$!
trap 'kill "$api" 2>/dev/null || true' EXIT
curl --retry 6 --retry-connrefused --retry-delay 1 -fsS http://localhost:3002/readyz -o /dev/null
kill -0 "$api"
echo "Open $FRONTEND_ORIGINS on both devices on the same trusted network."
frontend/node_modules/.bin/vite preview frontend --host "$ip" --port 4173 --strictPort
