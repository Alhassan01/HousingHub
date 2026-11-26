# HousingHub SL — Software Requirements Specification (merged, v2.0)

**System:** responsive web marketplace for property sale/rent/lease plus hotel room booking. **Market:** Sierra Leone (default currency SLE, USD supported). **Database:** PostgreSQL.
The platform is an intermediary: property agreements and payments are concluded directly between the parties unless an escrow/payment module is added later.

## 1. Roles
| Role | Responsibilities |
|---|---|
| Visitor | Browse listings and approved hotels; send a quick message to an advertiser without an account |
| Client | Chat with advertisers, book hotel rooms |
| Owner | Advertise houses, apartments, shops, offices, warehouses, land (directly) |
| Agent | Advertise on behalf of owners; may expose the owner's number for direct contact |
| Organization | Company profile (verified by admin), advertises listings |
| Hotel provider | Hotel profile, rooms, rates, booking management |
| Administrator | Monitors the system; manages users, listings, organizations, hotels, plans, payments, settings; read-only chat monitoring; audit log |

## 2. Functional requirements
- **FR-01 Accounts:** register as client/owner/agent/organization/hotel (admin cannot self-register); email + password (8+ chars, hashed); account status ACTIVE/PENDING/SUSPENDED; suspended users are locked out immediately; login rate limiting; password change.
- **FR-02 Profiles:** organizations submit name, registration number, address, website; admin verifies/rejects; verified badge shown on listings.
- **FR-03 Listings:** create/edit/archive; types house, apartment, shop, office, warehouse, land, other; transactions sale, rent, lease; title, description, price, currency, **mandatory price terms NEGOTIABLE or FINAL**, payment period (required for rent/lease), deposit, location, coordinates, bedrooms, bathrooms, area, up to 10 uploaded photos (previewed before upload; poster can later add more, remove, or change the cover; clients browse them in a gallery with arrows, thumbnails, swipe and full-screen view), posted-by owner/agent, contact name/phone/email, optional owner phone. Availability (available, reserved, rented, sold, leased, unavailable) is separate from review status (draft, pending, published, archived, rejected).
- **FR-04 Search:** keyword, location, type, transaction, min/max price, bedrooms, negotiable/final, sort (newest, price), pagination.
- **FR-05 Contact:** poster contact details shown on every listing (call/email directly, with or without agent); no-login quick message; signed-in chat creating enquiry + conversation; inbox with unread counts and 4-second refresh; only participants read/write; admin read-only.
- **FR-06 Hotels:** providers submit hotels (admin approval), add rooms (capacity, price/night, amenities, status); clients book with dates and guests; invalid dates, over-capacity and overlapping pending/confirmed bookings are rejected; hotel confirms/cancels/completes; guests may cancel.
- **FR-07 Subscriptions:** admin-defined plans (per post, monthly, yearly) with price and listing allowance; advertisers subscribe and submit payment references; admin verifies payments, which activates the subscription (validity starts at verification: per-post 90 days, monthly 30, yearly 365). Optional setting **Require an active subscription to advertise** enforces the listing allowance. **No double payment:** one unpaid subscription per user and plan; a plan that is already paid and active cannot be bought again (renewal opens 7 days before expiry and starts when the current period ends); only one pending or paid payment per subscription; a transaction reference can be used once; mobile-money and bank transfers require a reference; admin verification is idempotent (a processed payment cannot be verified or extended again).
- **FR-08 Administration:** overview counts and attention queue; user role/status change and deletion with related data; listing moderation; organization verification; hotel approval; plan management; payment verification; chat monitoring; settings (site name, announcement banner, registration open/closed, listing approval, subscription enforcement); audit log of admin actions.

## 3. Business rules
1. Every listing has an advertiser, type, transaction, price, currency, price terms and location.
2. Only PUBLISHED + AVAILABLE listings appear in public search.
3. Enquiries go to the advertiser of that listing; clients cannot enquire on their own listing.
4. Hotel check-out must be after check-in; a room cannot have overlapping pending/confirmed bookings.
5. Subscription fees and allowances are configured by the admin, not hard-coded.
6. Listings under admin review (pending/rejected) cannot be republished by the advertiser.

## 4. Non-functional requirements
Mobile-first UI; password hashing, JWT, role checks, input validation, helmet, rate limiting, HTTPS in production; indexed filters and pagination; image-only uploads (5 MB); environment-based configuration; admin actions audited; regular PostgreSQL backups (pg_dump or managed snapshots).

## 5. Data model (PostgreSQL tables)
Tables (see `database/schema.sql`): users · organizations · properties · guest_inquiries · enquiries · conversations · messages · hotels · rooms · bookings · plans · subscriptions · payments · settings · audit_logs. UUID primary keys, foreign keys with cascading deletes, CHECK constraints for every status/enum, partial unique indexes for the no-double-payment rules, and an exclusion constraint that makes overlapping hotel bookings impossible even under concurrent requests.

## 6. Acceptance tests
1. A visitor searches and opens a published property without signing in.
2. An owner publishes a property; saving fails if price terms are missing.
3. A client chats; the advertiser sees and replies in the inbox; a third user cannot read it.
4. An advertiser cannot edit another advertiser's listing.
5. Admin verifies an organization, approves a hotel, creates a plan and verifies a payment (subscription becomes active).
6. A hotel provider adds rooms; a client books; an overlapping booking is rejected; the hotel confirms.
7. A suspended user is rejected on the next request.
8. Paying twice for the same plan is rejected (second subscribe, second payment submission, reused reference, re-verifying a paid payment).
9. With approval required, a new listing stays hidden until admin publishes it.

## 7. Known limits / production work
Live payment gateway + webhooks; WebSocket chat and push/email/SMS notifications; email/phone verification and password reset; cloud image storage; automated tests, CI, backups, security and legal review (property, consumer, privacy, tax, payments).
