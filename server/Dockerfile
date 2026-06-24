# Stage 1: Build
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json pnpm-lock.yaml ./
COPY server/package.json server/
COPY server/prisma/ server/prisma/

RUN corepack enable && pnpm install --frozen-lockfile --prod
RUN cp -r node_modules node_modules_prod

RUN pnpm install --frozen-lockfile
COPY server/tsconfig.json server/
COPY server/src/ server/src/
RUN pnpm --filter qr-pfand-server build

RUN pnpm --filter qr-pfand-server exec prisma generate

# Stage 2: Production runtime
FROM node:20-alpine AS runner
WORKDIR /app

RUN addgroup --system --gid 1001 app && \
    adduser --system --uid 1001 app

COPY --from=builder /app/server/dist/ ./dist/
COPY --from=builder /app/server/prisma/ ./prisma/
COPY --from=builder /app/node_modules_prod ./node_modules/
COPY --from=builder /app/server/package.json ./

USER app
EXPOSE 3000

CMD ["node", "dist/index.js"]
