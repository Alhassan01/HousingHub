import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool, q, all, one, insert, update, tx } from './db.js';
import { auth, optionalAuth, roles, sign } from './middleware.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) { console.error('Set JWT_SECRET (16+ chars) in backend/.env'); process.exit(1); }
const __dir = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS = path.join(__dir, '..', 'uploads'); fs.mkdirSync(UPLOADS, { recursive: true });
const app = express();
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(UPLOADS));
app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60e3, max: 30, message: { message: 'Too many attempts, try again later' } }));
app.use('/api/auth/register', rateLimit({ windowMs: 60 * 60e3, max: 30, message: { message: 'Too many sign-ups from this address' } }));
const upload = multer({
  storage: multer.diskStorage({ destination: UPLOADS, filename: (_r, f, cb) => cb(null, Date.now() + '-' + Math.random().toString(36).slice(2, 8) + path.extname(f.originalname).toLowerCase().slice(0, 6)) }),
  limits: { fileSize: 5e6, files: 10 }, fileFilter: (_r, f, cb) => cb(null, /^image\/(jpeg|png|webp|gif)$/.test(f.mimetype)) });

const wrap = fn => async (req, res, next) => { try { await fn(req, res, next); } catch (e) { next(e); } };
const bad = (res, message, code = 400) => res.status(code).json({ message });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const valid = id => UUID.test(String(id));
app.param('id', (_q, res, next, id) => valid(id) ? next() : bad(res, 'Not found', 404));
const like = s => '%' + String(s).replace(/[\\%_]/g, '\\$&') + '%';
const finite = x => (x !== '' && x != null && Number.isFinite(+x) ? +x : null);
class Filter { // builds a parameterised WHERE clause
  constructor() { this.w = []; this.a = []; }
  add(sql, val) { if (val !== undefined) { this.a.push(val); sql = sql.replaceAll('?', '$' + this.a.length); } this.w.push(sql); return this; }
  get where() { return this.w.length ? 'WHERE ' + this.w.join(' AND ') : ''; }
}
const getSettings = () => one('SELECT * FROM settings WHERE id = 1');
const audit = (req, action, target, detail = '') => q('INSERT INTO audit_logs(actor_id, action, target, detail) VALUES($1,$2,$3,$4)', [req.user.id, action, String(target || ''), detail]).catch(() => {});
const cleanUser = u => ({ id: u.id, full_name: u.full_name, email: u.email, phone: u.phone, role: u.role, account_status: u.account_status });
const ADV = ['OWNER', 'AGENT', 'ORGANIZATION', 'ADMIN'];
const adm = [auth, roles('ADMIN')];
const DAY = 864e5;

// ---------- public info & health ----------
app.get('/api/health', wrap(async (_q, res) => { await q('SELECT 1'); res.json({ status: 'success', message: 'HousingHub SL API running', database: 'connected' }); }));
app.get('/api/settings', wrap(async (_q, res) => { const s = await getSettings(); res.json({ site_name: s.site_name, announcement: s.announcement, allow_registration: s.allow_registration, enforce_subscriptions: s.enforce_subscriptions }); }));

// ---------- authentication ----------
app.post('/api/auth/register', wrap(async (req, res) => {
  if (!(await getSettings()).allow_registration) return bad(res, 'Registration is currently closed', 403);
  const { full_name, email, password, phone, role = 'CLIENT' } = req.body;
  if (!full_name || !email || !password) return bad(res, 'Full name, email and password are required');
  if (!/^\S+@\S+\.\S+$/.test(email)) return bad(res, 'Enter a valid email address');
  if (String(password).length < 8) return bad(res, 'Password must contain at least 8 characters');
  if (!['CLIENT', 'OWNER', 'AGENT', 'ORGANIZATION', 'HOTEL'].includes(role)) return bad(res, 'Invalid account type');
  const u = await insert('users', { full_name: String(full_name).trim(), email: String(email).trim(), phone: phone || null, role, password_hash: await bcrypt.hash(password, 12) });
  res.status(201).json({ token: sign(u), user: cleanUser(u) });
}));
app.post('/api/auth/login', wrap(async (req, res) => {
  const u = await one('SELECT * FROM users WHERE lower(email) = lower($1)', [String(req.body.email || '').trim()]);
  if (!u || !(await bcrypt.compare(req.body.password || '', u.password_hash))) return bad(res, 'Incorrect email or password', 401);
  if (u.account_status !== 'ACTIVE') return bad(res, 'Account is pending approval or suspended', 403);
  await q('UPDATE users SET last_login = now() WHERE id = $1', [u.id]);
  res.json({ token: sign(u), user: cleanUser(u) });
}));
app.get('/api/auth/me', auth, wrap(async (req, res) => res.json({ user: cleanUser(await one('SELECT * FROM users WHERE id = $1', [req.user.id])) })));
app.post('/api/auth/password', auth, wrap(async (req, res) => {
  const u = await one('SELECT * FROM users WHERE id = $1', [req.user.id]), { old_password, new_password } = req.body;
  if (!(await bcrypt.compare(old_password || '', u.password_hash)) || String(new_password || '').length < 8) return bad(res, 'Wrong current password, or new password shorter than 8 characters');
  await update('users', u.id, { password_hash: await bcrypt.hash(new_password, 12) }); res.json({ message: 'Password updated' });
}));

