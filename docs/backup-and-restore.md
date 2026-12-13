# Backup & Restore Guide

## 1. Local Embedded PostgreSQL (`./data/pgdata`) & Private Media (`./storage`)

### Backup
1. Stop the API server, Worker, and `dev:db` cleanly (`Ctrl+C`) so database writes flush.
2. Archive both directories with a timestamp:
   ```powershell
   $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
   Compress-Archive -Path .\data\pgdata, .\storage -DestinationPath ".\backups\ironframe-backup-$stamp.zip"
   ```

### Restore
1. Stop all IRONFRAME AI processes.
2. Move or rename existing `./data/pgdata` and `./storage`.
3. Extract the backup archive into the project root:
   ```powershell
   Expand-Archive -Path ".\backups\ironframe-backup-<timestamp>.zip" -DestinationPath "." -Force
   ```
4. Start the application (`npm run dev`) and verify projects, assets, and exports load cleanly.

## 2. External Hosted PostgreSQL (`DATABASE_URL`)

### Backup
```bash
pg_dump "$DATABASE_URL" --format=custom --file="ironframe-db-$(date +%Y%m%d).dump"
```
Back up `STORAGE_ROOT` (or your object storage bucket) alongside the database dump so `media_assets.storage_key` references stay in sync.

### Restore
```bash
pg_restore --clean --if-exists --dbname="$DATABASE_URL" "ironframe-db-YYYYMMDD.dump"
```
