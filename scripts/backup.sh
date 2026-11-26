#!/usr/bin/env bash
set -euo pipefail

# CampusExam automated backup script (MongoDB + externalized handwritten snapshots)
# Usage: MONGODB_URI=mongodb://127.0.0.1:27017/campusexam STORAGE_DIR=./server/storage/answer-sheets BACKUP_ROOT=./backups ./scripts/backup.sh

MONGODB_URI="${MONGODB_URI:-mongodb://127.0.0.1:27017/campusexam}"
STORAGE_DIR="${STORAGE_DIR:-./server/storage/answer-sheets}"
BACKUP_ROOT="${BACKUP_ROOT:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TARGET_DIR="${BACKUP_ROOT}/${STAMP}"

mkdir -p "${TARGET_DIR}"
chmod 700 "${BACKUP_ROOT}" "${TARGET_DIR}"

echo "[backup] Dumping MongoDB from ${MONGODB_URI}..."
mongodump --uri="${MONGODB_URI}" --gzip --archive="${TARGET_DIR}/db.archive.gz"

echo "[backup] Archiving handwritten sheet snapshots from ${STORAGE_DIR}..."
mkdir -p "${STORAGE_DIR}"
tar -czf "${TARGET_DIR}/sheets.tar.gz" -C "${STORAGE_DIR}" .

echo "[backup] Writing SHA-256 manifest..."
(cd "${TARGET_DIR}" && shasum -a 256 db.archive.gz sheets.tar.gz > SHA256SUMS)
chmod 600 "${TARGET_DIR}/db.archive.gz" "${TARGET_DIR}/sheets.tar.gz" "${TARGET_DIR}/SHA256SUMS"

# Prune older backup directories ONLY AFTER new archive + manifest succeed, keeping newest at minimum
find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime "+${RETENTION_DAYS}" ! -path "${TARGET_DIR}" -exec rm -rf {} +

echo "[backup] Completed verified snapshot directory: ${TARGET_DIR}"