// ---------- properties ----------
const T = ['HOUSE', 'APARTMENT', 'SHOP', 'OFFICE', 'WAREHOUSE', 'LAND', 'OTHER'], X = ['SALE', 'RENT', 'LEASE'], PS = ['NEGOTIABLE', 'FINAL'];
const PP = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'ONCE'], AV = ['AVAILABLE', 'RESERVED', 'RENTED', 'SOLD', 'LEASED', 'UNAVAILABLE'];
const LS = ['DRAFT', 'PENDING', 'PUBLISHED', 'ARCHIVED', 'REJECTED'];
const REQ = ['title', 'property_type', 'transaction_type', 'price', 'price_status', 'location_text'];
function build(b, partial = false) {
  const v = {}, e = [];
  const str = n => x => String(x).trim().slice(0, n), oneOf = l => x => (l.includes(String(x).toUpperCase()) ? String(x).toUpperCase() : null);
  const pos = x => (+x > 0 && +x < 1e12 ? +x : null), nonneg = x => (Number.isFinite(+x) && +x >= 0 && +x < 1e12 ? +x : null);
  const int = x => (Number.isInteger(+x) && +x >= 0 && +x < 1000 ? +x : null), lat = x => (Math.abs(+x) <= 90 ? +x : null), lng = x => (Math.abs(+x) <= 180 ? +x : null);
  const take = (k, fn) => {
    if (b[k] === undefined || b[k] === '') { if (!partial && REQ.includes(k)) e.push(k); return; }
    const x = fn(b[k]); if (x === null || x === undefined || Number.isNaN(x)) e.push(k); else v[k] = x;
  };
  take('title', str(220)); take('description', str(5000)); take('property_type', oneOf(T)); take('transaction_type', oneOf(X)); take('price', pos);
  take('price_status', oneOf(PS)); take('currency', x => (/^[A-Za-z]{3}$/.test(x) ? String(x).toUpperCase() : null)); take('payment_period', oneOf(PP));
  take('deposit_amount', nonneg); take('location_text', str(255)); take('latitude', lat); take('longitude', lng);
  take('bedrooms', int); take('bathrooms', int); take('area_sqm', nonneg); take('posted_by', oneOf(['OWNER', 'AGENT']));
  if (partial) take('availability_status', oneOf(AV));
  for (const k of ['contact_name', 'contact_phone', 'contact_email', 'owner_phone']) take(k, str(120));
  if (!partial) {
    if (['RENT', 'LEASE'].includes(v.transaction_type) && !v.payment_period) e.push('payment_period (required for rent/lease)');
    if (v.transaction_type === 'SALE' && !v.payment_period) v.payment_period = 'ONCE';
  }
  return { v, e };
}
const PROP = `SELECT p.*, p.images[1] AS cover_image, cardinality(p.images) AS image_count,
  json_build_object('id', u.id, 'full_name', u.full_name, 'role', u.role) AS advertiser,
  o.organization_name, COALESCE(o.verification_status = 'VERIFIED', false) AS verified
  FROM properties p JOIN users u ON u.id = p.advertiser_id LEFT JOIN organizations o ON o.user_id = p.advertiser_id`;
const hideContact = r => { for (const k of ['contact_name', 'contact_phone', 'contact_email', 'owner_phone']) delete r[k]; return r; };
async function usage(uid) {
  const subs = await all(`SELECT s.*, pl.max_active_listings FROM subscriptions s JOIN plans pl ON pl.id = s.plan_id
    WHERE s.user_id = $1 AND s.status = 'ACTIVE' AND s.start_date <= now() AND s.end_date >= now()`, [uid]);
  const used = (await one(`SELECT count(*)::int AS n FROM properties WHERE advertiser_id = $1 AND listing_status IN ('PUBLISHED','PENDING')`, [uid])).n;
  return { subs, used, allowance: subs.reduce((a, s) => a + s.max_active_listings, 0) };
}
async function canPost(user) {
  if (user.role === 'ADMIN' || !(await getSettings()).enforce_subscriptions) return { ok: true };
  const { subs, used, allowance } = await usage(user.id);
  if (!subs.length) return { ok: false, message: 'An active subscription is required to advertise. Choose a plan under Plans.' };
  return used < allowance ? { ok: true } : { ok: false, message: `Your plan allows ${allowance} active listings. Archive one or upgrade your plan.` };
}
app.get('/api/properties', wrap(async (req, res) => {
  const Q = req.query, f = new Filter().add("p.listing_status = 'PUBLISHED'").add("p.availability_status = 'AVAILABLE'");
  if (Q.q) f.add('(p.title ILIKE ? OR p.description ILIKE ? OR p.location_text ILIKE ?)', like(Q.q));
  if (Q.location) f.add('p.location_text ILIKE ?', like(Q.location));
  if (T.includes(Q.type)) f.add('p.property_type = ?', Q.type);
  if (X.includes(Q.transaction)) f.add('p.transaction_type = ?', Q.transaction);
  if (PS.includes(Q.price_status)) f.add('p.price_status = ?', Q.price_status);
  if (finite(Q.min_price) !== null) f.add('p.price >= ?', finite(Q.min_price));
  if (finite(Q.max_price) !== null) f.add('p.price <= ?', finite(Q.max_price));
  if (finite(Q.bedrooms) !== null) f.add('p.bedrooms >= ?', finite(Q.bedrooms));
  const take = Math.min(50, Math.max(1, Math.trunc(+Q.limit) || 12)), page = Math.max(1, Math.trunc(+Q.page) || 1);
  const order = { price_asc: 'p.price ASC', price_desc: 'p.price DESC' }[Q.sort] || 'p.created_at DESC';
  const total = (await one(`SELECT count(*)::int AS n FROM properties p ${f.where}`, f.a)).n;
  const rows = await all(`${PROP} ${f.where} ORDER BY ${order} LIMIT ${take} OFFSET ${(page - 1) * take}`, f.a);
  res.json({ properties: rows.map(hideContact), page, limit: take, total });
}));
app.get('/api/properties/:id', optionalAuth, wrap(async (req, res) => {
  const p = await one(`${PROP} WHERE p.id = $1`, [req.params.id]);
  const mine = req.user && p && (req.user.role === 'ADMIN' || p.advertiser.id === req.user.id);
  if (!p || (p.listing_status !== 'PUBLISHED' && !mine)) return bad(res, 'Property not found', 404);
  res.json({ property: p });
}));
app.post('/api/properties', auth, roles(...ADV), upload.array('images', 10), wrap(async (req, res) => {
  const { v, e } = build(req.body); if (e.length) return bad(res, 'Missing or invalid: ' + e.join(', '));
  const gate = await canPost(req.user); if (!gate.ok) return bad(res, gate.message, 402);
  const u = await one('SELECT * FROM users WHERE id = $1', [req.user.id]);
  const p = await insert('properties', { ...v, advertiser_id: u.id, posted_by: v.posted_by || (u.role === 'AGENT' ? 'AGENT' : 'OWNER'),
    contact_name: v.contact_name || u.full_name, contact_phone: v.contact_phone || u.phone, contact_email: v.contact_email || u.email,
    images: (req.files || []).map(f => '/uploads/' + f.filename), listing_status: (await getSettings()).require_listing_approval && u.role !== 'ADMIN' ? 'PENDING' : 'PUBLISHED' });
  res.status(201).json({ message: p.listing_status === 'PENDING' ? 'Submitted for admin approval' : 'Property published', property_id: p.id, listing_status: p.listing_status });
}));
app.get('/api/my/properties', auth, wrap(async (req, res) => res.json({ properties: await all('SELECT * FROM properties WHERE advertiser_id = $1 ORDER BY created_at DESC', [req.user.id]) })));
async function ownProperty(req, res) {
  const p = await one('SELECT * FROM properties WHERE id = $1', [req.params.id]);
  if (!p) { bad(res, 'Property not found', 404); return null; }
  if (p.advertiser_id !== req.user.id && req.user.role !== 'ADMIN') { bad(res, 'Not your listing', 403); return null; }
  return p;
}
app.patch('/api/properties/:id', auth, wrap(async (req, res) => {
  const p = await ownProperty(req, res); if (!p) return;
  const { v, e } = build(req.body, true); if (e.length) return bad(res, 'Invalid: ' + e.join(', '));
  const ls = String(req.body.listing_status || '').toUpperCase();
  if (ls) {
    if (req.user.role !== 'ADMIN') {
      if (!['ARCHIVED', 'PUBLISHED'].includes(ls) || ['PENDING', 'REJECTED'].includes(p.listing_status)) return bad(res, 'This listing is under admin review', 403);
      v.listing_status = ls === 'PUBLISHED' && (await getSettings()).require_listing_approval ? 'PENDING' : ls;
    } else if (LS.includes(ls)) v.listing_status = ls;
  }
  if (!Object.keys(v).length) return bad(res, 'No editable fields supplied');
  await update('properties', p.id, { ...v, updated_at: new Date() }); res.json({ message: 'Property updated' });
}));
app.delete('/api/properties/:id', auth, wrap(async (req, res) => {
  const p = await ownProperty(req, res); if (!p) return;
  await update('properties', p.id, { listing_status: 'ARCHIVED', updated_at: new Date() }); res.json({ message: 'Listing archived' });
}));

