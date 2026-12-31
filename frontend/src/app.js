const $ = (id) => document.getElementById(id);

async function api(path, body) {
  const res = await fetch(`/api/${path}`, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "The API is not answering. Try again in a few seconds.");
  return data;
}

function duration(seconds) {
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
  return `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`;
}

function row(incident) {
  const item = document.createElement("li");
  const text = document.createElement("div");
  const details = document.createElement("small");
  const opened = new Date(incident.opened_at);
  const state = incident.resolved_at ? `recovered in ${duration(Math.round((new Date(incident.resolved_at) - opened) / 1000))}` : "open";
  // textContent, never innerHTML: what people type is shown as text
  text.textContent = `${incident.service}: ${incident.title}`;
  details.textContent = `${incident.severity} severity, opened ${opened.toLocaleString("en")}, ${state}`;
  text.append(details);
  item.append(text);
  if (!incident.resolved_at) {
    const button = document.createElement("button");
    button.textContent = "Resolve";
    button.setAttribute("aria-label", `Resolve: ${incident.title}`);
    button.onclick = () => run(() => api(`incidents/${incident.id}/resolve`, {}));
    item.append(button);
  }
  return item;
}

async function refresh() {
  const [incidents, stats] = await Promise.all([api("incidents"), api("stats")]);
  $("open").textContent = stats.open;
  $("total").textContent = stats.total;
  $("mttr").textContent = stats.mttr_seconds === null ? "No data" : duration(stats.mttr_seconds);
  $("list").replaceChildren(...incidents.map(row));
  $("message").textContent = incidents.length ? "" : "No incidents yet. Open the first one above.";
}

async function run(action) {
  try {
    await action();
    await refresh();
  } catch (err) {
    $("message").textContent = err.message;
  }
}

$("form").onsubmit = (event) => {
  event.preventDefault();
  const form = event.target;
  run(async () => {
    await api("incidents", Object.fromEntries(new FormData(form)));
    form.reset();
  });
};

run(() => {});
