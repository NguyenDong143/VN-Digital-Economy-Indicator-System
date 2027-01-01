#!/usr/bin/env bash
set -euo pipefail

# PostgreSQL restore with SHA-256 verification and explicit confirmation guard (ISO 27001 A.8.13)
# Never prints DATABASE_URL or credentials to stdout/stderr.

if [[ $# -lt 1 ]]; then
  echo "Usage: CONFIRM_RESTORE=YES DATABASE_URL=... $0 <backup_file.dump> [checksum_file.sha256]" >&2
  exit 1
fi

BACKUP_FILE="$1"
CHECKSUM_FILE="${2:-${BACKUP_FILE}.sha256}"

if [[ "${CONFIRM_RESTORE:-}" != "YES" ]]; then
  echo "ERROR: Restore aborted. Set CONFIRM_RESTORE=YES to confirm overwriting the target database." >&2
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL environment variable is required." >&2
  exit 1
fi

if [[ ! -f "${BACKUP_FILE}" ]]; then
  echo "ERROR: Backup file not found: ${BACKUP_FILE}" >&2
  exit 1
fi

if [[ ! -f "${CHECKSUM_FILE}" ]]; then
  echo "ERROR: Checksum file not found: ${CHECKSUM_FILE}" >&2
  exit 1
fi

echo "Verifying SHA-256 checksum using ${CHECKSUM_FILE}..."
if command -v sha256sum >/dev/null 2>&1; then
  sha256sum -c "${CHECKSUM_FILE}"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 -c "${CHECKSUM_FILE}"
else
  echo "ERROR: Neither sha256sum nor shasum is available." >&2
  exit 1
fi

# Strip SQLAlchemy driver suffix silently for pg_restore compatibility
PG_URL="${DATABASE_URL/postgresql+asyncpg:\/\//postgresql://}"
PG_URL="${PG_URL/postgresql+psycopg:\/\//postgresql://}"

echo "Restoring PostgreSQL database from ${BACKUP_FILE}..."
pg_restore --clean --if-exists --no-owner --no-acl --dbname="${PG_URL}" "${BACKUP_FILE}"

echo "Restore completed successfully."