// ---------- listing photos: add more, remove, choose the cover (first photo) ----------
const MAX_IMAGES = 10;
const dropFiles = files => (files || []).forEach(f => fs.unlink(f.path, () => {}));
app.post('/api/properties/:id/images', auth, upload.array('images', MAX_IMAGES), wrap(async (req, res) => {
  const p = await ownProperty(req, res); if (!p) return dropFiles(req.files);
  const add = (req.files || []).map(f => '/uploads/' + f.filename);
  if (!add.length) return bad(res, 'Choose at least one image file (JPG, PNG, WEBP or GIF, max 5 MB each)');
  if (p.images.length + add.length > MAX_IMAGES) { dropFiles(req.files); return bad(res, `A listing can have at most ${MAX_IMAGES} photos (it has ${p.images.length})`); }
  const r = await one('UPDATE properties SET images = images || $1::text[], updated_at = now() WHERE id = $2 RETURNING images', [add, p.id]);
  res.status(201).json({ images: r.images, message: `${add.length} photo(s) added` });
}));
app.delete('/api/properties/:id/images', auth, wrap(async (req, res) => {
  const p = await ownProperty(req, res); if (!p) return;
  const url = String(req.body.url || ''); if (!p.images.includes(url)) return bad(res, 'Image not found on this listing', 404);
  const r = await one('UPDATE properties SET images = array_remove(images, $1::text), updated_at = now() WHERE id = $2 RETURNING images', [url, p.id]);
  if (url.startsWith('/uploads/')) fs.unlink(path.join(UPLOADS, path.basename(url)), () => {});
  res.json({ images: r.images, message: 'Photo removed' });
}));
app.patch('/api/properties/:id/images/cover', auth, wrap(async (req, res) => {
  const p = await ownProperty(req, res); if (!p) return;
  const url = String(req.body.url || ''); if (!p.images.includes(url)) return bad(res, 'Image not found on this listing', 404);
  const r = await one('UPDATE properties SET images = ARRAY[$1::text] || array_remove(images, $1::text), updated_at = now() WHERE id = $2 RETURNING images', [url, p.id]);
  res.json({ images: r.images, message: 'Cover photo changed' });
}));

// ---------- visitor message (no login) + enquiries & chat ----------
app.post('/api/properties/:id/inquiries', wrap(async (req, res) => {
  const { name, email, phone, message } = req.body;
  if (!name || !(email || phone) || !message) return bad(res, 'Name, a phone or email, and a message are required');
  if (!await one("SELECT 1 FROM properties WHERE id = $1 AND listing_status = 'PUBLISHED'", [req.params.id])) return bad(res, 'Property not found', 404);
  await insert('guest_inquiries', { property_id: req.params.id, name: String(name).slice(0, 120), email: email || null, phone: phone || null, message: String(message).slice(0, 2000) });
  res.status(201).json({ message: 'Message sent' });
}));
app.get('/api/my/guest-inquiries', auth, roles(...ADV), wrap(async (req, res) => res.json({ inquiries: await all(
  `SELECT g.id, g.name, g.email, g.phone, g.message, g.created_at AS "createdAt", json_build_object('title', p.title) AS property
   FROM guest_inquiries g JOIN properties p ON p.id = g.property_id WHERE p.advertiser_id = $1 ORDER BY g.created_at DESC LIMIT 200`, [req.user.id]) })));
