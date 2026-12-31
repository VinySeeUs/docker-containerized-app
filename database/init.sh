#!/bin/sh
# Runs once, when the volume is empty. The API user can read, add and update
# incidents, but cannot delete rows or change tables.
set -eu
psql -v ON_ERROR_STOP=1 -U postgres -d "$POSTGRES_DB" -v app_password="$APP_DB_PASSWORD" -v db="$POSTGRES_DB" <<'SQL'
CREATE TABLE incidents (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  service     text NOT NULL CHECK (length(service) BETWEEN 1 AND 60),
  title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 140),
  severity    text NOT NULL CHECK (severity IN ('low', 'medium', 'high')),
  opened_at   timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz CHECK (resolved_at >= opened_at)
);
CREATE INDEX incidents_opened_at ON incidents (opened_at DESC);
CREATE ROLE incident_app LOGIN PASSWORD :'app_password';
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO incident_app;
GRANT SELECT, INSERT, UPDATE ON incidents TO incident_app;
SQL
