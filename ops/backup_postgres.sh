#!/usr/bin/env bash
set -euo pipefail
umask 077

# PostgreSQL custom-format backup with SHA-256 checksum and retention rotation (ISO 27001 A.8.13)
# Never prints DATABASE_URL or credentials to stdout/stderr.

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL environment variable is required." >&2
  exit 1
fi

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"

if ! [[ "${RETENTION_DAYS}" =~ ^[0-9]+$ ]]; then
  echo "ERROR: RETENTION_DAYS must be a non-negative integer." >&2
  exit 1
fi

# Strip SQLAlchemy driver suffix silently for pg_dump compatibility
PG_URL="${DATABASE_URL/postgresql+asyncpg:\/\//postgresql://}"
PG_URL="${PG_URL/postgresql+psycopg:\/\//postgresql://}"

mkdir -p "${BACKUP_DIR}"

TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="${BACKUP_DIR}/vn_kts_${TIMESTAMP}.dump"
CHECKSUM_FILE="${BACKUP_FILE}.sha256"

echo "Starting PostgreSQL backup to ${BACKUP_FILE}..."
pg_dump --format=custom --no-owner --no-acl --file="${BACKUP_FILE}" "${PG_URL}"

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "${BACKUP_FILE}" > "${CHECKSUM_FILE}"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "${BACKUP_FILE}" > "${CHECKSUM_FILE}"
else
  echo "ERROR: Neither sha256sum nor shasum is available." >&2
  exit 1
fi

echo "Backup created and checksum written to ${CHECKSUM_FILE}."

echo "Rotating backup files older than ${RETENTION_DAYS} days in ${BACKUP_DIR}..."
find "${BACKUP_DIR}" -maxdepth 1 -type f \( -name "vn_kts_*.dump" -o -name "vn_kts_*.dump.sha256" \) -mtime "+${RETENTION_DAYS}" -delete

echo "Backup completed successfully."
