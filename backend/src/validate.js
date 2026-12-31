export const SEVERITIES = ["low", "medium", "high"];

const text = (value, max) =>
  typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;

// Returns { value } when the body is valid, or { error } with what is wrong
export function parseIncident(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "a JSON object is required" };
  if (!text(body.service, 60)) return { error: "service is required (up to 60 characters)" };
  if (!text(body.title, 140)) return { error: "title is required (up to 140 characters)" };
  if (!SEVERITIES.includes(body.severity)) return { error: `severity must be one of: ${SEVERITIES.join(", ")}` };
  return { value: { service: body.service.trim(), title: body.title.trim(), severity: body.severity } };
}

export function parseId(raw) {
  const id = Number(raw);
  return /^\d+$/.test(raw) && id > 0 && id <= 2147483647 ? id : null;
}
