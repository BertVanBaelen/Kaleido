# syntax=docker/dockerfile:1

FROM node:26.15.0-alpine3.25 AS build
WORKDIR /src
RUN npm install --global pnpm@12.29.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY app/server/package.json app/server/
RUN pnpm install --frozen-lockfile
COPY app/server app/server
RUN pnpm --filter @kaleido/server build

FROM node:26.15.0-alpine3.25
ARG BUILD_VERSION=dev
LABEL io.hass.type="addon" \
      io.hass.arch="amd64" \
      io.hass.version="${BUILD_VERSION}" \
      org.opencontainers.image.title="Kaleido" \
      org.opencontainers.image.source="https://github.com/BertVanBaelen/Kaleido" \
      org.opencontainers.image.version="${BUILD_VERSION}"
# The app does not need npm at runtime; removing it shrinks the image and its attack surface.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
              /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ENV NODE_ENV=production \
    PORT=8099
WORKDIR /app
COPY --from=build /src/app/server/package.json ./
COPY --from=build /src/app/server/dist ./dist
EXPOSE 8099
CMD ["node", "dist/main.js"]
