import pg from "pg";
import { createApp } from "./app.js";

const LEVELS = { debug: 0, info: 1, error: 2 };
const threshold = LEVELS[process.env.LOG_LEVEL] ?? LEVELS.info;

// One JSON object per line on stdout: Docker collects it, any log tool can read it
const log = (level, message, fields = {}) => {
  if (LEVELS[level] >= threshold) console.log(JSON.stringify({ time: new Date().toISOString(), level, message, ...fields }));
};

// Host, database, user and password come from the PG* environment variables
const db = new pg.Pool({ max: 5, connectionTimeoutMillis: 2000 });
// Without this, losing the database would take the whole process down
db.on("error", (err) => log("error", "database connection lost", { reason: err.message }));

const port = Number(process.env.PORT) || 3000;
const server = createApp({ db, log }).listen(port, () => log("info", "listening", { port }));

// "docker stop" sends SIGTERM: finish the open requests, then leave
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.once(signal, () => {
    log("info", "shutting down", { signal });
    server.close(async () => {
      await db.end();
      process.exit(0);
    });
    server.closeIdleConnections();
  });
}
