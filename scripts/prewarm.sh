#!/usr/bin/env bash
set -euo pipefail

URL="${1:-https://routevedas-backend.onrender.com/api/health}"
MAX_TRIES="${2:-20}"
SLEEP_SEC="${3:-3}"

echo "Pre-warming RouteVedas backend: ${URL}"
for i in $(seq 1 "${MAX_TRIES}"); do
  code=$(curl -sS -o /tmp/rv_health.json -w "%{http_code}" --max-time 8 "${URL}" || echo "000")
  if [ "${code}" = "200" ]; then
    echo "[${i}/${MAX_TRIES}] Backend ready (HTTP 200):"
    cat /tmp/rv_health.json
    echo ""
    exit 0
  fi
  echo "[${i}/${MAX_TRIES}] Waking up... (HTTP ${code}), retrying in ${SLEEP_SEC}s"
  sleep "${SLEEP_SEC}"
done

echo "ERROR: Backend did not respond with HTTP 200 after ${MAX_TRIES} attempts."
exit 1
