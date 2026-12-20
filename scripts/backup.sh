#!/usr/bin/env bash
# Logical backup of the whole database (all tenants) — compressed, timestamped,
# with retention. Schedule daily (cron/systemd). Restore:
#   PGOPTIONS="-c app.bypass_rls=on" pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backups/korxona-YYYYmmdd-HHMMSS.dump
# Tenant tables use FORCE row level security, so both dump and restore run with the
# bypass flag (and pg_dump with --enable-row-security, otherwise it refuses RLS tables).
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL is required}"
DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "$DIR"
FILE="$DIR/korxona-$(date +%Y%m%d-%H%M%S).dump"
PGOPTIONS="-c app.bypass_rls=on" pg_dump --enable-row-security --format=custom --compress=9 --no-owner "$DATABASE_URL" -f "$FILE"
pg_restore --list "$FILE" > /dev/null   # verify the archive is readable
find "$DIR" -name 'korxona-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "backup ok: $FILE ($(du -h "$FILE" | cut -f1))"
