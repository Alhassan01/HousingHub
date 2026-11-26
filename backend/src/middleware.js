import jwt from 'jsonwebtoken';
import { one } from './db.js';
const bearer = req => { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? h.slice(7) : null; };
export const sign = u => jwt.sign({ id: String(u.id), role: u.role }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1d' });
export async function auth(req, res, next) {
  const t = bearer(req); if (!t) return res.status(401).json({ message: 'Sign in required' });
  let u = null;
  try { u = await one('SELECT id, role, full_name, account_status FROM users WHERE id = $1', [jwt.verify(t, process.env.JWT_SECRET).id]); }
  catch { return res.status(401).json({ message: 'Invalid or expired session' }); }
  if (!u || u.account_status !== 'ACTIVE') return res.status(401).json({ message: 'Account not found, pending approval or suspended' });
  req.user = { id: u.id, role: u.role, full_name: u.full_name }; next();
}
export function optionalAuth(req, _res, next) {
  try { const p = jwt.verify(bearer(req), process.env.JWT_SECRET); req.user = { id: p.id, role: p.role }; } catch {}
  next();
}
export const roles = (...allowed) => (req, res, next) =>
  allowed.includes(req.user?.role) ? next() : res.status(403).json({ message: 'You do not have permission for this action' });
