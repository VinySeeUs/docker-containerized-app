FROM postgres:16-alpine
# Security updates. gosu only serves to leave root, and this image never is root.
RUN apk upgrade --no-cache && rm -f /usr/local/bin/gosu
COPY init.sh /docker-entrypoint-initdb.d/10-init.sh
USER postgres
# Over TCP on purpose: during the first start, PostgreSQL runs without TCP while
# the init script is still working, so "healthy" really means ready.
HEALTHCHECK --interval=5s --timeout=3s --start-period=30s --retries=5 \
  CMD pg_isready -h 127.0.0.1 -U postgres -d "$POSTGRES_DB" || exit 1