app.post('/api/enquiries', auth, wrap(async (req, res) => {
  const { property_id } = req.body, text = String(req.body.message || '').trim().slice(0, 2000);
  if (req.user.role === 'ADMIN') return bad(res, 'Administrators monitor chats from the admin panel', 403);
  if (!valid(property_id) || !text) return bad(res, 'Property and message are required');
  const p = await one("SELECT id, advertiser_id FROM properties WHERE id = $1 AND listing_status = 'PUBLISHED'", [property_id]); if (!p) return bad(res, 'Property not found', 404);
  if (p.advertiser_id === req.user.id) return bad(res, 'You cannot enquire on your own listing');
  const out = await tx(async c => {
    const enq = await insert('enquiries', { property_id: p.id, client_id: req.user.id, advertiser_id: p.advertiser_id, initial_message: text }, c);
    const conv = (await c.query(`INSERT INTO conversations(property_id, enquiry_id, client_id, advertiser_id, last_message, last_at) VALUES($1,$2,$3,$4,$5,now())
      ON CONFLICT (property_id, client_id) DO UPDATE SET last_message = EXCLUDED.last_message, last_at = now() RETURNING id`, [p.id, enq.id, req.user.id, p.advertiser_id, text])).rows[0];
    await insert('messages', { conversation_id: conv.id, sender_id: req.user.id, body: text }, c);
    return { enquiry_id: enq.id, conversation_id: conv.id };
  });
  res.status(201).json(out);
}));
app.get('/api/conversations', auth, wrap(async (req, res) => res.json({ conversations: await all(
  `SELECT c.id, p.title AS property_title, c.last_message, c.last_at,
     CASE WHEN c.client_id = $1 THEN adv.full_name ELSE cl.full_name END AS other_name,
     (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND NOT m.read) AS unread
   FROM conversations c JOIN properties p ON p.id = c.property_id JOIN users cl ON cl.id = c.client_id JOIN users adv ON adv.id = c.advertiser_id
   WHERE c.client_id = $1 OR c.advertiser_id = $1 ORDER BY c.last_at DESC NULLS LAST`, [req.user.id]) })));
async function loadConv(req, res) {
  const c = await one(`SELECT c.*, p.title AS property_title, cl.full_name AS client_name, adv.full_name AS advertiser_name FROM conversations c
    JOIN properties p ON p.id = c.property_id JOIN users cl ON cl.id = c.client_id JOIN users adv ON adv.id = c.advertiser_id WHERE c.id = $1`, [req.params.id]);
  const isAdmin = req.user.role === 'ADMIN';
  if (!c || (!isAdmin && req.user.id !== c.client_id && req.user.id !== c.advertiser_id)) { bad(res, 'Conversation not found', 404); return null; }
  return { c, isAdmin };
}
app.get('/api/conversations/:id/messages', auth, wrap(async (req, res) => {
  const x = await loadConv(req, res); if (!x) return;
  if (!x.isAdmin) await q('UPDATE messages SET read = true WHERE conversation_id = $1 AND sender_id <> $2 AND NOT read', [x.c.id, req.user.id]);
  const messages = await all(`SELECT * FROM (SELECT id, sender_id AS sender, body, read, created_at AS "createdAt", seq FROM messages WHERE conversation_id = $1 ORDER BY seq DESC LIMIT 500) t ORDER BY seq`, [x.c.id]);
  res.json({ property_title: x.c.property_title, client_name: x.c.client_name, advertiser_name: x.c.advertiser_name,
    other_name: req.user.id === x.c.client_id ? x.c.advertiser_name : x.c.client_name, messages });
}));
app.post('/api/conversations/:id/messages', auth, wrap(async (req, res) => {
  const x = await loadConv(req, res); if (!x) return;
  if (x.isAdmin) return bad(res, 'Administrators have read-only access', 403);
  const body = String(req.body.message || '').trim().slice(0, 2000); if (!body) return bad(res, 'Message cannot be empty');
  const m = await tx(async c => { const r = await insert('messages', { conversation_id: x.c.id, sender_id: req.user.id, body }, c); await c.query('UPDATE conversations SET last_message = $1, last_at = now() WHERE id = $2', [body, x.c.id]); return r; });
  res.status(201).json({ message_id: m.id });
}));

// ---------- organizations ----------
app.post('/api/organizations', auth, roles('ORGANIZATION'), wrap(async (req, res) => {
  const { organization_name, registration_number, address, website } = req.body;
  if (!organization_name) return bad(res, 'Organization name is required');
  const o = await one(`INSERT INTO organizations(user_id, organization_name, registration_number, address, website) VALUES($1,$2,$3,$4,$5)
    ON CONFLICT (user_id) DO UPDATE SET organization_name = EXCLUDED.organization_name, registration_number = EXCLUDED.registration_number, address = EXCLUDED.address, website = EXCLUDED.website
    RETURNING *, (xmax = 0) AS inserted`, [req.user.id, organization_name, registration_number || null, address || null, website || null]);
  res.status(o.inserted ? 201 : 200).json({ organization: o, message: o.inserted ? 'Submitted for verification' : 'Profile updated' });
}));
app.get('/api/organizations/me', auth, roles('ORGANIZATION', 'ADMIN'), wrap(async (req, res) => res.json({ organization: await one('SELECT * FROM organizations WHERE user_id = $1', [req.user.id]) })));

// ---------- hotels, rooms, bookings ----------
app.get('/api/hotels', wrap(async (req, res) => {
  const f = new Filter().add("h.approval_status = 'APPROVED'"); if (req.query.location) f.add('h.location_text ILIKE ?', like(req.query.location));
  res.json({ hotels: await all(`SELECT h.*, m.price AS starting_price, m.currency FROM hotels h
    LEFT JOIN LATERAL (SELECT MIN(price_per_night) AS price, (array_agg(currency))[1] AS currency FROM rooms r WHERE r.hotel_id = h.id AND r.room_status = 'AVAILABLE') m ON true
    ${f.where} ORDER BY h.created_at DESC LIMIT 100`, f.a) });
}));
app.get('/api/hotels/:id', optionalAuth, wrap(async (req, res) => {
  const h = await one('SELECT * FROM hotels WHERE id = $1', [req.params.id]);
  const mine = req.user && h && (req.user.role === 'ADMIN' || h.owner_id === req.user.id);
  if (!h || (h.approval_status !== 'APPROVED' && !mine)) return bad(res, 'Hotel not found', 404);
  res.json({ hotel: h, rooms: await all(`SELECT * FROM rooms WHERE hotel_id = $1 ${mine ? '' : "AND room_status = 'AVAILABLE'"} ORDER BY created_at`, [h.id]) });
}));
app.post('/api/hotels', auth, roles('HOTEL', 'ADMIN'), upload.array('images', 6), wrap(async (req, res) => {
  const b = req.body; if (!b.hotel_name || !b.location_text) return bad(res, 'Hotel name and location are required');
  const h = await insert('hotels', { owner_id: req.user.id, hotel_name: b.hotel_name, description: b.description || null, location_text: b.location_text, phone: b.phone || null,
    images: (req.files || []).map(f => '/uploads/' + f.filename), approval_status: req.user.role === 'ADMIN' ? 'APPROVED' : 'PENDING' });
  res.status(201).json({ hotel_id: h.id, message: 'Hotel submitted for approval' });
}));
app.get('/api/my/hotels', auth, roles('HOTEL', 'ADMIN'), wrap(async (req, res) => res.json({ hotels: await all(
  `SELECT h.*, COALESCE((SELECT json_agg(to_jsonb(r) ORDER BY r.created_at) FROM rooms r WHERE r.hotel_id = h.id), '[]'::json) AS rooms
   FROM hotels h WHERE h.owner_id = $1 ORDER BY h.created_at DESC`, [req.user.id]) })));
