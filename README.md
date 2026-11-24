# Daywell

Daywell is a food and hydration diary. Log a meal for the day you ate it, adjust the portion, and see how it changes your daily balance and longer-term trends. Elora AI, the built-in chat assistant, answers questions about food, fitness, and other topics.

**[Open Daywell](https://daywell-daily-wellness.cuppedcocoa32.chatgpt.site/)** · [Run locally](#run-locally) · [System architecture](#system-architecture)

## Using Daywell

On your first visit, choose **Create a diary**. Before logging real meals, open **Preferences → Generate recovery code** and save the code in a password manager. Use **Recover diary** to open the same records on another device.

| Page | What you can do |
| --- | --- |
| Today | See calories remaining against your daily goal, review protein, carbs and fat, filter entries by meal, log water in milliliters, or undo the last drink. |
| Food diary | Select a date in the seven-day strip to review, add, edit, or remove food. The editor shows the destination date, including when you log yesterday’s dinner after midnight. |
| Food library | Search the shared catalog, choose a meal, and adjust the serving before adding it. An empty search result lets you start a custom entry with the name already filled in. |
| Progress | Explore calories, individual macros, or water over 7, 14, or 30 days. Averages use days with recorded values and can be compared with the preceding period. |
| Preferences | Change the calorie goal, switch between light and dark themes, manage diary recovery, and sign out on a shared device. |

The mobile **Menu** opens the same pages as the desktop sidebar. The **Elora AI** bubble opens a compact conversation. Expand the panel to chat full screen.

## System architecture

```mermaid
flowchart LR
    Browser["Browser · React UI"] -->|HTTPS| Sites["Sites gateway · Worker"]
    Sites -->|"HTTPS + gateway key"| API["Railway · FastAPI"]
    API -->|"Diary queries and writes"| DB[("PostgreSQL")]
    API -->|"Recent chat turns"| Gemini["Google Gemini API"]
    GitHub["GitHub · main branch"] -.->|"Docker build and deploy"| API
```

The public Sites URL is the browser’s single entry point. The Worker forwards page, asset, and API requests to the configured Railway origin. For API calls it forwards the diary session cookie, adds a server-side gateway key, and checks the origin of browser writes. FastAPI checks the gateway key in hosted mode. A visitor still needs a valid diary session to read meals or change a goal.

Railway builds the React interface with Vite in the first stage of the Dockerfile. The Python runtime stage contains the compiled assets, FastAPI, and its locked dependencies. FastAPI serves both the interface and the API. On startup it applies the SQL schema, seeds the catalog, and opens a bounded PostgreSQL connection pool. The Sites Worker has its own deployment, separate from the application source in this repository.

## How a food entry moves through the system

1. **Choose a day and a portion.** The editor accepts a library food or a custom food, meal group, time, and serving count. Gram entry is available for foods with a recognized gram weight. Nutrition is calculated per serving and previewed before saving. Half a serving of 280 kcal becomes a 140 kcal entry.
2. **Save the entry.** React sends the portion totals to `POST /api/meals?day=YYYY-MM-DD` with a client-generated entry ID. FastAPI identifies the diary from the session and validates the data. PostgreSQL enforces uniqueness on the diary and entry ID together, so retrying the same submission produces one row.
3. **Update the views.** Today sums entries for the browser’s local calendar day. Food diary shows entries for the selected date. Progress requests daily aggregates for the selected measure. A missing macro stays unrecorded, a measured zero counts as zero, and a day with incomplete macro coverage can show a partial total.
4. **Correct a mistake.** Editing sends a `PUT` for the existing entry. This lets you change the portion, nutrition, meal group, or time. Removing it sends a `DELETE`. After a successful change, a browser storage event prompts other open tabs to refresh their diary snapshot.

Water has its own log. Each drink stores a date and volume in milliliters. Undo removes the latest drink for that day. Older diaries with water recorded in glasses contribute 250 ml per glass.

## Storage, privacy, and recovery

| PostgreSQL table | Contents |
| --- | --- |
| `daywell_diaries` | Diary ID, daily calorie goal, recovery-code hash, and legacy session migration state |
| `daywell_sessions` | Hash of each browser session token, its diary ID, and expiration |
| `daywell_meals` | Dated food entries, ordering, meal group, portions, time, calories, and optional macros |
| `daywell_foods` | Shared catalog with serving descriptions and nutrition per serving |
| `daywell_drinks` / `daywell_water` | Individual drinks in ml and older daily glass counts |

The browser holds its session in an HttpOnly, SameSite cookie, marked Secure in production. FastAPI scopes diary queries to the session’s diary ID. A context check helps catch requests from a tab that still has a different diary open. Browser storage holds the appearance preference and cross-tab notifications. Older browser-saved meals and goals can be imported when a diary is initialized.

Anyone with a recovery code can open that diary. Generating a new code replaces the previous one. Signing out revokes the current browser session. Losing both the session and the code leaves no self-service route back into the diary. Recovery codes depend on the records still existing in PostgreSQL; recovering from database loss requires a database backup.

## How Elora AI works

The chat panel keeps the conversation in page memory. Sending a question submits up to 11 recent chat turns to `POST /api/elora/chat`. FastAPI validates the session and message order, adds Elora’s instructions, and calls Gemini with a server-side API key. The payload contains the conversation, so users control which food or health details they share. The assistant has no tool for reading or editing diary entries.

Closing the panel preserves the conversation while the app stays open. Reloading clears it. If a request fails, the question returns to the composer for retry. Each API process limits concurrent Gemini requests to three and admits up to 30 requests per minute.

## Run locally

Install Node.js with npm, Python 3.12 or newer, uv, and PostgreSQL. Run these commands from the repository root.

1. Configure a dedicated PostgreSQL database and set `DATABASE_URL` in the environment that launches the app. The database role needs permission to create tables and indexes. On Windows, you can instead let Daywell initialize its local cluster by placing PostgreSQL’s `bin` folder on PATH or setting `DAYWELL_PG_BIN`. That cluster uses port 55432 and stores data under `%LOCALAPPDATA%\Daywell\postgres`.
2. Optionally set `GEMINI_API_KEY` in the backend environment to enable Elora. The diary works independently of Gemini.
3. Install the frontend dependencies and start both development servers.

```sh
npm ci
npm run dev
```

Open the UI on port 5173. Vite provides live reload and proxies `/api` requests to FastAPI on port 8001. The server script uses uv to install the locked Python dependencies. [Local app](http://localhost:5173/) · [Interactive API reference](http://127.0.0.1:8001/docs)

For a local production-build preview, stop the development servers, run `npm run build`, then `npm start`. FastAPI serves the built interface at [localhost:8001](http://127.0.0.1:8001/).

## Configuration and operations

| Setting | Where it belongs and what it controls |
| --- | --- |
| `DATABASE_URL` | Backend PostgreSQL connection string |
| `DAYWELL_POOL_SIZE` | Backend maximum database connections per API worker, default 8 |
| `DAYWELL_HOSTS` | Backend comma-separated list of trusted hostnames |
| `DAYWELL_SITES_MODE` | Backend gateway enforcement, enabled by the Dockerfile |
| `DAYWELL_ORIGIN` | Sites Worker’s HTTPS address for the backend |
| `DAYWELL_GATEWAY_KEY` | Shared secret configured on the Worker and backend, at least 32 characters |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Backend Gemini credential and optional model override. The model defaults to `gemini-flash-lite-latest`. |
| `PORT` | Hosted container’s listening port, default 8000 |

For local Windows development, Elora can also read `%LOCALAPPDATA%\Daywell\gemini-api-key.txt`. Keep credentials out of the repository and frontend build. The health endpoint at `/api/health` checks database connectivity. Deployment and backup verification steps are in the [publishing guide](PUBLISHING.md).

## Code map

| Start here | Responsibility |
| --- | --- |
| [Application shell](src/main.jsx) and [API client](src/api.js) | Navigation, diary initialization, legacy import, day selection, mutations, and cross-tab updates |
| [Today](src/Today.jsx), [food editor](src/FoodEditor.jsx), and [progress](src/Progress.jsx) | Daily totals, portion math, editing, and historical comparisons |
| [Diary access](src/DiaryAccess.jsx) and [Elora chat](src/Elora.jsx) | Recovery and sign-out UI, chat state, and message submission |
| [FastAPI service](server/main.py) and [database schema](server/schema.sql) | Session checks, HTTP endpoints, validation, queries, tables, and catalog seeds |
| [Gemini client](server/elora.py) and [local database startup](server/local_db.py) | Model requests, usage limits, and Windows PostgreSQL setup |
| [Vite configuration](vite.config.js) and [Dockerfile](Dockerfile) | Development proxy and production build |
