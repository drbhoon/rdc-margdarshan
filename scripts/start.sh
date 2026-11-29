#!/bin/sh
# Container start: bring the database up to date, then serve.
#
# prisma migrate deploy only applies migrations not yet recorded in
# _prisma_migrations, so it is a no-op on every start after the first. If it
# fails the container stops here instead of serving against a half-made schema.
#
# Only where MIGRATE_ON_START=1 (hr.rdcc.ai's compose sets it). The Railway
# test bed builds this same Dockerfile, but its database was made outside
# Prisma's migration history, where migrate deploy would fail on the very
# first migration; there the app starts as it always did.
set -e
if [ "${MIGRATE_ON_START:-}" = "1" ]; then
  npx prisma migrate deploy
fi
exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
