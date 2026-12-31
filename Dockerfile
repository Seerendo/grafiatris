# Built on the machine's own architecture: what comes out is JavaScript, the same for every one.
FROM --platform=$BUILDPLATFORM docker.io/library/node:26.15.1-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM docker.io/library/node:26.15.1-bookworm-slim AS runtime
WORKDIR /app
# Only what was compiled runs here: no package manager to patch or to misuse.
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
  /usr/local/lib/node_modules /opt/yarn* /usr/local/bin/npm /usr/local/bin/npx \
  /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
COPY --from=build /app/.output ./.output
COPY --chmod=0755 docker/app-entrypoint.sh /usr/local/bin/grafiatris-entrypoint
EXPOSE 8080
# The first one also brings the database up to date.
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=10 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))"]
ENTRYPOINT ["grafiatris-entrypoint"]
CMD ["node", ".output/server/index.mjs"]
