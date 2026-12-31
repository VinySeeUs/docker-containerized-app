// Checks the API with Node.js itself, so the image needs no extra tool
const port = process.env.PORT || 3000;
fetch(`http://127.0.0.1:${port}/readyz`, { signal: AbortSignal.timeout(2500) })
  .then((res) => process.exit(res.ok ? 0 : 1))
  .catch(() => process.exit(1));
