#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

if [[ "${1:-}" == "--stop" || "${1:-}" == "-s" ]]; then
  echo "Stopping Public Tunnel (exam_mvp_tunnel)..."
  docker compose stop tunnel >/dev/null 2>&1 || true
  echo "Public sharing stopped. Local app remains available at http://localhost:5173"
  exit 0
fi

echo "1/2 Ensuring CUni Exam stack + Public Tunnel are running..."
docker compose up -d

echo "2/2 Waiting for public HTTPS URL & QR code..."
PUBLIC_URL=""
for _ in $(seq 1 30); do
  RAW="$(docker exec exam_mvp_tunnel cat /shared/public_url.txt 2>/dev/null || true)"
  if [[ "$RAW" =~ ^https://[a-z0-9-]+\.trycloudflare\.com$ ]]; then
    PUBLIC_URL="$RAW"
    break
  fi
  sleep 1
done

LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || ipconfig getifaddr en0 2>/dev/null || true)"

echo ""
echo "================================================================="
echo "  CUni Exam - SCAN QR CODE TO OPEN ON PHONE OR REMOTE PC!"
echo "================================================================="
if [[ -n "$PUBLIC_URL" ]]; then
  if command -v pbcopy >/dev/null 2>&1; then
    printf '%s' "$PUBLIC_URL" | pbcopy && COPIED=" (Copied to Clipboard!)"
  elif command -v xclip >/dev/null 2>&1; then
    printf '%s' "$PUBLIC_URL" | xclip -selection clipboard && COPIED=" (Copied to Clipboard!)"
  else
    COPIED=""
  fi
  echo "  Public HTTPS URL (4G/5G/WiFi): ${PUBLIC_URL}${COPIED}"
else
  echo "  URL not ready within 30s. Run: docker compose logs tunnel"
fi
if [[ -n "$LAN_IP" ]]; then
  echo "  Local WiFi (LAN) URL:          http://${LAN_IP}:5173"
fi
echo "  Localhost URL:                 http://localhost:5173"
echo "-----------------------------------------------------------------"
if [[ -n "$PUBLIC_URL" ]]; then
  docker exec exam_mvp_tunnel cat /shared/qr_ansi.txt 2>/dev/null || true
  echo "-----------------------------------------------------------------"
fi
echo "  Demo accounts: teacher@test.com / student@test.com (Pass: 123456)"
echo "  To stop public sharing: ./scripts/share-online.sh --stop"
echo "================================================================="
echo ""
