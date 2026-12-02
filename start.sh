#!/bin/sh
# Applies the schema, adds what is missing (roles, settings, leave types, and the first Super Admin from ADMIN_EMAIL / ADMIN_PASSWORD), then starts the portal.
set -e
npx prisma db push --skip-generate
npx tsx prisma/bootstrap.ts
exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
