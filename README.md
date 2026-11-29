# ✂️ Snip · URL Shortening Service

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Tests](https://img.shields.io/badge/tests-41%20passing-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

A fullstack URL shortener. The **backend** is a RESTful API that creates, retrieves, updates and deletes short URLs, stores them in **PostgreSQL**, counts every visit and redirects short links to the original URL. The **frontend**, *Snip*, is a link-management dashboard: shorten links (with custom codes), copy and share them, generate QR codes, edit or delete them, and see click statistics with a 7-day chart.

Built for the [roadmap.sh URL Shortening Service project](https://roadmap.sh/projects/url-shortening-service) as my Week 3 fullstack project.

🔗 **Live site:** https://YOUR-APP-NAME.onrender.com  <!-- TODO: replace after deploying -->

🎬 **Demo video:**

<!-- TODO: on GitHub, edit this file and drag your .mp4 here (max 10 MB), or paste a YouTube/Loom link -->

📸 **Screenshot:**

<!-- TODO: add a screenshot, e.g. ![Snip dashboard](docs/screenshot.png) -->

---

## Table of Contents

1. [Overview](#overview)
2. [Features](#features)
3. [Architecture](#architecture)
4. [Tech Stack](#tech-stack)
5. [Project Structure](#project-structure)
6. [Getting Started](#getting-started)
7. [Environment Variables](#environment-variables)
8. [API Reference](#api-reference)
9. [Database Design](#database-design)
10. [How Short Codes Work](#how-short-codes-work)
11. [Redirects & Click Tracking](#redirects--click-tracking)
12. [Validation, Security & Rate Limiting](#validation-security--rate-limiting)
13. [Frontend Guide](#frontend-guide)
14. [Testing](#testing)
15. [Deployment](#deployment)
16. [Challenges & How I Overcame Them](#challenges--how-i-overcame-them)
17. [What I Learned](#what-i-learned)
18. [Future Improvements](#future-improvements)

---

## Overview

Long links are hard to share, easy to break and impossible to track. This project turns a long URL like

```
https://roadmap.sh/projects/url-shortening-service
```

into a short link like `https://your-app.onrender.com/roadmap`, which **redirects** visitors to the original page and **counts every visit**.

The project covers everything the roadmap.sh spec asks for:

- ✅ Create a new short URL
- ✅ Retrieve the original URL from a short code
- ✅ Update an existing short URL
- ✅ Delete an existing short URL
- ✅ Get statistics on the short URL (number of times accessed)
- ✅ A catch-all `/:shortCode` route that redirects to the original URL with a `301`

On top of that, it adds custom short codes, QR codes, link previews, a 7-day click chart, rate limiting and a full dashboard frontend.

---

## Features

### Backend (REST API)

| Feature | Description |
|---|---|
| Full CRUD | `POST`, `GET`, `PUT` and `DELETE` on `/shorten`, exactly as in the roadmap.sh spec |
| Click statistics | `accessCount`, `lastAccessedAt` and clicks per day for the last 7 days |
| Redirects | `GET /:shortCode` sends a `301` redirect to the original URL and counts the visit |
| Random short codes | 7-character Base62 codes (about 3.5 trillion possibilities), generated securely |
| Custom short codes | Choose your own code, e.g. `/my-portfolio` (`409 Conflict` if it's taken) |
| QR codes | `GET /shorten/:shortCode/qr` returns an SVG QR code for any short link |
| Link preview | Add `+` to any short link (`/roadmap+`) to see where it goes before visiting |
| Smart URL handling | Adds `https://` if missing; blocks `javascript:`, `data:` and other unsafe links |
| Loop protection | Refuses to shorten links that point back to the shortener itself |
| Accurate counting | Visits are counted atomically in the database, so simultaneous clicks are never lost |
| Rate limiting | 30 writes and 300 reads per IP every 15 minutes |
| Consistent errors | JSON errors with a clear `code` and `message` |
| Health check | `GET /health` checks the database connection |
| Security | Content Security Policy and other security headers, body size limit, input validation |

### Frontend (Snip dashboard)

| Feature | Description |
|---|---|
| Shorten links | Paste a long URL and get a short link instantly |
| Customise links | Optional custom code, with a live preview of the final link |
| Result card | Copy, share (on phones), open, and a QR code with a download button |
| My links | Every link you create is saved in your browser, with its click count, creation date and last click |
| Search & sort | Filter links by code or URL; sort by newest, oldest or most clicks |
| Summary tiles | Total links, total clicks and your top link |
| Stats view | Total clicks, last click, created and edited dates, and a 7-day bar chart |
| Edit destination | Change where a short link points, without changing the short link |
| Delete | Delete a link, with a confirmation dialog |
| Track any link | Paste any short link or code to see its stats |
| Export CSV | Download all your links and click counts as a spreadsheet |
| Link preview page | `/code+` shows the destination before visiting |
| 404 page | A friendly page for short links that don't exist |
| Dark mode | Follows your device's light/dark setting |
| Responsive | Works on phones, tablets and desktops; keyboard and screen-reader friendly |

---

## Architecture

```mermaid
flowchart LR
    V["Visitor<br/>short.com/abc123"] -->|"GET /:shortCode"| S["Express server"]
    S -->|"301 redirect<br/>to original URL"| V
    U["Snip dashboard<br/>(browser)"] <-->|"REST API<br/>/shorten"| S
    S <-->|"SQL"| DB[("PostgreSQL")]
```

### What happens when someone clicks a short link

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Express server
    participant D as PostgreSQL

    B->>S: GET /roadmap
    S->>D: one SQL statement: increase access_count + log the click
    alt Short code exists
        D-->>S: the link's row
        S-->>B: 301 Location: https://roadmap.sh/... (Cache-Control: no-store)
        B->>B: opens the original page
    else Not found
        D-->>S: no rows
        S-->>B: 404 "This link doesn't exist" page
    end
```

The API, the redirects and the dashboard all run on **one Express server**. The order of routes matters:

1. `/health` and `/shorten/...` (the REST API)
2. static frontend files (`/`, `/app.js`, `/styles.css`)
3. the catch-all `/:shortCode` redirect
4. the 404 page

---

## Tech Stack

| Layer | Technology | Why I chose it |
|---|---|---|
| Runtime | **Node.js 22** | Built-in `fetch`, `crypto.randomInt` and test runner |
| Web framework | **Express 5** | Simple routing; v5 passes errors from async routes to the error handler automatically |
| Database | **PostgreSQL** (`pg` driver) | Reliable relational database; `UNIQUE` constraints and atomic updates are exactly what a shortener needs |
| QR codes | **qrcode** | Generates QR codes as SVG on the server, so they're sharp at any size |
| Rate limiting | **express-rate-limit** | Well-tested middleware with standard `RateLimit` headers |
| Config | **dotenv** | Loads environment variables from `.env` in development |
| Frontend | **HTML, CSS and vanilla JavaScript** | No build step, fast to load, and it shows the fundamentals clearly |
| Testing | **Node's built-in test runner** | No extra test framework; the same tests run against memory and real PostgreSQL |
| Hosting | **Render** | Free web service and free PostgreSQL, set up from one `render.yaml` |

---

## Project Structure

```
URL-Shortening-Service/
├── backend/
│   ├── server.js                # Entry point: connects the database, creates tables, starts the server
│   ├── src/
│   │   ├── app.js               # Express routes, redirects, rate limits, security headers, error handler
│   │   ├── linkService.js       # Business logic: create, get, access, update, delete, stats
│   │   ├── validation.js        # URL and custom code validation
│   │   ├── shortCode.js         # Secure random Base62 short code generator
│   │   ├── errors.js            # ApiError class (status + code + message)
│   │   ├── config.js            # Reads environment variables
│   │   └── stores/
│   │       ├── postgresStore.js # PostgreSQL tables and queries
│   │       └── memoryStore.js   # In-memory store with the same interface (dev and tests)
│   └── test/
│       └── api.test.js          # End-to-end API tests
├── frontend/
│   ├── index.html               # Dashboard layout and dialogs
│   ├── 404.html                 # "Link not found" page
│   ├── styles.css               # Styles, dark mode and responsive layout
│   └── app.js                   # Dashboard logic
├── .env.example
├── .gitignore
├── LICENSE
├── package.json
├── render.yaml                  # Render deployment (web service + PostgreSQL)
└── README.md
```

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) **22 or newer**
- **PostgreSQL** 13 or newer (optional for a quick try: without it, the app uses a temporary in-memory store)

### 1. Clone and install

```bash
git clone https://github.com/datalabcons/URL-Shortening-Service.git
cd URL-Shortening-Service
npm install
```

### 2. Create a database

Choose one:

```bash
# With Docker
docker run -d --name shortener-db -p 5432:5432 \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=shortener postgres:16

# With a local PostgreSQL install
createdb shortener
```

You can also use a free hosted database from [Neon](https://neon.tech/) or [Supabase](https://supabase.com/).

### 3. Set up environment variables

```bash
cp .env.example .env
```

Then set your connection string in `.env`:

```env
DATABASE_URL=postgres://postgres:postgres@localhost:5432/shortener
```

### 4. Run the app

```bash
npm run dev     # starts with auto-reload at http://localhost:3000
```

The tables are created automatically on first start:

```
Connected to PostgreSQL.
URL shortener running at http://localhost:3000
```

### Available scripts

| Command | What it does |
|---|---|
| `npm start` | Starts the server |
| `npm run dev` | Starts the server and restarts it when files change |
| `npm test` | Runs all tests (add `TEST_DATABASE_URL` to also test against PostgreSQL) |

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | **Yes** in production | *(empty)* | PostgreSQL connection string. If empty in development, an in-memory store is used. |
| `DATABASE_SSL` | No | `false` | Set to `true` for hosted databases that need SSL |
| `PORT` | No | `3000` | Port the server listens on |
| `BASE_URL` | No | *(auto)* | Public address used in short links, e.g. `https://snip.example.com` |
| `SHORT_CODE_LENGTH` | No | `7` | Length of generated codes (5–12) |
| `WRITE_LIMIT_MAX` | No | `30` | Max create/update/delete requests per IP per window |
| `READ_LIMIT_MAX` | No | `300` | Max read/stats requests per IP per window |
| `RATE_LIMIT_WINDOW_MINUTES` | No | `15` | Length of the rate-limit window |
| `TEST_DATABASE_URL` | No | – | Database used when running tests against PostgreSQL |

`.env` is in `.gitignore`, so your database password is never committed.

---

## API Reference

All request and response bodies are JSON. Base URL: `http://localhost:3000` locally.

| Method | Endpoint | Description | Success |
|---|---|---|---|
| `POST` | `/shorten` | Create a short URL | `201 Created` |
| `GET` | `/shorten/:shortCode` | Retrieve the original URL | `200 OK` |
| `PUT` | `/shorten/:shortCode` | Update the original URL | `200 OK` |
| `DELETE` | `/shorten/:shortCode` | Delete a short URL | `204 No Content` |
| `GET` | `/shorten/:shortCode/stats` | Get statistics | `200 OK` |
| `GET` | `/shorten/:shortCode/qr` | QR code (SVG image) | `200 OK` |
| `GET` | `/:shortCode` | Redirect to the original URL | `301 Moved Permanently` |
| `GET` | `/health` | Server and database status | `200 OK` |

### Create a short URL

```http
POST /shorten
Content-Type: application/json

{
  "url": "https://www.example.com/some/long/url"
}
```

Optional: add `"customCode": "my-link"` to choose your own code (3–32 letters, numbers, `-` or `_`).

**Response `201 Created`** (with a `Location: /shorten/yOfriyq` header)

```json
{
  "id": "1",
  "url": "https://www.example.com/some/long/url",
  "shortCode": "yOfriyq",
  "createdAt": "2026-11-29T18:56:37.351Z",
  "updatedAt": "2026-11-29T18:56:37.351Z",
  "shortUrl": "http://localhost:3000/yOfriyq"
}
```

```bash
curl -X POST http://localhost:3000/shorten \
  -H "Content-Type: application/json" \
  -d '{"url": "https://www.example.com/some/long/url"}'
```

### Retrieve the original URL

```http
GET /shorten/yOfriyq
```

**Response `200 OK`**: the same shape as above. This counts as one access, following the roadmap flow where a frontend looks up the URL and then redirects.

### Update a short URL

```http
PUT /shorten/yOfriyq
Content-Type: application/json

{
  "url": "https://www.example.com/some/updated/url"
}
```

**Response `200 OK`**: the updated link. `updatedAt` changes, while `shortCode` and `createdAt` stay the same.

### Delete a short URL

```http
DELETE /shorten/yOfriyq
```

**Response `204 No Content`**, with an empty body. The link and its click history are removed.

### Get statistics

```http
GET /shorten/roadmap/stats
```

**Response `200 OK`** (`clicksByDay` shortened here; it always has 7 days, oldest first, in UTC):

```json
{
  "id": "2",
  "url": "https://roadmap.sh/projects/url-shortening-service",
  "shortCode": "roadmap",
  "createdAt": "2026-11-29T18:54:59.942Z",
  "updatedAt": "2026-11-29T18:54:59.942Z",
  "accessCount": 43,
  "lastAccessedAt": "2026-11-29T18:54:59.973Z",
  "clicksByDay": [
    { "date": "2026-11-23", "clicks": 7 },
    { "date": "2026-11-29", "clicks": 1 }
  ],
  "shortUrl": "http://localhost:3000/roadmap"
}
```

Viewing stats does **not** count as an access.

### Redirect

```http
GET /roadmap
```

**Response `301 Moved Permanently`**, with `Location: https://roadmap.sh/projects/url-shortening-service` and `Cache-Control: no-store`.

- `GET /roadmap+` → `302` to the preview page (not counted as a visit)
- Unknown code → `404` "This link doesn't exist" page

### Errors

Every error has the same shape:

```json
{ "error": { "code": "CODE_TAKEN", "message": "The code \"roadmap\" is already taken. Try another one." } }
```

| Status | `code` | When |
|---|---|---|
| 400 | `URL_REQUIRED` | `url` is missing, empty or not text |
| 400 | `URL_TOO_LONG` | URL is longer than 2,048 characters |
| 400 | `INVALID_URL` | Not a valid `http`/`https` URL (e.g. `javascript:` links, URLs with passwords) |
| 400 | `SELF_LINK` | The URL points to the shortener itself |
| 400 | `INVALID_CODE` | Custom code isn't 3–32 letters, numbers, `-` or `_` |
| 400 | `RESERVED_CODE` | Custom code is reserved (e.g. `shorten`, `health`, `api`) |
| 400 | `INVALID_JSON` | The request body isn't valid JSON |
| 404 | `NOT_FOUND` | No short URL with that code |
| 409 | `CODE_TAKEN` | Custom code is already in use |
| 413 | `BODY_TOO_LARGE` | Request body is over 10 KB |
| 429 | `RATE_LIMITED` | Too many requests from your IP |
| 500 | `INTERNAL` | Unexpected server error (details are only logged on the server) |

---

## Database Design

Two tables, created automatically on startup:

```sql
CREATE TABLE short_urls (
  id               BIGSERIAL PRIMARY KEY,
  url              TEXT        NOT NULL,
  short_code       VARCHAR(32) NOT NULL UNIQUE,
  access_count     BIGINT      NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_accessed_at TIMESTAMPTZ
);

CREATE TABLE clicks (
  id           BIGSERIAL PRIMARY KEY,
  short_url_id BIGINT      NOT NULL REFERENCES short_urls(id) ON DELETE CASCADE,
  clicked_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX clicks_short_url_time_idx ON clicks (short_url_id, clicked_at);
```

```mermaid
erDiagram
    short_urls ||--o{ clicks : "has"
    short_urls {
        bigint id PK
        text url
        varchar short_code UK
        bigint access_count
        timestamptz created_at
        timestamptz updated_at
        timestamptz last_accessed_at
    }
    clicks {
        bigint id PK
        bigint short_url_id FK
        timestamptz clicked_at
    }
```

- `short_code` is `UNIQUE`, so the database itself guarantees no two links share a code.
- `access_count` is stored on the link, so reading stats is a single fast lookup.
- `clicks` keeps one row per visit (only a timestamp, no personal data), which powers the 7-day chart.
- `ON DELETE CASCADE` removes a link's clicks when the link is deleted.
- The index on `(short_url_id, clicked_at)` keeps the daily chart query fast as clicks grow.

---

## How Short Codes Work

- Codes are **7 characters** from a **Base62** alphabet (`0-9`, `A-Z`, `a-z`), giving 62⁷ ≈ **3.5 trillion** combinations.
- Each character is picked with `crypto.randomInt`, which is unbiased and unpredictable, so codes can't be guessed in order (unlike `/1`, `/2`, `/3`…).
- If a random code ever collides with an existing one, the database's `UNIQUE` constraint rejects it and the server simply tries a new code (up to 5 times).
- Codes are **case-sensitive**: `/abc` and `/ABC` are different links.
- Custom codes are checked against a list of **reserved words** (`shorten`, `health`, `api` and others), so they can't hide real routes.

---

## Redirects & Click Tracking

- `GET /:shortCode` returns a **301** redirect, as shown in the project diagram.
- Browsers normally **cache** 301 redirects and skip the server on later visits, so those clicks would never be counted. The response includes `Cache-Control: no-store`, so every visit reaches the server and is counted.
- Each visit runs **one SQL statement** that increases `access_count`, sets `last_accessed_at` and inserts a row into `clicks`. Because the increment happens inside the database (`access_count = access_count + 1`), 20 simultaneous visits always add exactly 20, which the tests check.
- These **don't count** as visits:
  - `HEAD` requests, which chat apps and link checkers send to preview links
  - the `/stats` endpoint
  - the `/code+` preview page
- `GET /shorten/:shortCode` **does** count, following the roadmap's design where the frontend fetches the original URL and then redirects.

---

## Validation, Security & Rate Limiting

**URL validation**
- Trims spaces and adds `https://` when there's no scheme (`example.com` → `https://example.com/`)
- Only `http` and `https` are allowed, which blocks `javascript:`, `data:`, `file:` and `ftp:` links
- The hostname must look real (e.g. contain a dot), and URLs with embedded usernames/passwords are rejected
- Maximum length of 2,048 characters
- Links back to the shortener are refused, to prevent redirect loops

**Security**
- All database queries use **parameters** (`$1`, `$2`), never string concatenation, which prevents SQL injection
- **Content Security Policy** only allows scripts, styles and images from the site itself
- `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and a strict `Referrer-Policy`
- JSON bodies are limited to 10 KB
- The frontend adds all user content with `textContent`, never raw HTML, which prevents script injection
- Server errors are logged without exposing details to users

**Rate limiting**
- Create, update and delete: **30 requests per IP every 15 minutes**
- Retrieve, stats and QR codes: **300 requests per IP every 15 minutes**
- Redirects are not limited, so popular links always work
- `trust proxy` is enabled so each visitor's real IP is used behind Render's load balancer

---

## Frontend Guide

1. **Shorten:** paste a long URL and click **Shorten**. Click **✏️ Customise link** first to choose your own code.
2. **Share:** use **Copy**, **Share** (on phones), **Open**, or download the **QR code**.
3. **My links:** every link you create appears below, with its clicks. Search, sort, refresh counts with **⟳**, or **Export CSV**.
4. **Stats:** click **📊 Stats** on a link to see total clicks, the last click, created/edited dates and a 7-day chart.
5. **Edit:** click **Edit** to point a short link at a new URL. The short link itself doesn't change.
6. **Delete:** click **🗑** and confirm.
7. **Track a link:** paste any short link or code into **Track a link** to see its stats, and add it to *My links*.
8. **Preview:** add `+` to the end of any short link (e.g. `/roadmap+`) to see where it goes before visiting.

> The project has no user accounts (the roadmap spec says authentication isn't required). *My links* is stored in your browser's `localStorage`, so it's personal to each browser.

---

## Testing

```bash
npm test
```

The tests start the real Express app and send real HTTP requests to it. Every API test runs **twice**: once against the in-memory store, and once against a **real PostgreSQL database** when `TEST_DATABASE_URL` is set:

```bash
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/shortener_test npm test
```

**41 tests passing.** They cover:

- Creating links: `201`, response shape, unique codes, `https://` added automatically, `Location` header
- Custom codes: success, `409` when taken, invalid and reserved codes
- Validation: missing/empty/non-text URLs, invalid URLs, `javascript:` and `ftp:` links, passwords in URLs, too-long URLs, malformed JSON, self-links
- Retrieving: `200` with the original URL; `404` for unknown or malformed codes
- Updating: `200`, `updatedAt` changes while `createdAt` stays; `400` and `404` cases
- Deleting: `204` with an empty body, then `404`
- Stats: `accessCount`, `lastAccessedAt`, 7-day `clicksByDay`, correct field order
- Redirects: `301` with the right `Location` and `no-store`; `HEAD` and stats don't count
- **Concurrency:** 20 simultaneous visits are counted as exactly 20
- Preview (`code+`) redirects and isn't counted; unknown links show the 404 page
- QR code SVG, health check, frontend served, unknown API routes
- Rate limiting returns `429`

---

## Deployment

The app is deployed on **Render** with the included `render.yaml` Blueprint, which creates:

- a free **PostgreSQL** database (`url-shortener-db`)
- a free **web service** (`url-shortener`) with its `DATABASE_URL` linked to the database automatically, and a health check on `/health`

**Steps**

1. Push the code to GitHub and merge it into `main`.
2. On [render.com](https://render.com): **New → Blueprint** → select this repository → **Deploy Blueprint**.
3. Wait for the service to show **Live**, then open its `onrender.com` URL.

No secrets need to be entered: the database connection is wired up by the Blueprint.

> **Free plan notes:**
> - The web service goes to sleep when idle, so the first visit after that can take up to a minute.
> - Render's free PostgreSQL databases expire after **30 days**. For a permanent free database, create one on [Neon](https://neon.tech/), then set the web service's `DATABASE_URL` to its connection string (and `DATABASE_SSL=true` if it doesn't already include `sslmode=require`).

---

## Challenges & How I Overcame Them

### 1. Generating unique, unguessable short codes
**Problem:** Using the database ID as the code (`/1`, `/2`, `/3`) is simple, but anyone could go through every link in order. Random codes could, in theory, repeat.
**Solution:** I generate 7-character Base62 codes with `crypto.randomInt`, giving about 3.5 trillion possibilities. I don't check "does this code exist?" before inserting, because two requests could pass that check at the same moment. Instead, the database's `UNIQUE` constraint is the single source of truth: if an insert fails with a duplicate error (`23505`), the server retries with a new code.

### 2. Counting clicks correctly when many people click at once
**Problem:** The obvious approach is to read `accessCount`, add 1 in JavaScript, and save it. But if two visits happen at the same time, both read the same number and one click is lost.
**Solution:** The increment happens inside PostgreSQL in a single statement (`SET access_count = access_count + 1 ... RETURNING *`), which also logs the click. The database handles the locking. I added a test that fires 20 visits at the same time and checks the count is exactly 20.

### 3. Browsers caching 301 redirects
**Problem:** The project diagram uses a `301 Moved Permanently` redirect. Browsers cache 301s, so a second visit from the same browser went straight to the destination without contacting my server, and wasn't counted.
**Solution:** I kept the `301` as specified, but added `Cache-Control: no-store`, which tells browsers not to cache the redirect. Every visit now reaches the server.

### 4. A catch-all route that doesn't break everything else
**Problem:** `/:shortCode` matches *any* path, so if it's registered in the wrong place it treats `/app.js`, `/styles.css` and even `/shorten` as short codes.
**Solution:** I ordered the routes carefully (API → static files → catch-all → 404). I also made the redirect handler ignore anything that can't be a short code (only letters, numbers, `-` and `_`), and added a list of reserved words that can't be used as custom codes.

### 5. Validating URLs safely
**Problem:** Users paste URLs without `https://`, and a shortener can be abused to hide dangerous links such as `javascript:alert(1)`, or to create endless loops by shortening its own short links.
**Solution:** I add `https://` when the scheme is missing, then parse the URL with the built-in `URL` class. I only allow `http`/`https`, require a real-looking hostname, reject embedded passwords, and refuse links to the shortener's own domain.

### 6. Link previews inflating the click count
**Problem:** When a short link is pasted into a chat app, the app often checks it in the background with a `HEAD` request. Counted naively, these would look like clicks even though no person visited.
**Solution:** `HEAD` requests now look up the link without counting it. The stats endpoint and the `+` preview page also don't count as visits.

### 7. "My links" without user accounts
**Problem:** The spec doesn't require accounts, but a dashboard needs to know which links are "yours". An API that lists every link would expose everyone's links.
**Solution:** The frontend keeps the codes you create in `localStorage` and fetches fresh stats for each one (4 at a time to avoid flooding the server). If a link was deleted elsewhere, it's marked as missing instead of breaking the page.

### 8. Testing the same API against two databases
**Problem:** I wanted fast tests that anyone can run without installing PostgreSQL, but also proof that the real SQL works, especially the atomic counter and daily-clicks query.
**Solution:** I gave both stores (PostgreSQL and in-memory) the same interface. The test file loops over the available stores and runs every test against each, so the same 20 API tests run on both and the two can't drift apart unnoticed.

<!-- TODO: add or edit challenges with anything you personally ran into -->

---

## What I Learned

- Designing a RESTful API with the right methods and status codes (`201`, `204`, `301`, `404`, `409`, `429`)
- Using database constraints and atomic updates to avoid race conditions, instead of checking in application code
- How HTTP caching affects redirects, and how `Cache-Control` changes it
- Why route order matters when an app has a catch-all route
- Validating untrusted input (URLs) and the security risks a URL shortener has to deal with
- Writing one test suite that runs against multiple storage backends
- Deploying an app with a linked PostgreSQL database using a `render.yaml` Blueprint

---

## Future Improvements

- User accounts, so links are tied to a person and can only be edited by their owner
- Link expiry dates and password-protected links
- More analytics: referrers, countries and devices (with privacy in mind)
- Bulk shortening from a CSV file
- Blocking known malicious domains (e.g. with a safe-browsing check)
- Caching popular redirects in Redis

---

## License

MIT
