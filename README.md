# HousingHub SL — Property Marketplace & Hotel Booking (PostgreSQL edition)

Rent, lease or buy houses, apartments, shops, offices, warehouses and land; direct contact and chat with owners/agents; hotel room booking; advertiser plans; full admin panel.

**Stack:** Node.js 18+, Express, **PostgreSQL 13+** (`pg`), JWT, bcrypt · React + Vite · API prefix `/api` (port 5000)

## Database with Docker (recommended)
From the project root (Docker Desktop must be running):
```bash
docker compose up -d                 # starts PostgreSQL 16 in a container named housinghub-db
docker compose ps                    # wait until STATUS shows (healthy)
docker exec -it housinghub-db psql -U housinghub -d housinghub_sl -c "\dt"   # list tables (after the backend has started once)
```
`backend/.env.example` already contains the matching `DATABASE_URL`. Data survives restarts in the `pgdata` volume; `docker compose down -v` deletes it. If port 5432 is busy, change the mapping in `docker-compose.yml` (e.g. `5433:5432`) and the port in `DATABASE_URL`.

## Setup
1. Install Node.js LTS and PostgreSQL 13 or newer (or use a hosted database such as Neon, Supabase or Render).
2. Database: use the Docker command above, or create it yourself with `createdb housinghub_sl`.
   Without Docker, the database user needs permission to create the `pgcrypto` and `btree_gist` extensions (superuser, or ask your host to enable them — both are standard).
3. Backend
   ```bash
   cd backend
   copy .env.example .env        # Windows (use cp on Linux/macOS)
   npm install
   npm run dev
   ```
   Edit `.env`: set `DATABASE_URL`, a long random `JWT_SECRET`, and `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Use `DATABASE_SSL=true` for hosted databases that require SSL.
   On start the server applies `database/schema.sql` (safe to repeat), seeds the settings row, three starter plans and the first admin. To apply the schema yourself: `npm run db:init` or `psql -d housinghub_sl -f database/schema.sql` (then set `AUTO_MIGRATE=false`).
4. Frontend (second terminal)
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open http://localhost:5173 (Vite proxies `/api` and `/uploads` to port 5000).
5. Sign in as the admin with the credentials from `.env`, then **Admin → Settings → Change my password**.

## Single-server production build
`cd frontend && npm run build` — the backend then serves `frontend/dist` itself. Use HTTPS, a strong `JWT_SECRET`, a managed PostgreSQL with backups, and move `backend/uploads` to object storage (S3/Cloudinary) before heavy use.

## Documents
`docs/REQUIREMENTS.md` (full SRS) · `docs/COMPARISON.md` (what was merged from the HousingHub SL source) · `database/schema.sql` (full schema)
"# housinghub-sl" 
"# housinghub-sl" 
