#!/bin/sh
# Applies the schema, loads the demo data the first time (when there are no users yet), then starts the portal.
set -e
npx prisma db push --skip-generate
COUNT=$(node -e "const {PrismaClient}=require('@prisma/client');const d=new PrismaClient();d.user.count().then(n=>{console.log(n);return d.\$disconnect()}).catch(()=>{console.log(0)})")
if [ "$COUNT" = "0" ]; then echo "Empty database: loading demo data"; npx tsx prisma/seed.ts; fi
exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