app.post('/api/hotels/:id/rooms', auth, roles('HOTEL', 'ADMIN'), wrap(async (req, res) => {
  const h = await one('SELECT * FROM hotels WHERE id = $1', [req.params.id]), b = req.body;
  if (!h || (h.owner_id !== req.user.id && req.user.role !== 'ADMIN')) return bad(res, 'Not your hotel', 403);
  if (!b.room_name || !(+b.price_per_night > 0)) return bad(res, 'Room name and nightly price are required');
  const amenities = Array.isArray(b.amenities) ? b.amenities : String(b.amenities || '').split(',').map(s => s.trim()).filter(Boolean);
  const r = await insert('rooms', { hotel_id: h.id, room_name: b.room_name, description: b.description || null, capacity: Math.max(1, Math.trunc(+b.capacity) || 1),
    price_per_night: +b.price_per_night, currency: /^[A-Za-z]{3}$/.test(b.currency || '') ? b.currency.toUpperCase() : 'SLE', amenities });
  res.status(201).json({ room_id: r.id });
}));
app.patch('/api/rooms/:id', auth, roles('HOTEL', 'ADMIN'), wrap(async (req, res) => {
  const r = await one('SELECT r.*, h.owner_id FROM rooms r JOIN hotels h ON h.id = r.hotel_id WHERE r.id = $1', [req.params.id]);
  if (!r || (r.owner_id !== req.user.id && req.user.role !== 'ADMIN')) return bad(res, 'Not your room', 403);
  const b = req.body, set = {};
  if (['AVAILABLE', 'MAINTENANCE', 'INACTIVE'].includes(b.room_status)) set.room_status = b.room_status; if (+b.price_per_night > 0) set.price_per_night = +b.price_per_night;
  await update('rooms', r.id, set); res.json({ message: 'Room updated' });
}));
app.post('/api/hotel-bookings', auth, wrap(async (req, res) => {
  const { room_id, check_in, check_out, guest_count = 1 } = req.body, D = /^\d{4}-\d{2}-\d{2}$/;
  if (!valid(room_id) || !D.test(check_in) || !D.test(check_out) || isNaN(Date.parse(check_in)) || isNaN(Date.parse(check_out)) || check_out <= check_in || check_in < new Date().toISOString().slice(0, 10))
    return bad(res, 'Valid room and future check-in/check-out dates are required (check-out after check-in)');
  const room = await one(`SELECT r.*, h.owner_id, h.approval_status FROM rooms r JOIN hotels h ON h.id = r.hotel_id WHERE r.id = $1 AND r.room_status = 'AVAILABLE'`, [room_id]);
  if (!room || room.approval_status !== 'APPROVED') return bad(res, 'Room unavailable', 404);
  if (room.owner_id === req.user.id) return bad(res, 'You cannot book your own hotel');
  if (!(+guest_count >= 1) || +guest_count > room.capacity) return bad(res, `This room sleeps ${room.capacity} guests at most`);
  if (await one("SELECT 1 FROM bookings WHERE room_id = $1 AND booking_status IN ('PENDING','CONFIRMED') AND check_in < $3 AND check_out > $2", [room.id, check_in, check_out])) return bad(res, 'Room is already booked for these dates', 409);
  const total = Math.round((Date.parse(check_out) - Date.parse(check_in)) / DAY) * room.price_per_night;
  const b = await insert('bookings', { room_id: room.id, hotel_id: room.hotel_id, guest_id: req.user.id, check_in, check_out, guest_count: Math.trunc(+guest_count), total_amount: total, currency: room.currency });
  res.status(201).json({ booking_id: b.id, total_amount: total, currency: room.currency, status: 'PENDING' });
}));
const BOOK = `SELECT b.*, json_build_object('room_name', r.room_name) AS room,
  json_build_object('hotel_name', h.hotel_name, 'phone', h.phone, 'location_text', h.location_text) AS hotel,
  json_build_object('full_name', g.full_name, 'phone', g.phone, 'email', g.email) AS guest
  FROM bookings b JOIN rooms r ON r.id = b.room_id JOIN hotels h ON h.id = b.hotel_id JOIN users g ON g.id = b.guest_id`;
app.get('/api/my/bookings', auth, wrap(async (req, res) => res.json({ bookings: await all(`${BOOK} WHERE b.guest_id = $1 ORDER BY b.created_at DESC`, [req.user.id]) })));
app.get('/api/my/hotel-bookings', auth, roles('HOTEL', 'ADMIN'), wrap(async (req, res) => res.json({ bookings: await all(`${BOOK} WHERE h.owner_id = $1 ORDER BY b.created_at DESC`, [req.user.id]) })));
app.patch('/api/hotel-bookings/:id', auth, wrap(async (req, res) => {
  const b = await one('SELECT b.*, h.owner_id FROM bookings b JOIN hotels h ON h.id = b.hotel_id WHERE b.id = $1', [req.params.id]), st = req.body.status;
  if (!b) return bad(res, 'Booking not found', 404);
  const isGuest = b.guest_id === req.user.id, isHotel = b.owner_id === req.user.id || req.user.role === 'ADMIN';
  if (!isGuest && !isHotel) return bad(res, 'Not allowed', 403);
  if (!['CONFIRMED', 'CANCELLED', 'COMPLETED'].includes(st) || (!isHotel && st !== 'CANCELLED')) return bad(res, 'Status change not allowed');
  if (['CANCELLED', 'COMPLETED'].includes(b.booking_status)) return bad(res, 'This booking is already closed');
  await update('bookings', b.id, { booking_status: st }); res.json({ message: 'Booking ' + st.toLowerCase() });
}));

