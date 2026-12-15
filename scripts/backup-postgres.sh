#!/usr/bin/env bash
set -euo pipefail

CONTAINER_NAME="${PG_CONTAINER:-exam_mvp_postgres}"
PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-exam_mvp}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

usage() {
  cat <<EOF
Usage: $(basename "$0") [-c container] [-u pg_user] [-d pg_db] [-o backup_dir] [-r retention_days]
Defaults:
  container:      $CONTAINER_NAME
  pg_user:        $PG_USER
  pg_db:          $PG_DB
  backup_dir:     $BACKUP_DIR
  retention_days: $RETENTION_DAYS
EOF
}

while getopts ":c:u:d:o:r:h" opt; do
  case "$opt" in
    c) CONTAINER_NAME="$OPTARG" ;;
    u) PG_USER="$OPTARG" ;;
    d) PG_DB="$OPTARG" ;;
    o) BACKUP_DIR="$OPTARG" ;;
    r) RETENTION_DAYS="$OPTARG" ;;
    h)
      usage
      exit 0
      ;;
    \?)
      echo "[ERROR] Invalid option: -$OPTARG" >&2
      usage >&2
      exit 1
      ;;
    :)
      echo "[ERROR] Option -$OPTARG requires an argument." >&2
      usage >&2
      exit 1
      ;;
  esac
done

if ! [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] || [ "$RETENTION_DAYS" -lt 1 ]; then
  echo "[ERROR] RETENTION_DAYS must be a positive integer (got '$RETENTION_DAYS')." >&2
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "[ERROR] docker CLI was not found on PATH." >&2
  exit 1
fi

if ! command -v gzip >/dev/null 2>&1; then
  echo "[ERROR] gzip binary was not found on PATH." >&2
  exit 1
fi

RUNNING="$(docker inspect -f '{{.State.Running}}' "$CONTAINER_NAME" 2>/dev/null || true)"
if [ "$RUNNING" != "true" ]; then
  echo "[ERROR] Container '$CONTAINER_NAME' is not running. Start the stack first." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR%/}/${PG_DB}_${TIMESTAMP}.sql.gz"
TMP_FILE="${OUT_FILE}.tmp"

cleanup() {
  rm -f "$TMP_FILE"
}
trap cleanup EXIT

echo "[BACKUP] Starting pg_dump for database '$PG_DB' from container '$CONTAINER_NAME'..."
docker exec "$CONTAINER_NAME" pg_dump -U "$PG_USER" -d "$PG_DB" --clean --if-exists | gzip -9 > "$TMP_FILE"

if [ ! -s "$TMP_FILE" ]; then
  echo "[ERROR] Generated backup file is empty." >&2
  exit 1
fi

mv "$TMP_FILE" "$OUT_FILE"
FILE_SIZE="$(wc -c < "$OUT_FILE" | tr -d ' ')"
echo "[BACKUP] Created $OUT_FILE (${FILE_SIZE} bytes)"

PRUNED_COUNT=0
while IFS= read -r -d '' old_file; do
  rm -f "$old_file"
  PRUNED_COUNT=$((PRUNED_COUNT + 1))
done < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name '*.sql.gz' -mtime "+$RETENTION_DAYS" -print0)

echo "[BACKUP] Retention policy (${RETENTION_DAYS} days): pruned ${PRUNED_COUNT} old backup file(s)."
