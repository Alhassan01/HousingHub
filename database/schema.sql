-- HousingHub SL — PostgreSQL schema (idempotent; safe to run repeatedly)
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;   -- needed to forbid overlapping hotel bookings at database level

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL, email text NOT NULL, password_hash text NOT NULL, phone text,
  role text NOT NULL DEFAULT 'CLIENT' CHECK (role IN ('CLIENT','OWNER','AGENT','ORGANIZATION','HOTEL','ADMIN')),
  account_status text NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('PENDING','ACTIVE','SUSPENDED')),
  last_login timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS users_email_uq ON users (lower(email));

CREATE TABLE IF NOT EXISTS organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  organization_name text NOT NULL, registration_number text, address text, website text,
  verification_status text NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING','VERIFIED','REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advertiser_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL, description text,
  property_type text NOT NULL CHECK (property_type IN ('HOUSE','APARTMENT','SHOP','OFFICE','WAREHOUSE','LAND','OTHER')),
  transaction_type text NOT NULL CHECK (transaction_type IN ('SALE','RENT','LEASE')),
  price numeric(14,2) NOT NULL CHECK (price > 0), currency text NOT NULL DEFAULT 'SLE',
  price_status text NOT NULL CHECK (price_status IN ('NEGOTIABLE','FINAL')),
  payment_period text CHECK (payment_period IN ('DAILY','WEEKLY','MONTHLY','YEARLY','ONCE')),
  deposit_amount numeric(14,2), location_text text NOT NULL, latitude double precision, longitude double precision,
  bedrooms int, bathrooms int, area_sqm numeric(12,2),
  availability_status text NOT NULL DEFAULT 'AVAILABLE' CHECK (availability_status IN ('AVAILABLE','RESERVED','RENTED','SOLD','LEASED','UNAVAILABLE')),
  listing_status text NOT NULL DEFAULT 'PENDING' CHECK (listing_status IN ('DRAFT','PENDING','PUBLISHED','ARCHIVED','REJECTED')),
  images text[] NOT NULL DEFAULT '{}', posted_by text CHECK (posted_by IN ('OWNER','AGENT')),
  contact_name text, contact_phone text, contact_email text, owner_phone text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS properties_search_ix ON properties (listing_status, availability_status, property_type, transaction_type);
CREATE INDEX IF NOT EXISTS properties_price_ix ON properties (price);
CREATE INDEX IF NOT EXISTS properties_adv_ix ON properties (advertiser_id);

CREATE TABLE IF NOT EXISTS guest_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  name text, email text, phone text, message text, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS enquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  advertiser_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  initial_message text, status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  enquiry_id uuid REFERENCES enquiries(id) ON DELETE SET NULL,
  client_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  advertiser_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message text, last_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, client_id));
CREATE INDEX IF NOT EXISTS conversations_adv_ix ON conversations (advertiser_id);

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seq bigserial,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body text NOT NULL, read boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS messages_conv_ix ON messages (conversation_id, seq);

CREATE TABLE IF NOT EXISTS hotels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hotel_name text NOT NULL, description text, location_text text NOT NULL, phone text, images text[] NOT NULL DEFAULT '{}',
  approval_status text NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING','APPROVED','REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  room_name text NOT NULL, description text, capacity int NOT NULL DEFAULT 1 CHECK (capacity >= 1),
  price_per_night numeric(12,2) NOT NULL CHECK (price_per_night > 0), currency text NOT NULL DEFAULT 'SLE', amenities text[] NOT NULL DEFAULT '{}',
  room_status text NOT NULL DEFAULT 'AVAILABLE' CHECK (room_status IN ('AVAILABLE','MAINTENANCE','INACTIVE')),
  created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  hotel_id uuid NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  guest_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  check_in date NOT NULL, check_out date NOT NULL, guest_count int NOT NULL DEFAULT 1,
  total_amount numeric(14,2), currency text,
  booking_status text NOT NULL DEFAULT 'PENDING' CHECK (booking_status IN ('PENDING','CONFIRMED','CANCELLED','COMPLETED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (check_out > check_in),
  -- the database itself refuses two active bookings that overlap on the same room (no race conditions)
  CONSTRAINT bookings_no_overlap EXCLUDE USING gist (room_id WITH =, daterange(check_in, check_out) WITH &&) WHERE (booking_status IN ('PENDING','CONFIRMED')));
CREATE INDEX IF NOT EXISTS bookings_guest_ix ON bookings (guest_id);
CREATE INDEX IF NOT EXISTS bookings_hotel_ix ON bookings (hotel_id);

CREATE TABLE IF NOT EXISTS plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_name text NOT NULL, description text, billing_period text NOT NULL CHECK (billing_period IN ('PER_POST','MONTHLY','YEARLY')),
  price numeric(12,2) NOT NULL CHECK (price >= 0), currency text NOT NULL DEFAULT 'SLE',
  max_active_listings int NOT NULL DEFAULT 10, is_active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES plans(id),
  start_date timestamptz, end_date timestamptz,
  status text NOT NULL DEFAULT 'PENDING_PAYMENT' CHECK (status IN ('PENDING_PAYMENT','ACTIVE','EXPIRED','CANCELLED')),
  created_at timestamptz NOT NULL DEFAULT now());
-- no double payment: only one unpaid subscription per user and plan
CREATE UNIQUE INDEX IF NOT EXISTS one_unpaid_subscription ON subscriptions (user_id, plan_id) WHERE status = 'PENDING_PAYMENT';

CREATE TABLE IF NOT EXISTS payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL, provider text NOT NULL DEFAULT 'MANUAL' CHECK (provider IN ('MANUAL','MOBILE_MONEY','BANK_TRANSFER')),
  provider_reference text, payment_status text NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING','PAID','FAILED')),
  open boolean NOT NULL DEFAULT true,
  verified_by uuid REFERENCES users(id) ON DELETE SET NULL, verified_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
-- no double payment: one pending/paid payment per subscription, and a transaction reference can be used once
CREATE UNIQUE INDEX IF NOT EXISTS one_open_payment ON payments (subscription_id) WHERE open;
CREATE UNIQUE INDEX IF NOT EXISTS unique_open_reference ON payments (provider, provider_reference) WHERE open AND provider_reference IS NOT NULL;

CREATE TABLE IF NOT EXISTS settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_name text NOT NULL DEFAULT 'HousingHub SL', announcement text NOT NULL DEFAULT '',
  allow_registration boolean NOT NULL DEFAULT true, require_listing_approval boolean NOT NULL DEFAULT false, enforce_subscriptions boolean NOT NULL DEFAULT false);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES users(id) ON DELETE SET NULL, action text, target text, detail text, created_at timestamptz NOT NULL DEFAULT now());
