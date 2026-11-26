#!/usr/bin/env bash
set -euo pipefail

# Pastikan binary docker & aws (/usr/local/bin/aws) selalu ditemukan saat dijalankan oleh cron
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:${PATH:-}"

# ==============================================================================
# Bloomcraft AI — Daily PostgreSQL Backup Script to AWS S3
# Contoh pemasangan cron harian (03:00 UTC / 10:00 WIB, atau 20:00 UTC = 03:00 WIB):
#   0 20 * * * /home/ubuntu/bloomcraft-be/scripts/backup-db.sh >> /home/ubuntu/bloomcraft-backup.log 2>&1
# ==============================================================================

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Baca variabel dari .env secara aman (tidak memakai `source` agar nilai berspasi seperti
# ADMIN_SEED_NAME=Owner Bloomcraft tidak dieksekusi sebagai perintah bash)
read_env_var() {
  local key="$1"
  local file="$PROJECT_ROOT/.env"
  if [ ! -f "$file" ]; then
    return 0
  fi
  local line
  line="$(grep -E "^[[:space:]]*${key}=" "$file" | tail -n 1 || true)"
  if [ -z "$line" ]; then
    return 0
  fi
  local val="${line#*=}"
  # Hapus inline comment (# ...) jika tidak di dalam tanda kutip, lalu trim spasi & kutip
  val="$(printf '%s' "$val" | sed -E 's/[[:space:]]+#.*$//; s/^[[:space:]]+//; s/[[:space:]]+$//; s/^"(.*)"$/\1/; s/^'\''(.*)'\''$/\1/')"
  printf '%s' "$val"
}

POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-$(read_env_var POSTGRES_CONTAINER)}"
POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-bloomcraft-postgres}"

POSTGRES_USER="${POSTGRES_USER:-$(read_env_var POSTGRES_USER)}"
POSTGRES_USER="${POSTGRES_USER:-bloomcraft_prod_user}"

POSTGRES_DB="${POSTGRES_DB:-$(read_env_var POSTGRES_DB)}"
POSTGRES_DB="${POSTGRES_DB:-bloomcraft_prod_db}"

AWS_S3_BACKUP_BUCKET="${AWS_S3_BACKUP_BUCKET:-$(read_env_var AWS_S3_BACKUP_BUCKET)}"
if [ -z "$AWS_S3_BACKUP_BUCKET" ]; then
  echo "[ERROR] Variabel AWS_S3_BACKUP_BUCKET wajib diisi di .env" >&2
  exit 1
fi

AWS_REGION="${AWS_REGION:-$(read_env_var AWS_REGION)}"
AWS_REGION="${AWS_REGION:-ap-southeast-1}"

LOCAL_BACKUP_DIR="${LOCAL_BACKUP_DIR:-/tmp/bloomcraft-backups}"
mkdir -p "$LOCAL_BACKUP_DIR"

TIMESTAMP="$(date -u +"%Y%m%dT%H%M%SZ")"
BACKUP_FILENAME="bloomcraft_${POSTGRES_DB}_${TIMESTAMP}.sql.gz"
LOCAL_BACKUP_PATH="${LOCAL_BACKUP_DIR}/${BACKUP_FILENAME}"
S3_DESTINATION="s3://${AWS_S3_BACKUP_BUCKET}/daily/${BACKUP_FILENAME}"

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Memulai backup database ${POSTGRES_DB}..."

# JANGAN gunakan flag -t (TTY) agar berjalan mulus di non-interactive cron
docker exec "$POSTGRES_CONTAINER" pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-acl \
  | gzip -9 > "$LOCAL_BACKUP_PATH"

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Mengunggah ${BACKUP_FILENAME} ke ${S3_DESTINATION}..."
aws s3 cp "$LOCAL_BACKUP_PATH" "$S3_DESTINATION" --region "$AWS_REGION" --sse AES256

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Menghapus file backup lokal lebih tua dari 7 hari..."
find "$LOCAL_BACKUP_DIR" -type f -name "*.sql.gz" -mtime +7 -delete

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Backup database selesai dengan sukses."
