# ---- Base: pnpm via corepack ----
FROM node:22-alpine AS base
# OpenSSL is required by Prisma's engines. Installing it before install/generate
# lets Prisma detect OpenSSL 3.x and fetch the matching musl engine (Alpine ships
# OpenSSL 3, so without this Prisma defaults to a 1.1.x engine that won't load).
RUN apk add --no-cache openssl
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
# Pin pnpm to the version this repo's lockfile was written with, for reproducible
# installs regardless of corepack's default.
RUN corepack enable && corepack prepare pnpm@11.8.0 --activate
WORKDIR /app

# ---- Build: install all workspace deps, compile, and bundle ----
FROM base AS build
# Manifests + lockfile first for cache-friendly installs. All workspace
# manifests are needed so pnpm can validate against the single lockfile.
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/
# Allow dependency build scripts to run (argon2 native addon, Prisma engine
# fetch, esbuild). Inputs are fixed by the committed lockfile, which pnpm
# supply-chain-checks on install, so allowing builds here is controlled.
RUN pnpm install --frozen-lockfile --config.dangerouslyAllowAllBuilds=true --filter qr-pfand-server...

COPY server ./server
RUN pnpm --filter qr-pfand-server build

# `pnpm deploy` produces a self-contained directory (real node_modules, no
# workspace symlinks) that can be copied straight into the runtime image.
RUN pnpm --filter qr-pfand-server deploy --legacy --config.dangerouslyAllowAllBuilds=true /app/deploy
# Generate the Prisma client INTO that bundle so the runtime image always ships
# an initialized client that matches its own node_modules (this is the step the
# previous Dockerfile got wrong — it generated before snapshotting prod modules).
RUN cd /app/deploy && node_modules/.bin/prisma generate

# ---- Runner: minimal image containing only the deployed bundle ----
FROM base AS runner
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/deploy ./
USER node
EXPOSE 3000
CMD ["node", "dist/index.js"]
