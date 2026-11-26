import pg from 'pg';
pg.types.setTypeParser(1700, v => parseFloat(v));   // numeric -> number
pg.types.setTypeParser(20, v => parseInt(v, 10));   // bigint/count -> number
pg.types.setTypeParser(1082, v => v);               // date stays 'YYYY-MM-DD'
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgresql://housinghub:housinghub_dev_password@127.0.0.1:5432/housinghub_sl',
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined, max: 10 });
export const q = (text, params = []) => pool.query(text, params);
export const all = async (text, params) => (await q(text, params)).rows;
export const one = async (text, params) => (await q(text, params)).rows[0] || null;
// INSERT/UPDATE helpers: table and column names always come from code, never from user input
export async function insert(table, obj, db = pool) {
  const k = Object.keys(obj);
  return (await db.query(`INSERT INTO ${table}(${k.join(',')}) VALUES(${k.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING *`, k.map(x => (obj[x] === undefined ? null : obj[x])))).rows[0];
}
export async function update(table, id, obj, db = pool) {
  const k = Object.keys(obj); if (!k.length) return;
  await db.query(`UPDATE ${table} SET ${k.map((x, i) => `${x}=$${i + 1}`).join(',')} WHERE id=$${k.length + 1}`, [...k.map(x => obj[x]), id]);
}
export async function tx(fn) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}
