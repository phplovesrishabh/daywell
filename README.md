# Daywell

Daywell uses React and Vite for the interface, FastAPI for its HTTP API, and PostgreSQL for food search, meals, and daily calorie goals.

## Run locally

Install Node.js, uv, and Python 3.12 or later. From the project directory, run `npm ci` and `npm run dev`. uv installs the locked Python dependencies on first run. Open [Daywell](http://localhost:5173/) or the [interactive API documentation](http://127.0.0.1:8001/docs).

On this Windows machine, FastAPI starts the local PostgreSQL cluster on demand. The database is named `daywell`, listens on `127.0.0.1:55432`, and stores data under `%LOCALAPPDATA%\Daywell\postgres`. PostgreSQL continues running when the web servers stop.

On a different Windows machine, install PostgreSQL and put its `bin` directory on PATH, or set `DAYWELL_PG_BIN` to that directory. To use an existing PostgreSQL server on any platform, set `DATABASE_URL` to the connection string for a dedicated database before starting Daywell. The database role needs permission to create tables and indexes. FastAPI creates the tables and seeds the food catalog on startup.

For a single-server local preview, run `npm run build` followed by `npm start`, then open `http://127.0.0.1:8001/`.

## Diary storage

New diaries start empty. Existing diaries migrate their browser session on first visit. The app can import older browser meals and goals. Undated legacy entries use the local date of import. New entries use the date shown in the editor. The browser's local calendar determines Today.

Diary data lives in PostgreSQL. A persistent HttpOnly, SameSite cookie identifies a revocable browser session. Anyone using an already signed-in browser can open its diary. Before logging real meals, generate a recovery code in Preferences and store it in a password manager. Use Sign out before sharing the browser. Sign-out also closes the diary in other tabs in that browser.

Use Recover diary and the saved code to reopen the same server-side records after clearing site data or changing devices. Generating a replacement code invalidates the previous code. The server stores a hash of the code. If both the session and recovery code are lost, there is no self-service recovery. Restoring a lost server database requires a database backup. For a hosted pilot, repeat the separate-user, shared-device, browser restart, recovery and midnight logging checks at the intended HTTPS origin.

Each API worker uses a bounded PostgreSQL connection pool. Set DAYWELL_POOL_SIZE to change its maximum (default 8); budget connections across all workers. DAYWELL_HOSTS accepts a comma-separated list of trusted hostnames. The default setup serves localhost. For Sites hosting, follow the [publishing guide](PUBLISHING.md).

## Elora AI

Set GEMINI_API_KEY in the backend environment or save the key alone in %LOCALAPPDATA%\Daywell\gemini-api-key.txt on Windows. The key file is read on each request. GEMINI_MODEL overrides the default gemini-flash-lite-latest. The chat sends recent messages to Gemini and stays in page memory until you leave.

