#!/bin/sh
set -eu

if [ "${STORAGE_MODE:-prisma}" = "prisma" ] && [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[lookout] Applying Prisma migrations..."
  node /app/node_modules/prisma/build/index.js migrate deploy --schema=/app/apps/server/prisma/schema.prisma
fi

exec "$@"