// ---------- subscriptions & payments (no double payment) ----------
const PERIOD_DAYS = { PER_POST: 90, MONTHLY: 30, YEARLY: 365 };
app.get('/api/subscription-plans', wrap(async (_q, res) => res.json({ plans: await all('SELECT * FROM plans WHERE is_active ORDER BY price') })));
app.post('/api/subscriptions', auth, roles(...ADV, 'HOTEL'), wrap(async (req, res) => {
  const plan = valid(req.body.plan_id) && await one('SELECT * FROM plans WHERE id = $1 AND is_active', [req.body.plan_id]);
  if (!plan) return bad(res, 'Subscription plan not found', 404);
  const unpaid = await one("SELECT id FROM subscriptions WHERE user_id = $1 AND plan_id = $2 AND status = 'PENDING_PAYMENT'", [req.user.id, plan.id]);
  if (unpaid) return res.json({ subscription_id: unpaid.id, existing: true, message: 'You already have an unpaid subscription for this plan. Complete that payment instead of subscribing again.' });
  const live = await all("SELECT end_date FROM subscriptions WHERE user_id = $1 AND plan_id = $2 AND status = 'ACTIVE' AND end_date > now() ORDER BY end_date DESC", [req.user.id, plan.id]);
  if (live.length) {
    if (plan.billing_period === 'PER_POST') {
      const u = await usage(req.user.id);
      if (u.used < u.allowance) return bad(res, 'You still have an unused listing on your paid plan. Post it before buying another.', 409);
    } else if ((live[0].end_date - Date.now()) / DAY > 7) {
      return bad(res, `This plan is already paid and active until ${live[0].end_date.toLocaleDateString('en-GB')}. You can renew within 7 days of expiry.`, 409);
    }
  }
  try { const s = await insert('subscriptions', { user_id: req.user.id, plan_id: plan.id }); res.status(201).json({ subscription_id: s.id, message: 'Subscription created; submit your payment details for verification' }); }
  catch (e) { if (e.code === '23505') return bad(res, 'You already have an unpaid subscription for this plan', 409); throw e; }
}));
app.get('/api/my/subscriptions', auth, wrap(async (req, res) => {
  const rows = await all(`SELECT s.*, to_jsonb(pl) AS plan,
      COALESCE((SELECT json_agg(to_jsonb(py) ORDER BY py.created_at DESC) FROM payments py WHERE py.subscription_id = s.id), '[]'::json) AS payments
    FROM subscriptions s JOIN plans pl ON pl.id = s.plan_id WHERE s.user_id = $1 ORDER BY s.created_at DESC`, [req.user.id]);
  const now = new Date();
  res.json({ subscriptions: rows.map(s => ({ ...s, effective_status: s.status === 'ACTIVE' ? (s.end_date < now ? 'EXPIRED' : s.start_date > now ? 'QUEUED' : 'ACTIVE') : s.status })) });
}));
app.post('/api/subscription-payments', auth, wrap(async (req, res) => {
  const { subscription_id, provider = 'MANUAL', reference } = req.body;
  const s = valid(subscription_id) && await one('SELECT s.*, pl.price FROM subscriptions s JOIN plans pl ON pl.id = s.plan_id WHERE s.id = $1 AND s.user_id = $2', [subscription_id, req.user.id]);
  if (!s) return bad(res, 'Subscription not found', 404);
  if (s.status !== 'PENDING_PAYMENT') return bad(res, s.status === 'ACTIVE' ? 'This subscription is already paid and active' : 'This subscription can no longer be paid', 409);
  if (!['MANUAL', 'MOBILE_MONEY', 'BANK_TRANSFER'].includes(provider)) return bad(res, 'Invalid payment method');
  const ref = String(reference || '').trim().slice(0, 160);
  if (provider !== 'MANUAL' && !ref) return bad(res, 'A payment reference (transaction ID) is required for this method');
  const open = await one('SELECT payment_status FROM payments WHERE subscription_id = $1 AND open', [s.id]);
  if (open) return bad(res, open.payment_status === 'PAID' ? 'This subscription is already paid' : 'A payment for this subscription is already awaiting verification. Please wait for the administrator.', 409);
  if (ref && await one('SELECT 1 FROM payments WHERE provider = $1 AND provider_reference = $2 AND open', [provider, ref])) return bad(res, 'This payment reference has already been used', 409);
  try { const p = await insert('payments', { subscription_id: s.id, user_id: req.user.id, amount: s.price, provider, provider_reference: ref || null }); res.status(201).json({ payment_id: p.id, status: 'PENDING', message: 'Payment recorded; an administrator will verify it' }); }
  catch (e) { if (e.code === '23505') return bad(res, 'A payment for this subscription (or this reference) is already recorded', 409); throw e; }
}));

