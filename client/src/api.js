// Small wrapper around fetch: sends JSON, and throws on error responses.
// The browser attaches the login cookie by itself (same origin).
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 204) return null;

  // If the server is down, the reply may not be JSON.
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const error = new Error(data?.message || "We couldn't reach SeatLock. Check your connection and try again.");
    // Some errors carry extra fields, e.g. check-in's { reason, checkedInAt }.
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}
