FROM node:22-alpine AS builder
WORKDIR /app

RUN apk add --no-cache openssl

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/server/package.json ./apps/server/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --workspace=apps/server --include-workspace-root

COPY apps/server/prisma ./apps/server/prisma
COPY apps/server/tsconfig.json apps/server/tsconfig.build.json ./apps/server/
COPY apps/server/src ./apps/server/src
COPY apps/server/docker-entrypoint.sh ./apps/server/docker-entrypoint.sh

RUN npm run prisma:generate && npm run build --workspace=apps/server


FROM node:22-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/server/package.json ./apps/server/package.json
COPY apps/web/package.json ./apps/web/package.json

RUN npm ci --omit=dev --workspace=apps/server --include-workspace-root && npm cache clean --force


FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production \
    PORT=4000

RUN apk add --no-cache openssl wget

COPY --from=deps /app/package.json ./package.json
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/apps/server/package.json ./apps/server/package.json
COPY --from=builder /app/apps/server/prisma ./apps/server/prisma
COPY --from=builder /app/apps/server/dist ./apps/server/dist
COPY --from=builder /app/apps/server/docker-entrypoint.sh ./apps/server/docker-entrypoint.sh

RUN sed -i 's/\r$//' /app/apps/server/docker-entrypoint.sh \
    && chmod +x /app/apps/server/docker-entrypoint.sh \
    && chown -R node:node /app

USER node
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1

ENTRYPOINT ["/app/apps/server/docker-entrypoint.sh"]
CMD ["node", "apps/server/dist/main.js"]
