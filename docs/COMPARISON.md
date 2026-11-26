# Comparison: HousingHub SL source vs. earlier HomeFinder build, and the merged result

| Area | HousingHub SL (uploaded) | HomeFinder (earlier) | Merged project |
|---|---|---|---|
| Database | MySQL schema.sql | MongoDB | **PostgreSQL (`pg`), 15 tables with constraints, auto-migrated and seeded** |
| Frontend | React + Vite, 5 screens, hotel/messages placeholders | Plain JS, full admin/chat | **React + Vite, 12+ screens: search, detail, post, dashboard, inbox, hotels, bookings, hotel dashboard, plans, admin** |
| Property fields | office/other, payment period, deposit, coordinates, availability vs listing status | owner/agent posting, contact + owner phone | **All of both** |
| Price terms | Defaulted to NEGOTIABLE | Required | **Required, NEGOTIABLE or FINAL** |
| Images | URLs only | Uploads | **Uploads (up to 10)** |
| Contact | Enquiry requires login | Public contact + no-login message | **Both: direct contact details, quick message, signed-in chat** |
| Chat | API only | Inbox UI | **Inbox UI + unread counts, reuse conversation per client/property** |
| Admin | Overview, org verify, plans, payments (API only) | Users, listings, chats, settings | **Single admin panel with all of these + hotels, audit log; first admin auto-created** |
| Organizations | Profile + verification | none | **Adopted, verified badge on listings** |
| Hotels | APIs only | none | **APIs + hotel directory, room booking, hotel dashboard, booking management** |
| Subscriptions | Plans, payments, no enforcement | none | **Adopted + optional enforcement of listing allowance** |
| Account status | pending/active/suspended | active flag | **pending/active/suspended, checked on every request** |
| Security | helmet, cors, bcrypt, JWT | bcrypt, JWT | **+ rate limiting, DB-checked sessions, upload limits** |

## Fixes and deliberate changes
- Frontend `build` script was `vite` (no build); now `vite build`. API URL is no longer hard-coded: Vite proxy in dev, same-origin in production.
- JWT role was trusted until expiry; the DB is now checked per request so suspensions and role changes apply immediately.
- Subscription validity now starts when the payment is verified (previously at creation); per-post validity is 90 days (the original used 10 years). Change `PERIOD_DAYS` in `backend/src/server.js` if you disagree.
- First administrator no longer needs a database edit.
- PostgreSQL specifics: UUID keys, relational integrity with cascades, and database-level guards (partial unique indexes against double payment, an exclusion constraint against overlapping hotel bookings, row locks when an admin verifies a payment).

## Not changed from your design
Roles, enums, business rules, plan seeds (100 / 500 / 5000 SLE), SLE default currency and Sierra Leone positioning.
