#!/usr/bin/env bash
# Restores one backup into a CLEAN database. Needs the private key.
#   ops/restore.sh backup-file
#   RESTORE_URI   connection string of the target server (never defaults to MONGODB_URI)
#   SOURCE_DB     database name inside the backup
#   TARGET_DB     database to create. It must not hold data.
set -euo pipefail
umask 077
file=${1:?usage: ops/restore.sh backup-file}
: "${RESTORE_URI:?set RESTORE_URI}" "${SOURCE_DB:?set SOURCE_DB}" "${TARGET_DB:?set TARGET_DB}"
test -r "$file"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
printf "uri: '%s'\n" "${RESTORE_URI//\'/\'\'}" > "$work/mongo.yaml"

# No --drop: an insert into existing data fails instead of replacing it.
gpg --batch --quiet --decrypt "$file" |
  mongorestore --config="$work/mongo.yaml" --archive --gzip --stopOnError \
    --nsFrom="${SOURCE_DB}.*" --nsTo="${TARGET_DB}.*"
