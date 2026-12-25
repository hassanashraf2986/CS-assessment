# Build from the repository root: docker build -f apps/api/Dockerfile .
FROM node:24-alpine AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

FROM manifests AS build
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline --fetch-retries=5 --workspace apps/api --no-audit --no-fund
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build --workspace apps/api

# Only what the running API needs, without build tools or tests.
# Starts after the build stage, so that it can use the same downloads.
FROM manifests AS packages
COPY --from=build /app/package.json /tmp/build-finished
RUN --mount=type=cache,target=/root/.npm npm ci --prefer-offline --fetch-retries=5 --omit=dev --workspace apps/api --no-audit --no-fund

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=packages /app ./
COPY config config
COPY apps/api/migrations apps/api/migrations
COPY --from=build /app/apps/api/dist apps/api/dist
WORKDIR /app/apps/api
# An unprivileged user that comes with the image.
USER node
EXPOSE 4000
CMD ["node", "dist/main.js"]
