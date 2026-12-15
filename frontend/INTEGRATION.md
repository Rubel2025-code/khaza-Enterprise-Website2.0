# Frontend ↔ API integration

The website talks to the Django API through **one setting**: `VITE_API_BASE_URL`.
It is never written in the source code, and local development and production use different values.

| | Local development | Production (Render) |
|---|---|---|
| Frontend | `http://localhost:5173` (`npm run dev`) | `https://www.khazaenterprise.com` |
| API | `http://localhost:8000` (`python manage.py runserver`) | `https://api.khazaenterprise.com` |
| `VITE_API_BASE_URL` | `http://localhost:8000/api` — from `frontend/.env.development` (committed) | `https://api.khazaenterprise.com/api` — set in the **Render dashboard** (not in git) |

`VITE_*` values are baked into the site **when it is built**, so changing one on Render needs a new deploy.

## Safety rails (so the live site cannot be broken by accident)
- **A production build refuses to run** unless `VITE_API_BASE_URL` is set, uses `https://`, and does not point at localhost. A failed build leaves the previous Render deploy live.
- `.env.development` is read **only** by `npm run dev`; a production build never sees it.
- If a bad value ever reaches the browser, visitors see a clear "temporarily unavailable" screen instead of a blank page (developers see the exact problem).
- Do all of this work on a git branch (e.g. `phase9-integration`). Render deploys the branch it is configured to watch (normally `main`), so nothing goes live until you merge. **Do not merge before the API is live** (Phase 11).

## Local development
1. Backend (terminal 1, in `backend/`): activate the virtualenv, then `python manage.py runserver`. Check <http://localhost:8000/api/health/>.
2. Frontend (terminal 2, in `frontend/`): `npm install`, then `npm run dev`.
3. Open **<http://localhost:5173>** — use `localhost`, not `127.0.0.1`.
   *Why:* the login session uses a `SameSite=Lax` cookie. `localhost:5173` → `localhost:8000` counts as the same site; `localhost` → `127.0.0.1` does not, and login would silently fail to persist.
4. `python manage.py createsuperuser` makes an administrator. Signing in as one opens `/admin`; customers who register go to the site and can open **My Account**.

The backend's `.env` must allow the dev origin: `CORS_ALLOWED_ORIGINS=http://localhost:5173` (already the default in `backend/.env.example`).

## Tests
```powershell
npm install -D vitest jsdom @testing-library/react @testing-library/dom   # once; then commit package.json + package-lock.json
npm test
```
Tests are excluded from `npm run build`, so they can never break a deploy. To prove a production build would pass on your machine (PowerShell):
```powershell
$env:VITE_API_BASE_URL = "https://api.khazaenterprise.com/api"; npm run build
```

## Production setup (done in Phase 11, once the API is deployed)
1. **API domain.** In Render, open the backend *Web Service* → Settings → Custom Domains → add `api.khazaenterprise.com`. Render shows a target hostname (`<something>.onrender.com`).
2. **Namecheap DNS.** Domain List → Manage → *Advanced DNS* → *Add New Record*: type `CNAME`, Host `api`, Value = the target Render showed. Leave your existing `www` and `@` records alone. Wait for DNS and for Render to issue the certificate.
   The API on a subdomain of the same registered domain is deliberate: it keeps the login cookie "same-site" so it works in every browser.
3. **Backend environment (Render, backend service):**
   `DJANGO_ALLOWED_HOSTS=api.khazaenterprise.com`, `CORS_ALLOWED_ORIGINS=https://www.khazaenterprise.com`, `CSRF_TRUSTED_ORIGINS=https://www.khazaenterprise.com`, `JWT_REFRESH_COOKIE_SAMESITE=Lax`. (If visitors can also open `https://khazaenterprise.com` without `www`, redirect it to `www` or add it to the two origin lists.)
4. **Frontend environment (Render, static site → Environment):** `VITE_API_BASE_URL=https://api.khazaenterprise.com/api`, then redeploy.
5. **Single-page routing.** On the static site add a rewrite rule `/*` → `/index.html` (Render → Redirects/Rewrites). If `https://www.khazaenterprise.com/about` already opens when typed directly or refreshed, the rule exists. Pages such as `/account` and `/admin` need it too.

