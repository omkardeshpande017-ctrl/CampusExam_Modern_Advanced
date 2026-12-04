# CampusExam Production Deployment & Disaster Recovery Runbook

## 1. Environment Separation
Configure distinct secrets, database URIs, and CORS origins across environments:
- **Development**: `NODE_ENV=development`, local MongoDB (`mongodb://127.0.0.1:27017/campusexam`), `CLIENT_URL=http://localhost:5173`.
- **Testing**: Isolated databases (`campusexam_test_*`) dropped automatically in test cleanup hooks; `NODE_ENV=test`.
- **Staging / Production**:
  - Generate `JWT_SECRET` via `openssl rand -hex 32` (>=32 characters).
  - Use MongoDB Replica Set URI with TLS (`mongodb+srv://...` or replica set `rs0`) to enable ACID transactions cleanly.
  - Persist `/app/storage/answer-sheets` on durable block storage / mounted volume (`campusexam-storage`) or pluggable S3-compatible object storage adapter.

## 2. Recovery Objectives
- **Recovery Point Objective (RPO)**:
  - **15 minutes** during active examination windows (oplog continuous backup + 15-minute `scripts/backup.sh` cron / filesystem snapshot).
  - **24 hours** for standard non-exam periods.
- **Recovery Time Objective (RTO)**:
  - **< 30 minutes** to provision container stack, restore latest verified `db.archive.gz` + `sheets.tar.gz`, and pass `/api/ready`.

## 3. Backup & Restore Verification Commands
```bash
chmod +x scripts/backup.sh scripts/restore-verify.sh

# Take backup (Database + Handwritten Sheet Snapshots + SHA-256 manifest)
MONGODB_URI=mongodb://127.0.0.1:27017/campusexam \
STORAGE_DIR=./server/storage/answer-sheets \
BACKUP_ROOT=./backups \
RETENTION_DAYS=14 \
./scripts/backup.sh

# Verify archive checksums & isolated restore test (non-destructive)
./scripts/restore-verify.sh ./backups/<timestamp>
```

## 4. Production Deployment & Rollback

The Render Blueprint in `render.yaml` serves the built client and API from one HTTPS origin. Set `MONGODB_URI` to a dedicated MongoDB database with read/write access restricted to this application. The Blueprint keeps answer sheet images in the `answer_sheet_snapshots` collection, so backups of that database include both records and images. Existing Compose deployments continue to use their answer sheet volume.

For a new database, set `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD` in the host's secret settings. The service creates the initial administrator when no administrator exists. Remove the bootstrap settings after the first successful login. Use the health check at `/api/ready` to verify database connectivity and snapshot storage. Configure `SMTP_HOST` and `SMTP_FROM` with the institution's mail provider for password recovery.

The Blueprint uses Render's free plan for evaluation. Configure capacity, uptime, backups, and recovery before scheduling live exams.

```bash
# 1. Pre-flight check
npm test && npm run check:server && npm run build

# 2. Tag release
git tag -a v3.0.0 -m "Production release"

# 3. Deploy with Docker Compose
docker compose up -d --build
curl -fsS http://localhost:8080/api/ready

# 4. Rollback procedure
git checkout <previous-stable-tag>
docker compose up -d --build
# If schema/data rollback is also needed:
mongorestore --uri="$MONGODB_URI" --gzip --archive="./backups/<pre-release-timestamp>/db.archive.gz" --drop
```