// ---------- admin ----------
app.get('/api/admin/overview', ...adm, wrap(async (_q, res) => {
  const grp = async (t, c) => Object.fromEntries((await all(`SELECT ${c} AS k, count(*)::int AS n FROM ${t} GROUP BY ${c}`)).map(r => [r.k, r.n]));
  const cnt = async sql => (await one(sql)).n;
  res.json({ users: await grp('users', 'role'), properties: await grp('properties', 'listing_status'), bookings: await grp('bookings', 'booking_status'),
    pending_organizations: await cnt("SELECT count(*)::int AS n FROM organizations WHERE verification_status = 'PENDING'"), pending_hotels: await cnt("SELECT count(*)::int AS n FROM hotels WHERE approval_status = 'PENDING'"),
    pending_payments: await cnt("SELECT count(*)::int AS n FROM payments WHERE payment_status = 'PENDING'"), conversations: await cnt('SELECT count(*)::int AS n FROM conversations'),
    messages: await cnt('SELECT count(*)::int AS n FROM messages'), guest_inquiries: await cnt('SELECT count(*)::int AS n FROM guest_inquiries') });
}));
app.get('/api/admin/users', ...adm, wrap(async (_q, res) => res.json({ users: await all('SELECT id, full_name, email, phone, role, account_status, created_at FROM users ORDER BY created_at DESC LIMIT 500') })));
app.patch('/api/admin/users/:id', ...adm, wrap(async (req, res) => {
  const b = req.body, set = {};
  if (req.params.id === req.user.id && ((b.account_status && b.account_status !== 'ACTIVE') || (b.role && b.role !== 'ADMIN'))) return bad(res, 'You cannot suspend or demote yourself');
  if (['PENDING', 'ACTIVE', 'SUSPENDED'].includes(b.account_status)) set.account_status = b.account_status;
  if (['CLIENT', 'OWNER', 'AGENT', 'ORGANIZATION', 'HOTEL', 'ADMIN'].includes(b.role)) set.role = b.role;
  await update('users', req.params.id, set); audit(req, 'user.update', req.params.id, JSON.stringify(set)); res.json({ message: 'User updated' });
}));
app.delete('/api/admin/users/:id', ...adm, wrap(async (req, res) => {   // foreign keys cascade to listings, hotels, chats, subscriptions...
  if (req.params.id === req.user.id) return bad(res, 'You cannot delete yourself');
  await q('DELETE FROM users WHERE id = $1', [req.params.id]); audit(req, 'user.delete', req.params.id); res.json({ message: 'User and related data deleted' });
}));
app.get('/api/admin/properties', ...adm, wrap(async (req, res) => {
  const f = new Filter(); if (req.query.status) f.add('p.listing_status = ?', String(req.query.status));
  res.json({ properties: await all(`${PROP} ${f.where} ORDER BY p.created_at DESC LIMIT 300`, f.a) });
}));
app.patch('/api/admin/properties/:id', ...adm, wrap(async (req, res) => {
  if (!LS.includes(req.body.listing_status)) return bad(res, 'Invalid status');
  await update('properties', req.params.id, { listing_status: req.body.listing_status, updated_at: new Date() }); audit(req, 'property.status', req.params.id, req.body.listing_status); res.json({ message: 'Updated' });
}));
app.delete('/api/admin/properties/:id', ...adm, wrap(async (req, res) => { await q('DELETE FROM properties WHERE id = $1', [req.params.id]); audit(req, 'property.delete', req.params.id); res.json({ message: 'Deleted' }); }));
app.get('/api/admin/organizations', ...adm, wrap(async (_q, res) => res.json({ organizations: await all(
  `SELECT o.*, json_build_object('full_name', u.full_name, 'email', u.email, 'phone', u.phone) AS "user" FROM organizations o JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC`) })));
app.patch('/api/admin/organizations/:id/verify', ...adm, wrap(async (req, res) => {
  if (!['VERIFIED', 'REJECTED', 'PENDING'].includes(req.body.status)) return bad(res, 'Status must be VERIFIED, REJECTED or PENDING');
  await update('organizations', req.params.id, { verification_status: req.body.status }); audit(req, 'organization.verify', req.params.id, req.body.status); res.json({ message: 'Organization verification updated' });
}));
app.get('/api/admin/hotels', ...adm, wrap(async (_q, res) => res.json({ hotels: await all(
  `SELECT h.*, json_build_object('full_name', u.full_name, 'email', u.email) AS owner FROM hotels h JOIN users u ON u.id = h.owner_id ORDER BY h.created_at DESC`) })));
app.patch('/api/admin/hotels/:id', ...adm, wrap(async (req, res) => {
  if (!['APPROVED', 'REJECTED', 'PENDING'].includes(req.body.approval_status)) return bad(res, 'Invalid status');
  await update('hotels', req.params.id, { approval_status: req.body.approval_status }); audit(req, 'hotel.approval', req.params.id, req.body.approval_status); res.json({ message: 'Hotel updated' });
}));
app.get('/api/admin/plans', ...adm, wrap(async (_q, res) => res.json({ plans: await all('SELECT * FROM plans ORDER BY price') })));
app.post('/api/admin/subscription-plans', ...adm, wrap(async (req, res) => {
  const b = req.body; if (!b.plan_name || !PERIOD_DAYS[b.billing_period] || !(+b.price >= 0) || b.price === '') return bad(res, 'Plan name, billing period (PER_POST, MONTHLY, YEARLY) and price are required');
  const p = await insert('plans', { plan_name: b.plan_name, description: b.description || null, billing_period: b.billing_period, price: +b.price, currency: /^[A-Za-z]{3}$/.test(b.currency || '') ? b.currency.toUpperCase() : 'SLE', max_active_listings: Math.max(1, Math.trunc(+b.max_active_listings) || 10) });
  audit(req, 'plan.create', p.id); res.status(201).json({ plan_id: p.id });
}));
app.patch('/api/admin/plans/:id', ...adm, wrap(async (req, res) => {
  const b = req.body, set = {};
  if (typeof b.is_active === 'boolean') set.is_active = b.is_active; if (b.price !== undefined && b.price !== '' && +b.price >= 0) set.price = +b.price;
  if (+b.max_active_listings > 0) set.max_active_listings = Math.trunc(+b.max_active_listings);
  await update('plans', req.params.id, set); audit(req, 'plan.update', req.params.id, JSON.stringify(set)); res.json({ message: 'Plan updated' });
}));
app.get('/api/admin/payments', ...adm, wrap(async (_q, res) => res.json({ payments: await all(
  `SELECT py.id, py.amount, py.provider, py.provider_reference, py.payment_status,
     json_build_object('full_name', u.full_name, 'email', u.email) AS "user",
     json_build_object('plan', json_build_object('plan_name', pl.plan_name, 'billing_period', pl.billing_period)) AS subscription
   FROM payments py JOIN users u ON u.id = py.user_id JOIN subscriptions s ON s.id = py.subscription_id JOIN plans pl ON pl.id = s.plan_id
   ORDER BY py.created_at DESC LIMIT 300`) })));
