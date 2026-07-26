# ---- Base: pnpm via corepack ----
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable && corepack prepare pnpm@11.8.0 --activate
WORKDIR /app

# ---- Build: install deps and produce the static bundle ----
FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY client/package.json ./client/
COPY server/package.json ./server/
# Allow build scripts (esbuild) to run; inputs are pinned by the lockfile.
RUN pnpm install --frozen-lockfile --config.dangerouslyAllowAllBuilds=true --filter qr-pfand-client...

COPY client ./client
RUN pnpm --filter qr-pfand-client build

# ---- Runner: static files served by nginx, which also proxies the API ----
FROM nginx:1.27-alpine AS runner
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/client/dist /usr/share/nginx/html
EXPOSE 80
