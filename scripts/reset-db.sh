#!/usr/bin/env bash
# Development only: drop and recreate the local database, migrate and seed demo data.
set -euo pipefail
cd "$(dirname "$0")/.."
DB_NAME=${DB_NAME:-korxona}
DB_OWNER=${DB_OWNER:-korxona}
sudo -u postgres psql -q -c "drop database if exists $DB_NAME" -c "create database $DB_NAME owner $DB_OWNER" 2>/dev/null \
  || su postgres -c "psql -q -c 'drop database if exists $DB_NAME' -c 'create database $DB_NAME owner $DB_OWNER'"
npm run -s db:migrate
npm run -s db:seed -- --demo
