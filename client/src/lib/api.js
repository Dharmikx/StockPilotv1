const base = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
export const API_BASE = `${base}/api`;

export async function apiRequest(path, method = 'GET', body) {
  const response = await fetch(API_BASE + path, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const raw = await response.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw Error(`API returned non-JSON (${response.status}). Check backend URL, MongoDB and Vite proxy. Response: ${raw.slice(0, 120)}`);
  }
  if (!response.ok) {
    throw Error(typeof data.error === 'string' ? data.error : data.error?.message || data.message || `Request failed (${response.status})`);
  }
  return data;
}
