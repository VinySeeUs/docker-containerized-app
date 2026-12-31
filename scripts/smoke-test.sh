#!/usr/bin/env bash
# Tests the real containers in a separate copy, with its own volume and port,
# and removes that copy at the end. Your data is not touched.
set -uo pipefail
cd "$(dirname "$0")/.."
export WEB_PORT=${TEST_PORT:-18080} POSTGRES_PASSWORD=test-owner APP_DB_PASSWORD=test-app
C=(docker compose -p incident-board-test --env-file .env.example)
URL=http://127.0.0.1:$WEB_PORT
failed=0
tmp=$(mktemp)
trap 'rm -f "$tmp"; "${C[@]}" down -v --remove-orphans >/dev/null 2>&1' EXIT

check() { local name=$1; shift; if "$@" >/dev/null 2>&1; then echo "PASS  $name"; else echo "FAIL  $name"; failed=1; fi; }
refuses() { ! "$@"; }
status() { [ "$(curl -s -m 10 -o /dev/null -w '%{http_code}' "${@:2}")" = "$1" ]; }
wait_for() { for _ in $(seq 40); do status "$@" && return; sleep 1; done; return 1; }
in_() { "${C[@]}" exec -T "$@"; }
sql() { in_ database psql -h 127.0.0.1 -U postgres -d incidents -Atc "$1"; }
as_app() { in_ -e PGPASSWORD=test-app database psql -h database -U incident_app -d incidents -v ON_ERROR_STOP=1 -c "$1"; }
inspect() { docker inspect -f "$1" $("${C[@]}" ps -q); }
JSON='content-type: application/json'

"${C[@]}" down -v >/dev/null 2>&1
"${C[@]}" up -d --build --wait || { "${C[@]}" logs --tail 20; exit 1; }

echo "== application"
check "page opens" status 200 "$URL/"
check "create incident" status 201 -H "$JSON" -d '{"service":"api","title":"timeout","severity":"high"}' "$URL/api/incidents"
check "invalid incident is refused" status 400 -H "$JSON" -d '{"service":"api"}' "$URL/api/incidents"
check "resolve incident" status 200 -X POST "$URL/api/incidents/1/resolve"
check "unknown incident is 404" status 404 -X POST "$URL/api/incidents/999/resolve"
check "stats count it" bash -c "curl -s $URL/api/stats | grep -q '\"total\":1,\"open\":0'"

echo "== isolation"
check "no container runs as root" bash -c "for s in frontend backend database; do [ \$(docker compose -p incident-board-test --env-file .env.example exec -T \$s id -u) != 0 ] || exit 1; done"
check "root file systems are read-only" bash -c "[ \"$(inspect '{{.HostConfig.ReadonlyRootfs}}' | sort -u)\" = true ]"
check "only the frontend is published" bash -c "[ \"$(inspect '{{range $p, $b := .NetworkSettings.Ports}}{{if $b}}{{$p}} {{end}}{{end}}' | tr -d ' \n')\" = 8080/tcp ]"
check "backend reaches the database" in_ backend nc -z -w 3 database 5432
check "frontend does not reach the database" refuses in_ frontend nc -z -w 3 "$(inspect '{{.Config.Image}} {{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' | awk '/database/{print $2}')" 5432
check "database has no internet" refuses in_ database nc -z -w 3 1.1.1.1 443
check "API user cannot delete" refuses as_app 'DELETE FROM incidents'
check "API user can read" as_app 'SELECT 1 FROM incidents'
check "no password inside the images" bash -c 'for i in frontend backend database; do docker history --no-trunc --format "{{.CreatedBy}}" incident-board/$i; docker inspect -f "{{.Config.Env}}" incident-board/$i; done > "$1" && [ -s "$1" ] && ! grep -qi "password=\|test-owner\|test-app" "$1"' _ "$tmp"

echo "== failures and data"
"${C[@]}" stop database >/dev/null 2>&1
check "database down: page still opens" status 200 "$URL/"
check "database down: API answers 500" status 500 "$URL/api/incidents"
"${C[@]}" start database >/dev/null 2>&1
check "database back: API reconnects" wait_for 200 "$URL/api/incidents"
in_ backend kill -9 1 >/dev/null 2>&1; docker kill "$("${C[@]}" ps -q backend)" >/dev/null 2>&1
"${C[@]}" up -d --force-recreate --wait backend >/dev/null 2>&1
check "backend recreated: frontend finds it" wait_for 200 "$URL/api/incidents"
"${C[@]}" down >/dev/null 2>&1; "${C[@]}" up -d --wait >/dev/null 2>&1
check "data survives recreating every container" bash -c "curl -s $URL/api/stats | grep -q '\"total\":1'"
t=$(date +%s); "${C[@]}" stop backend >/dev/null 2>&1
check "backend stops cleanly" bash -c "[ $(( $(date +%s) - t )) -lt 8 ] && [ \"$(docker inspect -f '{{.State.ExitCode}}' "$("${C[@]}" ps -aq backend)")\" = 0 ]"

[ $failed = 0 ] && echo "ALL PASSED" || echo "SOME FAILED"
exit $failed
