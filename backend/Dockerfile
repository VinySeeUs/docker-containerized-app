# 1. Production dependencies: this layer is reused until the package files change
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev

# 2. Tests: a failing test stops the build
FROM deps AS test
COPY src ./src
COPY test ./test
RUN node --test && touch /tests-passed

# 3. Final image: Alpine with only the Node.js program, without npm or a compiler
FROM alpine:3.22
RUN apk upgrade --no-cache && apk add --no-cache libstdc++ && adduser -D -H -u 10001 app
COPY --from=deps /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=test /tests-passed /tests-passed
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
ENV NODE_ENV=production
USER app
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=4s --start-period=15s --retries=3 CMD ["node", "src/healthcheck.js"]
CMD ["node", "src/server.js"]
