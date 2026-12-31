import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { THEATRES } from '../src/data/theatres';
import { restoreDatabaseFromPostgres } from './pgSync';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

await restoreDatabaseFromPostgres();

const DB_PATH = path.join(DATA_DIR, 'cinedistrict.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS watchlist (
    user_id TEXT NOT NULL,
    movie_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, movie_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    movie_id TEXT NOT NULL,
    user_id TEXT,
    author TEXT NOT NULL,
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS seat_locks (
    show_key TEXT NOT NULL,
    seat_id TEXT NOT NULL,
    holder_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (show_key, seat_id)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    booking_id TEXT PRIMARY KEY,
    user_id TEXT,
    movie_id TEXT NOT NULL,
    movie_title TEXT NOT NULL,
    movie_language TEXT NOT NULL,
    movie_certification TEXT NOT NULL,
    theatre_id TEXT NOT NULL,
    theatre_name TEXT NOT NULL,
    theatre_city TEXT NOT NULL,
    show_key TEXT NOT NULL,
    show_time TEXT NOT NULL,
    show_format TEXT NOT NULL,
    date_label TEXT NOT NULL,
    seats_json TEXT NOT NULL,
    snacks_json TEXT NOT NULL,
    ticket_total INTEGER NOT NULL,
    convenience_fee INTEGER NOT NULL,
    snacks_total INTEGER NOT NULL,
    discount_amount INTEGER NOT NULL DEFAULT 0,
    promo_code TEXT,
    total_amount INTEGER NOT NULL,
    payment_method TEXT NOT NULL,
    qr_signature TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'CONFIRMED',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_movies (
    id TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS live_catalog_cache (
    cache_key TEXT PRIMARY KEY,
    payload_json TEXT NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS otp_codes (
    identifier TEXT NOT NULL,
    channel TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (identifier, channel)
  );

  CREATE TABLE IF NOT EXISTS theatres (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    chain TEXT NOT NULL,
    city TEXT NOT NULL,
    area TEXT NOT NULL,
    distance_km REAL NOT NULL,
    amenities_json TEXT NOT NULL,
    cancellation_available INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS movie_interests (
    movie_id TEXT NOT NULL,
    user_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (movie_id, user_key)
  );
`);

// Safely add phone & profile preference columns for existing databases
try {
  db.exec('ALTER TABLE users ADD COLUMN phone TEXT');
} catch {
  // column already exists
}
try {
  db.exec('ALTER TABLE users ADD COLUMN preferred_city TEXT');
} catch {
  // column already exists
}
try {
  db.exec('ALTER TABLE users ADD COLUMN preferred_language TEXT');
} catch {
  // column already exists
}
try {
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL');
} catch {
  // index already exists
}

// Seed demo admin & standard user if users table is empty
const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
if (userCount.count === 0) {
  const now = new Date().toISOString();
  const insertUser = db.prepare(
    'INSERT INTO users (id, name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  insertUser.run(
    'usr-admin-1',
    'CineDistrict Admin',
    'admin@cinedistrict.in',
    bcrypt.hashSync('admin123', 10),
    'admin',
    now
  );
  insertUser.run(
    'usr-demo-1',
    'Sanu',
    'demo@cinedistrict.in',
    bcrypt.hashSync('demo123', 10),
    'user',
    now
  );
}

// Rename legacy seeded demo user from Aarav Sen to Sanu on existing DBs
db.prepare("UPDATE users SET name = 'Sanu' WHERE id = 'usr-demo-1' AND name = 'Aarav Sen'").run();

// Seed initial community reviews if empty
const reviewCount = db.prepare('SELECT COUNT(*) as count FROM reviews').get() as { count: number };
if (reviewCount.count === 0) {
  const now = new Date().toISOString();
  const insertReview = db.prepare(
    'INSERT INTO reviews (id, movie_id, user_id, author, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insertReview.run(
    'rev-seed-1',
    'hin-0',
    null,
    'Ananya Roy',
    10,
    'Visuals and background score feel truly monumental in IMAX 2D.',
    now
  );
  insertReview.run(
    'rev-seed-2',
    'ben-0',
    null,
    'Sourav Chatterjee',
    9,
    'Gripping cat-and-mouse thriller with powerhouse performances.',
    now
  );
}

// Seed theatres from static catalog if theatres table is empty
const theatreCount = db.prepare('SELECT COUNT(*) as count FROM theatres').get() as { count: number };
if (theatreCount.count === 0) {
  const now = new Date().toISOString();
  const insertTheatre = db.prepare(
    `INSERT INTO theatres (id, name, chain, city, area, distance_km, amenities_json, cancellation_available, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const t of THEATRES) {
    insertTheatre.run(
      t.id,
      t.name,
      t.chain,
      t.city,
      t.area,
      t.distanceKm,
      JSON.stringify(t.amenities),
      t.cancellationAvailable ? 1 : 0,
      now
    );
  }
}

export function cleanExpiredLocks() {
  db.prepare('DELETE FROM seat_locks WHERE expires_at <= ?').run(Date.now());
}
