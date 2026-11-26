#!/usr/bin/env bash
set -euo pipefail

# CampusExam non-destructive backup verification & isolated test restore
# Usage: ./scripts/restore-verify.sh ./backups/<timestamp>

BACKUP_DIR="${1:-}"
if [ -z "${BACKUP_DIR}" ] || [ ! -d "${BACKUP_DIR}" ]; then
  echo "Usage: $0 <backup-directory>" >&2
  exit 1
fi

SOURCE_DB="${SOURCE_DB:-campusexam}"
VERIFY_URI="${VERIFY_MONGODB_URI:-mongodb://127.0.0.1:27017}"
VERIFY_DB="campusexam_restore_verify_$(date +%s)"
TEMP_STORAGE="$(mktemp -d)"

cleanup() {
  rm -rf "${TEMP_STORAGE}"
  mongosh --quiet "${VERIFY_URI}/${VERIFY_DB}" --eval "db.dropDatabase()" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[restore-verify] Verifying SHA-256 checksums in ${BACKUP_DIR}..."
(cd "${BACKUP_DIR}" && shasum -a 256 -c SHA256SUMS)

echo "[restore-verify] Restoring DB archive into isolated DB ${VERIFY_DB}..."
mongorestore \
  --uri="${VERIFY_URI}" \
  --gzip \
  --archive="${BACKUP_DIR}/db.archive.gz" \
  --nsFrom="${SOURCE_DB}.*" \
  --nsTo="${VERIFY_DB}.*" \
  --drop >/dev/null

echo "[restore-verify] Restoring handwritten answer-sheet snapshots into ${TEMP_STORAGE}..."
tar -xzf "${BACKUP_DIR}/sheets.tar.gz" -C "${TEMP_STORAGE}"

echo "[restore-verify] Verifying restored collections..."
mongosh --quiet "${VERIFY_URI}/${VERIFY_DB}" --eval "JSON.stringify({ collections: db.getCollectionNames().length })"
echo "[restore-verify] PASSED for ${BACKUP_DIR}"

