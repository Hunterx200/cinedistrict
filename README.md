# CineDistrict

A full-stack movie ticket booking app built with React, TypeScript, Three.js, and Express. You can browse movies across 7 languages, check showtimes, pick seats inside an interactive 3D cinema hall (or switch to a classic 2D seat map), order snacks, pay with a built-in digital wallet, and download a QR M-ticket.

Live seat locking runs over WebSockets (`ws`), so if two browser tabs open the same showtime, seats selected in one tab show up as held/booked in the other in real time.

## Screenshots

| Hero Spotlight | 3D Movie Carousel |
| :---: | :---: |
| ![Hero Spotlight](docs/screenshots/hero-spotlight.jpg) | ![3D Movie Carousel](docs/screenshots/3d-carousel.jpg) |

| Interactive 3D Cinema Hall | Checkout & Wallet (Light Mode) |
| :---: | :---: |
| ![3D Cinema Hall](docs/screenshots/3d-cinema-hall.jpg) | ![Checkout Light Mode](docs/screenshots/checkout-light.jpg) |

## What's inside

- **3D & 2D seat selection:** Orbit around a Three.js auditorium with camera presets (`Overview`, `From stage`, `Balcony`, `Bird's eye`, `My seat`, `Tour`), toggle house lights, watch the trailer playing on the 3D screen, or switch to the 2D grid with a "Best Seats" picker.
- **Showtimes & cinemas:** 6-day schedule with morning/afternoon/evening/night filters, price tier filters, format filters (`IMAX 2D`, `4DX`, `Dolby Atmos`, `2D`), and a 30-minute cutoff before showtime. Includes a dedicated Cinemas view by city.
- **Movie details & actor filmography:** Trailer hero, synopsis, audience reviews, watchlist, and clickable cast cards that pull the actor/actress's filmography and movie posters.
- **Checkout, snacks & digital wallet:** 5-minute seat-hold timer, pre-order snacks, promo codes (`DISTRICT20`, `FIRSTSHOW`, `BMS100`), UPI / Card / NetBanking / District Wallet / Split Pay, and instant QR M-tickets with PNG export.
- **Wallet passbook & refunds:** Top up your wallet balance in Profile & Settings, view transaction history, and get automatic refunds back to the wallet when cancelling eligible tickets.
- **Light & dark mode:** Toggle between dark mode and a high-contrast light mode (the 3D hall and trailer hero stay dark for viewing).

## Running locally

You need Node.js installed. No external API keys are required to run the app—it ships with a built-in catalog, demo OTP flow, and demo checkout.

```bash
git clone https://github.com/Hunterx200/cinedistrict.git
cd cinedistrict
npm install
npm run dev
```

`npm run dev` starts both the Express + WebSocket backend (`tsx watch server/index.ts`) and the Vite frontend (`vite`) together.

## Optional environment variables

If you want live TMDB catalog data, real email/SMS OTPs, or Postgres persistence, copy `.env.example` to `.env` and fill in what you need:

```bash
cp .env.example .env
```

- `VITE_TMDB_TOKEN` — TMDB Read Access Token for live movie catalog and cast credits
- `SMTP_USER`, `SMTP_PASS` — Gmail address and 16-char App Password for email OTPs
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` — Twilio credentials for SMS OTPs
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` — Razorpay keys (optional)
- `JWT_SECRET`, `QR_SECRET` — Secrets for auth tokens and QR ticket signing in production
- `CLIENT_URL` — Frontend origin for CORS in production
- `DATABASE_URL` — PostgreSQL connection string (Neon / Supabase / Render)

## Scripts

- `npm run dev` — Run backend and frontend in watch mode
- `npm run build` — Type-check and build the production bundle (`dist/`)
- `npm start` — Run the production server (`tsx server/index.ts`)
- `npm test` — Run `node server/verify.mjs`

## Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Three.js, Lucide icons
- **Backend:** Express 5, `ws`, `jsonwebtoken`, `bcryptjs`, `nodemailer`, `pg`, `helmet`, `express-rate-limit`

## Deploying

There's a `render.yaml` in the root for deploying the full-stack app to Render (`npm install && npm run build` -> `npm start`, health check at `/api/health`).
