#!/bin/sh
# Container start: bring the database up to date, then serve.
#
# prisma migrate deploy only applies migrations not yet recorded in
# _prisma_migrations, so it is a no-op on every start after the first. If it
# fails the container stops here instead of serving against a half-made schema.
set -e
npx prisma migrate deploy
exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
