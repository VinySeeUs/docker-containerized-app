import http from "node:http";
import { parseId, parseIncident } from "./validate.js";

const MAX_BODY = 10 * 1024;
const COLUMNS = "id, service, title, severity, opened_at, resolved_at";

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new HttpError(413, "body too large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "invalid JSON");
  }
}

const routes = [
  // Liveness: the process answers, even without the database
  ["GET", /^\/healthz$/, async () => [200, { status: "ok" }]],
  // Readiness: used by the container health check
  ["GET", /^\/readyz$/, async ({ db }) => {
    try {
      await db.query("SELECT 1");
      return [200, { status: "ready" }];
    } catch {
      return [503, { status: "database unavailable" }];
    }
  }],
  ["GET", /^\/api\/incidents$/, async ({ db }) => {
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM incidents ORDER BY opened_at DESC, id DESC LIMIT 100`);
    return [200, rows];
  }],
  ["POST", /^\/api\/incidents$/, async ({ db, req }) => {
    const { value, error } = parseIncident(await readJson(req));
    if (error) throw new HttpError(400, error);
    const { rows } = await db.query(
      `INSERT INTO incidents (service, title, severity) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`,
      [value.service, value.title, value.severity]
    );
    return [201, rows[0]];
  }],
  ["POST", /^\/api\/incidents\/([^/]+)\/resolve$/, async ({ db, params }) => {
    const id = parseId(params[0]);
    if (!id) throw new HttpError(400, "invalid id");
    // Resolving twice keeps the first time
    const { rows } = await db.query(
      `UPDATE incidents SET resolved_at = COALESCE(resolved_at, now()) WHERE id = $1 RETURNING ${COLUMNS}`,
      [id]
    );
    if (!rows[0]) throw new HttpError(404, "incident not found");
    return [200, rows[0]];
  }],
  ["GET", /^\/api\/stats$/, async ({ db }) => {
    const { rows } = await db.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE resolved_at IS NULL)::int AS open,
              round(extract(epoch FROM avg(resolved_at - opened_at)))::int AS mttr_seconds
         FROM incidents`
    );
    return [200, rows[0]];
  }],
];

export function createApp({ db, log }) {
  return http.createServer(async (req, res) => {
    const started = performance.now();
    const path = req.url.split("?")[0];
    let status = 500;
    let body = { error: "internal error" };
    try {
      const matches = routes.filter(([, pattern]) => pattern.test(path));
      const route = matches.find(([method]) => method === req.method);
      if (!route) throw matches.length ? new HttpError(405, "method not allowed") : new HttpError(404, "not found");
      [status, body] = await route[2]({ db, req, params: path.match(route[1]).slice(1) });
    } catch (err) {
      if (err instanceof HttpError) {
        status = err.status;
        body = { error: err.message };
      } else {
        // The reason goes to the log, never to the visitor
        log("error", "request failed", { path, reason: err.message });
      }
    }
    res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify(body));
    const level = path === "/readyz" || path === "/healthz" ? "debug" : "info";
    log(level, "request", { method: req.method, path, status, ms: Math.round(performance.now() - started) });
  });
}
