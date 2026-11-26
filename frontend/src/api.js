const BASE = import.meta.env.VITE_API_URL || '/api';
const ASSET = import.meta.env.VITE_ASSET_URL || '';
export const asset = u => (u && !u.startsWith('http') ? ASSET + u : u);
export const token = () => localStorage.getItem('hh_token') || '';
export async function api(path, { method = 'GET', body, form } = {}) {
  const headers = {}; if (token()) headers.Authorization = 'Bearer ' + token();
  let payload; if (form) payload = form; else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const r = await fetch(BASE + path, { method, headers, body: payload });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || 'Request failed');
  return d;
}
export const money = (n, c = 'SLE') => `${c} ${Number(n || 0).toLocaleString()}`;
export const label = s => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ') : '');
export const fmtDate = d => (d ? new Date(String(d).length === 10 ? d + 'T12:00:00' : d).toLocaleDateString() : '');