## Public pages and where their data comes from
| Page | Data | Notes |
|---|---|---|
| Catalogue (`/rent`) | `GET /vehicles/` | Search, category, gearbox, fuel and date-availability are applied **by the API** and recorded in the address bar (`/rent?category=SUV&start_date=…`), so a filtered list can be shared. Cards show a "Currently unavailable" badge when an administrator switched a vehicle off. |
| Vehicle details (modal) | `GET /vehicles/<slug>/` | Opens instantly from the card data; the description and features load a moment later. |
| Home "Book Your Ride" | none (navigates) | "Search Cars" opens the catalogue with the entered dates applied. Pick-up and drop-off details travel in the address (`pickup=`, `dropoff=`, `pickup_time=`, `dropoff_time=`) for the booking step. |
| FAQ (`/questions`) | `GET /faqs/` | Active FAQs in the administrator's order. |
| Contact form | `POST /contact/` | Includes an invisible spam-trap field named `website`. Do not label, show or remove it. |

The old hardcoded `src/data/carsData.ts` and `src/data/FAQData.tsx` are no longer used by the site (the same content was imported into the database). They are kept for reference and can be deleted later.

Visitors never need to log in for any of the above, and these requests never carry the login token.

## Customer area (requires a customer login)
| Page | Data | Notes |
|---|---|---|
| Book a vehicle (`/book/<vehicle>`) | `GET /vehicles/<slug>/`, `GET /vehicles/<slug>/availability/`, `GET /policies/`, `POST /bookings/` | Reached from "Book now". Dates and pick-up details entered on the home page or catalogue are carried over. Shows the real price (days × daily rate) and whether the vehicle is free for the dates; the server re-checks everything when the request is sent. |
| My bookings (`/account/bookings`) | `GET /bookings/` | Filter by status, paged. |
| Booking (`/account/bookings/<reference>`) | `GET /bookings/<ref>/`, `/payments/`, `POST …/cancel/`, `POST …/payments/`, `GET /payment-methods/` | Details, cancellation (until the notice period set on the server), and the payment screen. |

- **Double-click and retry safety:** each booking form visit carries one random token. If the request is sent twice (double click, network retry), the server returns the same booking instead of creating a second one.
- **Payments:** the customer either chooses cash (stays "unpaid" until an administrator confirms receipt) or sends a transaction ID for bKash, Nagad or bank transfer (shown as "verifying" until an administrator confirms it). The site never marks anything paid by itself. Payment instructions and receiving numbers are whatever the administrator configured; only active methods are shown.
- **Administrators** who open these pages see "Customer accounts only": they manage bookings from the admin area.
- **Currency:** prices are displayed as BDT. If your business uses a different currency, change the single constant in `src/config/currency.ts`.

## How the login works (so you can debug it)
- The short-lived **access token** (15 min) lives only in memory. The longer-lived **refresh token** is an `httpOnly` cookie JavaScript cannot read, scoped to `/api/auth/`.
- On every page load the app asks `/auth/refresh/` whether a session exists. A 401 there simply means "logged out".
- When an access token expires, the API client refreshes once and retries the request. Several requests failing together share one refresh.
- If refreshing fails mid-session, the app switches to the logged-out view.

| Symptom | Likely cause |
|---|---|
| "Cannot reach the server" | API not running, wrong `VITE_API_BASE_URL`, or CORS: the frontend's exact origin is missing from `CORS_ALLOWED_ORIGINS` |
| Login works, but a page refresh logs you out | Cookie not being stored: dev opened on `127.0.0.1`, API on a different registered domain, or `https` missing in production |
| "Site configuration problem" screen in dev | `VITE_API_BASE_URL` missing or malformed (message shows which) |
| First request after a quiet spell takes ~30–60 s | Free-tier Render servers sleep when idle; a paid instance avoids it |
| Render build stops with "Build stopped: VITE_API_BASE_URL…" | The variable is missing/invalid on the static site; set it and redeploy |
