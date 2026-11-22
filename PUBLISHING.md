# Publish Daywell with Sites

Visitors open a single Sites URL. Its Worker forwards requests to the Daywell application over HTTPS. FastAPI serves the built React app and API, and stores diaries in PostgreSQL. The Site's access setting controls who can reach the gateway. Each visitor still creates or recovers their own diary.

## 1. Prepare the application host

Use a container host that supplies HTTPS and a persistent PostgreSQL database. Build from the project root with the included Dockerfile. The service listens on the host-provided PORT (default 8000). Use the backend service's own hostname, such as daywell-api.example.org, for the connection from Sites.

| Backend setting | Value |
| --- | --- |
| DATABASE_URL | The dedicated PostgreSQL connection string, including the host's required TLS settings. The role must be able to create tables and indexes. |
| DAYWELL_HOSTS | The backend hostname, without a scheme, path, or port. |
| DAYWELL_GATEWAY_KEY | A randomly generated secret of at least 32 characters, shared only with the Sites Worker. |
| DAYWELL_SITES_MODE | Set to 1. The Dockerfile sets this by default. |
| GEMINI_API_KEY | A fresh Gemini key in the backend host's secret store for Elora. Rotate any key previously shared in a screenshot. |

Use a TCP readiness probe, or an HTTP probe at /api/health supplying the gateway key in the X-Daywell-Gateway-Key header. A healthy response checks a database connection. The backend rejects requests without the key. Enable database backups and restore a backup into a separate database before inviting the pilot group. A diary recovery code restores access to existing records and depends on those records being present.

## 2. Prepare the private Sites version

Use deploy/sites as the source directory for Sites. Register a private Site, or select its existing project ID if resuming. Persist the real ID in .openai/hosting.json in that directory with the Sites set-project-id helper. Use the Worker manifest format with only project_id. The local preparation has no assigned Site ID.

Set DAYWELL_ORIGIN to the backend HTTPS origin, and DAYWELL_GATEWAY_KEY to the same secret as the backend, in the Site's runtime settings. Keep database and Gemini credentials on the backend. Run npm run build from deploy/sites after the manifest exists. It produces dist/server/index.js and dist/.openai/hosting.json. Use the Sites source and packaging workflow for that directory to save the private version and deploy when authorized.

## 3. Verify on the actual HTTPS Site

- Open Daywell and the food library, and send a sample Elora question.
- Create two test diaries using separate browser profiles. Log distinguishable meals and reload. On a shared device, sign out and recover the other diary. Confirm only that person's entries appear.
- Open one diary in two tabs, add one meal from each, restart the browser, and check both appear exactly once. Save a recovery code, clear the Site's browser data, and recover that diary.
- In the pilot timezone, backdate a dinner after midnight. Reload and compare yesterday's diary, today's balance, and the progress report.
- Confirm the Site audience and grant access to the intended testers when ready.
