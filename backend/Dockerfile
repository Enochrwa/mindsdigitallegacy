# syntax=docker/dockerfile:1
#
# Multi-stage build. The runtime image contains only compiled JS and production dependencies,
# runs as the unprivileged `node` user, and has no build tools or test files.
#
# The base image is pinned by digest (Dependabot's docker ecosystem keeps it current) and the built image is
# scanned in CI (.github/workflows/security.yml).

FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS deps
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
# --ignore-scripts: dependency install scripts are a supply-chain attack path; none are required.
RUN npm ci --ignore-scripts

FROM deps AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM deps AS prod-deps
RUN npm prune --omit=dev --ignore-scripts

FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4000
# The pinned base image can lag behind Alpine's security fixes. Apply them here, so a published fix does not
# wait for a new base image (the CI scan fails on High and Critical findings that have one).
RUN apk upgrade --no-cache
# The server needs only the `node` binary. Removing the package managers shrinks what an attacker finds
# inside the container, and what the scanner has to report on.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* \
  /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
