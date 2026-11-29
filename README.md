# ✂️ Snip · URL Shortening Service

A fullstack URL shortener with a RESTful API. Long URLs are turned into short links that redirect to the original page, and every visit is counted. The *Snip* dashboard lets you shorten links (with optional custom codes), copy and share them with QR codes, edit or delete them, and view click statistics.

It implements the [roadmap.sh URL Shortening Service](https://roadmap.sh/projects/url-shortening-service) specification.

## Demo


https://github.com/user-attachments/assets/f499fb3d-76e5-4c38-b7b5-e935efb8f09f



## Features

- Create, retrieve, update and delete short URLs
- Redirect from a short link (`/abc1234`) to the original URL
- Click statistics: total clicks, last click and a 7-day chart
- Custom short codes and QR codes
- Link dashboard with search, sorting and CSV export
- URL validation and rate limiting

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Node.js, Express |
| Database | PostgreSQL |
| Frontend | HTML, CSS, JavaScript |
| Testing | Node.js test runner |
| Hosting | Render |

## API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/shorten` | Create a short URL |
| `GET` | `/shorten/:shortCode` | Retrieve the original URL |
| `PUT` | `/shorten/:shortCode` | Update the original URL |
| `DELETE` | `/shorten/:shortCode` | Delete a short URL |
| `GET` | `/shorten/:shortCode/stats` | Get access statistics |
| `GET` | `/:shortCode` | Redirect to the original URL |

**Example:**

```http
POST /shorten
Content-Type: application/json

{ "url": "https://www.example.com/some/long/url" }
```

```json
{
  "id": "1",
  "url": "https://www.example.com/some/long/url",
  "shortCode": "abc1234",
  "createdAt": "2026-11-29T18:56:37.351Z",
  "updatedAt": "2026-11-29T18:56:37.351Z"
}
```

## Running Locally

```bash
git clone https://github.com/datalabcons/URL-Shortening-Service.git
cd URL-Shortening-Service
npm install
cp .env.example .env   # set DATABASE_URL to your PostgreSQL database
npm run dev            # http://localhost:3000
```

Run the tests with `npm test`.

## Challenges & Solutions

**1. Generating unique short codes**
Random codes can, in rare cases, repeat. Codes are 7 random characters (about 3.5 trillion combinations), and the database's `UNIQUE` constraint rejects any duplicate, in which case a new code is generated automatically.

**2. Counting clicks accurately**
When several people click a link at the same time, adding 1 in the application code can lose clicks. The count is increased inside the database in a single statement, so every click is recorded. A test confirms that 20 simultaneous clicks are counted as exactly 20.

**3. Browsers caching redirects**
Browsers remember `301` redirects and skip the server on repeat visits, so those clicks would not be counted. Adding `Cache-Control: no-store` to the redirect makes every visit reach the server.

**4. The redirect route catching other pages**
The `/:shortCode` route matches any path, including the app's own files. Ordering the routes (API, then static files, then redirects) and reserving names like `shorten` fixed this.

**5. Unsafe links**
A shortener can be used to hide harmful links. Only `http` and `https` URLs are accepted, which blocks links such as `javascript:`.

## License

MIT
