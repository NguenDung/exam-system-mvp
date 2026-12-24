#!/bin/sh
set -eu

SHARE_DIR="${SHARE_DIR:-/shared}"
TARGET_URL="${TUNNEL_TARGET_URL:-http://frontend:80}"
TUNNEL_PROTOCOL="${TUNNEL_PROTOCOL:-http2}"
EDGE_IP_VERSION="${TUNNEL_EDGE_IP_VERSION:-4}"
URL_FILE="${SHARE_DIR}/public_url.txt"
QR_FILE="${SHARE_DIR}/qr_ansi.txt"
LOG_FILE="/tmp/cloudflared.log"
PID_FILE="/tmp/cloudflared.pid"

mkdir -p "${SHARE_DIR}"
rm -f "${URL_FILE}" "${QR_FILE}" "${LOG_FILE}" "${PID_FILE}"

CF_PID=""
cleanup() {
  rm -f "${URL_FILE}" "${QR_FILE}" "${PID_FILE}"
  if [ -n "${CF_PID}" ] && kill -0 "${CF_PID}" 2>/dev/null; then
    kill "${CF_PID}" 2>/dev/null || true
    wait "${CF_PID}" 2>/dev/null || true
  fi
}
trap cleanup TERM INT EXIT

echo "[tunnel] Starting Cloudflare Quick Tunnel (${TUNNEL_PROTOCOL}/IPv${EDGE_IP_VERSION}) -> ${TARGET_URL} ..."
cloudflared tunnel \
  --no-autoupdate \
  --protocol "${TUNNEL_PROTOCOL}" \
  --edge-ip-version "${EDGE_IP_VERSION}" \
  --url "${TARGET_URL}" \
  --logfile "${LOG_FILE}" \
  --loglevel info &
CF_PID=$!
printf '%s\n' "${CF_PID}" > "${PID_FILE}"

PUBLIC_URL=""
REGISTERED=0
WAIT_SEC=0
MAX_WAIT_SEC=45

while [ "${WAIT_SEC}" -lt "${MAX_WAIT_SEC}" ]; do
  if ! kill -0 "${CF_PID}" 2>/dev/null; then
    echo "[tunnel] ERROR: cloudflared exited prematurely. Recent log:" >&2
    tail -n 40 "${LOG_FILE}" 2>/dev/null >&2 || true
    exit 1
  fi

  if [ -f "${LOG_FILE}" ]; then
    if [ -z "${PUBLIC_URL}" ]; then
      PUBLIC_URL="$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "${LOG_FILE}" 2>/dev/null | head -n 1 || true)"
    fi
    if [ "${REGISTERED}" -eq 0 ] && grep -q 'Registered tunnel connection' "${LOG_FILE}" 2>/dev/null; then
      REGISTERED=1
    fi
  fi

  if [ -n "${PUBLIC_URL}" ] && [ "${REGISTERED}" -eq 1 ]; then
    break
  fi
  sleep 1
  WAIT_SEC=$((WAIT_SEC + 1))
done

if [ -z "${PUBLIC_URL}" ]; then
  echo "[tunnel] ERROR: Timed out (${MAX_WAIT_SEC}s) waiting for Cloudflare Quick Tunnel URL." >&2
  tail -n 40 "${LOG_FILE}" 2>/dev/null >&2 || true
  exit 1
fi

if [ "${REGISTERED}" -eq 0 ]; then
  echo "[tunnel] WARN: Public URL obtained before edge registration confirmed; publishing anyway."
fi

# Atomically publish URL & QR ONLY after edge registration succeeds (prevents 502 / Error 1033).
printf '%s\n' "${PUBLIC_URL}" > "${URL_FILE}.tmp"
mv "${URL_FILE}.tmp" "${URL_FILE}"

qrencode -t UTF8 -m 1 "${PUBLIC_URL}" > "${QR_FILE}.tmp" 2>/dev/null || true
if [ -s "${QR_FILE}.tmp" ]; then
  mv "${QR_FILE}.tmp" "${QR_FILE}"
else
  rm -f "${QR_FILE}.tmp"
fi

echo ""
echo "=================================================================="
echo "  CUni Exam - PUBLIC HTTPS URL & QR CODE READY! (HTTP/2)"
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

# Stay attached to cloudflared and exit non-zero on crash so Docker restart policy auto-recovers.
wait "${CF_PID}"
EXIT_CODE=$?
echo "[tunnel] cloudflared exited with code ${EXIT_CODE}. Recent log:" >&2
tail -n 30 "${LOG_FILE}" 2>/dev/null >&2 || true
exit "${EXIT_CODE}"
