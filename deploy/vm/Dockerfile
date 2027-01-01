# Ubuntu's age is too old for post-quantum keys. Go checks this against its
# public checksum log.
FROM golang:1-bookworm AS age
RUN CGO_ENABLED=0 go install filippo.io/age/cmd/age@v1.4.0 && \
  CGO_ENABLED=0 go install filippo.io/age/cmd/age-keygen@v1.4.0

FROM node:24-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1 APP_ENV=local \
  BOARDWALKER_MODE=personal BOARDWALKER_CONTAINER=true BOARDWALKER_DIR=/data

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# The build checks these values but never connects. Compose sets the real ones.
RUN export DATABASE_URL=postgresql://postgres:build@postgres:5432/boardwalker \
    DIRECT_URL=postgresql://postgres:build@postgres:5432/boardwalker \
    BOARDWALKER_ORIGIN=https://build.invalid BOARDWALKER_PEOPLE=build CURSOR_SECRET=build && \
  npm run db:generate && npm run build && mkdir -p .next/cache

FROM base
ENV NODE_ENV=production HOME=/tmp
COPY --from=build /app /app
COPY --from=age /go/bin/age /go/bin/age-keygen /app/deploy/vm/
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
