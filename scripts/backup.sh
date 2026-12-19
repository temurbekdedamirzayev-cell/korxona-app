#!/usr/bin/env bash
# Logical backup of the whole database (all tenants) — compressed, timestamped,
# with retention. Schedule daily (cron/systemd). Restore:
#   pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backups/korxona-YYYYmmdd-HHMMSS.dump
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "$DIR"
FILE="$DIR/korxona-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --compress=9 --no-owner "$DATABASE_URL" -f "$FILE"
pg_restore --list "$FILE" > /dev/null   # verify the archive is readable
find "$DIR" -name 'korxona-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
