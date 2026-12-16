#!/bin/sh
set -eu

SHARE_DIR="${SHARE_DIR:-/shared}"
TARGET_URL="${TUNNEL_TARGET_URL:-http://frontend:80}"
URL_FILE="${SHARE_DIR}/public_url.txt"
QR_FILE="${SHARE_DIR}/qr_ansi.txt"
FIFO="/tmp/cloudflared.fifo"

mkdir -p "${SHARE_DIR}"
rm -f "${URL_FILE}" "${QR_FILE}" "${FIFO}"
mkfifo "${FIFO}"

CF_PID=""
cleanup() {
  rm -f "${URL_FILE}" "${QR_FILE}" "${FIFO}"
  if [ -n "${CF_PID}" ]; then
    kill "${CF_PID}" 2>/dev/null || true
    wait "${CF_PID}" 2>/dev/null || true
  fi
  exit 0
}
trap cleanup TERM INT EXIT

echo "Starting Cloudflare Quick Tunnel -> ${TARGET_URL} ..."
cloudflared tunnel --no-autoupdate --url "${TARGET_URL}" >"${FIFO}" 2>&1 &
CF_PID=$!

PRINTED=0
while IFS= read -r line; do
  if [ "${PRINTED}" -eq 0 ]; then
    PUBLIC_URL="$(printf '%s\n' "${line}" | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | head -n 1 || true)"
    if [ -n "${PUBLIC_URL}" ]; then
      PRINTED=1
      printf '%s\n' "${PUBLIC_URL}" > "${URL_FILE}.tmp"
      mv "${URL_FILE}.tmp" "${URL_FILE}"

      qrencode -t UTF8 -m 1 "${PUBLIC_URL}" > "${QR_FILE}.tmp" 2>/dev/null || true
      mv "${QR_FILE}.tmp" "${QR_FILE}" 2>/dev/null || true

      echo ""
      echo "=================================================================="
      echo "  CUni Exam - PUBLIC HTTPS URL & QR CODE READY!"
      echo "=================================================================="
      echo "  Public URL: ${PUBLIC_URL}"
      echo "  Local URL : http://localhost:5173"
      echo "  Demo Login: teacher@test.com / student@test.com (Pass: 123456)"
      echo "------------------------------------------------------------------"
      if [ -f "${QR_FILE}" ]; then
        cat "${QR_FILE}"
      fi
      echo "=================================================================="
      echo ""
    fi
  fi
done < "${FIFO}"

wait "${CF_PID}" || true
