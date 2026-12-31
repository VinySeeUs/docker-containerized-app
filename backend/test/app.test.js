import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";
import { parseId, parseIncident } from "../src/validate.js";

// A fake database is enough here; the real one is covered by scripts/smoke-test.sh
let fail = false;
let rows = [];
const logs = [];
const db = { query: async () => { if (fail) throw new Error("secret detail"); return { rows }; } };
const server = createApp({ db, log: (...entry) => logs.push(entry) });
let base;
before(async () => { await new Promise((ok) => server.listen(0, ok)); base = `http://127.0.0.1:${server.address().port}`; });
after(() => server.close());

const post = (body) => fetch(`${base}/api/incidents`, { method: "POST", body });

test("validates and trims an incident", () => {
  assert.deepEqual(parseIncident({ service: " api ", title: "down", severity: "high" }).value, { service: "api", title: "down", severity: "high" });
  for (const bad of [null, [], {}, { service: " ", title: "x", severity: "low" }, { service: "a", title: "x".repeat(141), severity: "low" }, { service: "a", title: "x", severity: "urgent" }])
    assert.ok(parseIncident(bad).error);
});

test("accepts only positive integer ids", () => {
  assert.equal(parseId("7"), 7);
  for (const bad of ["0", "-1", "1.5", "abc", "1e3", "99999999999"]) assert.equal(parseId(bad), null);
});

test("readiness follows the database, liveness does not", async () => {
  fail = true;
  assert.equal((await fetch(`${base}/readyz`)).status, 503);
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
  fail = false;
  assert.equal((await fetch(`${base}/readyz`)).status, 200);
});

test("rejects bad requests with the right status", async () => {
  assert.equal((await post("{oops")).status, 400);
  assert.equal((await post("{}")).status, 400);
  assert.equal((await post(JSON.stringify({ title: "x".repeat(20000) }))).status, 413);
  assert.equal((await fetch(`${base}/api/incidents`, { method: "DELETE" })).status, 405);
  assert.equal((await fetch(`${base}/nope`)).status, 404);
  assert.equal((await fetch(`${base}/api/incidents/1/resolve`, { method: "POST" })).status, 404);
});

test("does not show internal errors to the visitor", async () => {
  fail = true;
  const res = await fetch(`${base}/api/incidents`);
  fail = false;
  assert.equal(res.status, 500);
  assert.ok(!(await res.text()).includes("secret detail"));
  assert.ok(logs.some(([level, , fields]) => level === "error" && fields.reason === "secret detail"));
});
