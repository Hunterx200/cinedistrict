<div align="center">

# CineDistrict

**Full-Stack Movie Ticket Booking & Interactive 3D Cinema Hall**

[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Three.js](https://img.shields.io/badge/Three.js-3D_Hall-000000?style=flat-square&logo=three.js&logoColor=white)](https://threejs.org)
[![Express](https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com)
[![WebSockets](https://img.shields.io/badge/WebSockets-Live_Seats-10B981?style=flat-square)](https://github.com/websockets/ws)
[![License: MIT](https://img.shields.io/badge/License-MIT-F59E0B?style=flat-square)](LICENSE)

Browse movies across 7 languages, explore an interactive 3D cinema hall, lock seats in real time over WebSockets, pay with a built-in digital wallet, and download scannable QR M-tickets.

</div>

---

## Screenshots

| Hero Spotlight | 3D Movie Carousel |
| :---: | :---: |
| ![Hero Spotlight](docs/screenshots/hero-spotlight.jpg) | ![3D Movie Carousel](docs/screenshots/3d-carousel.jpg) |
| *Drag-to-spin 3D panoramic movie showcase* | *Curved 3D carousel with promo pass banner* |

| Interactive 3D Cinema Hall | Checkout & Digital Wallet (Light Mode) |
| :---: | :---: |
| ![3D Cinema Hall](docs/screenshots/3d-cinema-hall.jpg) | ![Checkout Light Mode](docs/screenshots/checkout-light.jpg) |
| *Orbit seats, switch camera angles & watch live screen trailer* | *UPI, Card, NetBanking, District Wallet & Split Pay* |

---

## How to Use the App (Step-by-Step)

1. **Discover Movies:**
   - Scroll the **3D Hero Spotlight** or **Now Showing** carousel, or use the top search bar (supports typing and voice search).
   - Filter by **Language** (`English`, `Hindi`, `Bengali`, `Tamil`, `Telugu`, `Kannada`, `Malayalam`), **Genre**, or **Format** (`IMAX 2D`, `4DX`, `Dolby Atmos`, `2D`).
   - Switch between **Dark Mode** and **Light Mode** anytime from the Moon/Sun button in the navbar.

2. **Watch Trailers & Explore Cast Filmography:**
   - Click any movie to open its detail page with a full-screen trailer hero, synopsis, and audience reviews.
   - Click any actor or actress under **Starring** to view their bio, **All Movies** filmography list, and **Hit Movies** poster grid.

3. **Pick a Showtime or Cinema:**
   - Click **Book Tickets** (or **Cinemas** in the navbar) to browse theatres in your city across a 6-day schedule.
   - Filter shows by time of day (`Morning`, `Afternoon`, `Evening`, `Night`) or price tier. Shows starting within 30 minutes are automatically closed.

4. **Select Seats in 3D or 2D:**
   - **3D Hall:** Drag to orbit the auditorium, switch camera views (`Overview`, `From stage`, `Balcony`, `Bird's eye`, `My seat`, `Tour`), toggle `House lights`, or click **Best seats** to auto-pick adjacent seats.
   - **2D Seat Map:** Switch to `2D Map` for a classic grid view (`Available`, `Selected`, `Sold`, plus wheelchair-accessible seats). Remove individual seats with `×` or `Clear all`.
   - **Live Sync:** Seat selections are broadcast over WebSockets so two open tabs cannot double-book the same seat.

5. **Add Snacks & Checkout:**
   - Pre-order popcorn, combos, or beverages during the 5-minute seat hold.
   - Apply a promo code (`DISTRICT20`, `FIRSTSHOW`, `BMS100`) in one click.
   - Pay using **UPI / GPay**, **Credit / Debit Card**, **NetBanking**, **District Wallet**, or **Split Pay** (Wallet + UPI/Card/NetBanking).

6. **QR M-Tickets, Wallet Passbook & Refunds:**
   - Download your **QR M-Ticket** as a PNG, verify its server signature using **Verify QR** in **My Tickets**, or cancel an eligible booking for an **automatic refund** back to your **District Digital Wallet**.
   - Click your profile name in the navbar to open **Profile & Settings** — top up your wallet (`UPI`, `Card`, `NetBanking`), inspect your **Passbook & Transactions**, and save your default city, language, and UPI ID.

---

## Run Locally (Beginner Friendly)

You only need **Node.js** (v18+ recommended). No API keys are required—the app works out of the box with its built-in catalog, demo OTP flow, and demo checkout.

```bash
# 1. Clone the repository
git clone https://github.com/Hunterx200/cinedistrict.git
cd cinedistrict

# 2. Install dependencies
npm install

# 3. Start both backend & frontend
npm run dev
```

Once running, open the local Vite URL printed in your terminal (usually `http://localhost:5173`).

### Demo Accounts (in the Password tab of Sign In)
- **Demo User (`Sanu`):** `demo@cinedistrict.in` / `demo123`
- **Admin Panel:** `admin@cinedistrict.in` / `admin123`

---

## Optional Environment Variables

If you want live TMDB catalog data, real Gmail/SMS OTPs, or PostgreSQL persistence, copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

| Variable | What it enables |
| --- | --- |
| `VITE_TMDB_TOKEN` | Live TMDB movie catalog & cast filmography |
| `SMTP_USER`, `SMTP_PASS` | Real Gmail OTP & booking confirmation emails |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Real SMS OTP delivery via Twilio |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | Optional Razorpay test/live keys |
| `JWT_SECRET`, `QR_SECRET` | Production secrets for auth JWTs & QR signatures |
| `CLIENT_URL` | Allowed frontend origin for CORS in production |
| `DATABASE_URL` | PostgreSQL connection string (Neon / Supabase / Render) |

---

## Scripts & Tech Stack

| Command | Description |
| --- | --- |
| `npm run dev` | Run Express + WebSocket API and Vite client together |
| `npm run build` | Type-check (`tsc -b`) and build `dist/` (`vite build`) |
| `npm start` | Start the production server (`tsx server/index.ts`) |
| `npm test` | Run API verification suite (`node server/verify.mjs`) |

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Three.js, Lucide Icons
- **Backend:** Express 5, `ws`, `jsonwebtoken`, `bcryptjs`, `nodemailer`, `pg`, `helmet`, `express-rate-limit`

---

## Deploy to Render

This repo includes [render.yaml](render.yaml) for full-stack deployment (frontend + Express + WebSockets together):
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Health Check:** `/api/health`

---

## License

Distributed under the MIT License. See [LICENSE](LICENSE) for more information.
