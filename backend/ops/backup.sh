#!/usr/bin/env bash
# Encrypted backup of the database (docs/17-operations.md). Run it on a machine in Rwanda.
#   MONGODB_URI            connection string, including the database name
#   BACKUP_DIR             where backups are kept (on an encrypted disk in Rwanda)
#   BACKUP_GPG_RECIPIENT   key id or email of the backup PUBLIC key. The private key is kept off this machine.
#   BACKUP_KEEP_DAYS       older backups are deleted (default 35)
set -euo pipefail
umask 077
: "${MONGODB_URI:?set MONGODB_URI}" "${BACKUP_DIR:?set BACKUP_DIR}" "${BACKUP_GPG_RECIPIENT:?set BACKUP_GPG_RECIPIENT}"

mkdir -p "$BACKUP_DIR"
work=$(mktemp -d)
partial="$BACKUP_DIR/.partial.$$"
trap 'rm -rf "$work" "$partial"' EXIT
# A config file keeps the password out of the process list.
printf "uri: '%s'\n" "${MONGODB_URI//\'/\'\'}" > "$work/mongo.yaml"

out="$BACKUP_DIR/mdl-$(date -u +%Y%m%dT%H%M%SZ).archive.gz.gpg"
mongodump --config="$work/mongo.yaml" --archive --gzip --quiet |
  gpg --batch --encrypt --trust-model always --recipient "$BACKUP_GPG_RECIPIENT" > "$partial"
mv "$partial" "$out"
find "$BACKUP_DIR" -maxdepth 1 -name 'mdl-*.archive.gz.gpg' -mtime +"${BACKUP_KEEP_DAYS:-35}" -delete
echo "$out"
