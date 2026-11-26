import 'dotenv/config';
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { q, pool } from './db.js';
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'database', 'schema.sql');
await q(fs.readFileSync(file, 'utf8')); console.log('Database schema is up to date.'); await pool.end();