app.patch('/api/admin/payments/:id/verify', ...adm, wrap(async (req, res) => {
  const st = req.body.status; if (!['PAID', 'FAILED'].includes(st)) return bad(res, 'Status must be PAID or FAILED');
  const out = await tx(async c => {   // row locks make double verification and double activation impossible
    const p = (await c.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [req.params.id])).rows[0];
    if (!p) return { code: 404, message: 'Payment not found' };
    if (p.payment_status !== 'PENDING') return { code: 409, message: 'This payment has already been processed' };
    await c.query('UPDATE payments SET payment_status = $1, open = $2, verified_by = $3, verified_at = now() WHERE id = $4', [st, st === 'PAID', req.user.id, p.id]);
    if (st === 'PAID') {
      const s = (await c.query('SELECT s.*, pl.billing_period FROM subscriptions s JOIN plans pl ON pl.id = s.plan_id WHERE s.id = $1 FOR UPDATE', [p.subscription_id])).rows[0];
      if (s.status !== 'ACTIVE') {
        const prev = s.billing_period === 'PER_POST' ? null : (await c.query("SELECT end_date FROM subscriptions WHERE user_id = $1 AND plan_id = $2 AND status = 'ACTIVE' AND end_date > now() AND id <> $3 ORDER BY end_date DESC LIMIT 1", [s.user_id, s.plan_id, s.id])).rows[0];
        const start = prev ? prev.end_date : new Date();   // a renewal starts when the current period ends, so no paid time is lost
        await c.query("UPDATE subscriptions SET status = 'ACTIVE', start_date = $1, end_date = $1::timestamptz + make_interval(days => $2::int) WHERE id = $3", [start, PERIOD_DAYS[s.billing_period] || 30, s.id]);
      }
    }
    return { ok: true };
  });
  if (!out.ok) return bad(res, out.message, out.code);
  audit(req, 'payment.verify', req.params.id, st); res.json({ message: 'Payment status updated' });
}));
app.get('/api/admin/conversations', ...adm, wrap(async (_q, res) => res.json({ conversations: await all(
  `SELECT c.id, c.last_message, c.last_at, json_build_object('title', p.title) AS property, json_build_object('full_name', cl.full_name) AS client, json_build_object('full_name', adv.full_name) AS advertiser
   FROM conversations c JOIN properties p ON p.id = c.property_id JOIN users cl ON cl.id = c.client_id JOIN users adv ON adv.id = c.advertiser_id ORDER BY c.last_at DESC NULLS LAST LIMIT 300`) })));
app.get('/api/admin/settings', ...adm, wrap(async (_q, res) => res.json({ settings: await getSettings() })));
app.put('/api/admin/settings', ...adm, wrap(async (req, res) => {
  const b = req.body, set = {};
  if (typeof b.site_name === 'string' && b.site_name.trim()) set.site_name = b.site_name.trim().slice(0, 60);
  if (typeof b.announcement === 'string') set.announcement = b.announcement.slice(0, 300);
  for (const k of ['allow_registration', 'require_listing_approval', 'enforce_subscriptions']) if (typeof b[k] === 'boolean') set[k] = b[k];
  await update('settings', 1, set); audit(req, 'settings.update', 'settings', JSON.stringify(set)); res.json({ settings: await getSettings() });
}));
app.get('/api/admin/audit', ...adm, wrap(async (_q, res) => res.json({ logs: await all(
  `SELECT a.id, a.action, a.target, a.detail, a.created_at AS "createdAt", json_build_object('full_name', u.full_name) AS actor FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC LIMIT 200`) })));

// ---------- serve built frontend (optional single-server deployment) ----------
const DIST = path.join(__dir, '..', '..', 'frontend', 'dist');
if (fs.existsSync(DIST)) { app.use(express.static(DIST)); app.get(/^\/(?!api|uploads).*/, (_q, res) => res.sendFile(path.join(DIST, 'index.html'))); }

app.use((err, _req, res, _next) => {
  if (err.code === '23505') return bad(res, 'An account or record with these details already exists', 409);
  if (err.code === '23P01') return bad(res, 'Room is already booked for these dates', 409);
  if (['22P02', '22003', '22007', '22001', '23502', '23503', '23514'].includes(err.code)) return bad(res, 'Invalid data');
  if (err.name === 'MulterError') return bad(res, 'Upload problem: ' + err.message);
  console.error(err); res.status(500).json({ message: 'Server error', detail: process.env.NODE_ENV === 'development' ? err.message : undefined });
});

// ---------- start: migrate, seed, listen ----------
try {
  if (process.env.AUTO_MIGRATE !== 'false') await q(fs.readFileSync(path.join(__dir, '..', '..', 'database', 'schema.sql'), 'utf8'));
  await q('INSERT INTO settings(id) VALUES (1) ON CONFLICT DO NOTHING');
} catch (e) { console.error('PostgreSQL setup failed:', e.message); process.exit(1); }
if ((await one('SELECT count(*)::int AS n FROM plans')).n === 0) {
  for (const p of [['Per Post', 'Pay for each advertised property (valid 90 days)', 'PER_POST', 100, 1], ['Monthly Advertiser', 'Monthly listing plan', 'MONTHLY', 500, 20], ['Annual Organization', 'Annual plan for agencies and organizations', 'YEARLY', 5000, 200]])
    await insert('plans', { plan_name: p[0], description: p[1], billing_period: p[2], price: p[3], max_active_listings: p[4] });
}
if (!await one("SELECT 1 FROM users WHERE role = 'ADMIN' LIMIT 1")) {
  const email = (process.env.ADMIN_EMAIL || 'admin@housinghub.sl').toLowerCase(), pw = process.env.ADMIN_PASSWORD || 'ChangeMe@12345';
  await insert('users', { full_name: 'Administrator', email, role: 'ADMIN', password_hash: await bcrypt.hash(pw, 12) });
  console.log(`Admin account created: ${email} (change the password after first login)`);
}
const port = Number(process.env.PORT || 5000);
app.listen(port, () => console.log(`HousingHub SL API running on http://localhost:${port} | PostgreSQL connected`));
