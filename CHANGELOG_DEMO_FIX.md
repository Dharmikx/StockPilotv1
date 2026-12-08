# StockPilot Production Record & Local API stability patch

## Changes
- Production Records: setup dropdown now lists only the steps of the selected batch routing, never steps from other products.
- Production Records: selected batch displays its product name and SKU automatically.
- API: waits for MongoDB at startup; clearer missing MONGODB_URI diagnostic.
- Vite: explicit IPv4 proxy 127.0.0.1 and JSON 503 for unreachable backend instead of HTML proxy errors.

## Running locally
1. Keep your existing `server/.env` (do not overwrite it with `.env.example`).
2. `cd server && npm install && npm start` — wait for `MongoDB connected` and API listening.
3. In a second terminal: `cd client && npm install && npm run dev`.
4. Browse `http://127.0.0.1:5173`.
5. Verify `http://127.0.0.1:5000/api/health`.

## Important
- ECONNREFUSED means the API was not listening at the target address/port. This patch improves configuration and error reporting, but cannot guarantee a MongoDB outage, backend process exit, or port conflict will never happen.
- Backend `npm test`: 13/13 pass. JS syntax checks passed. Frontend build and MongoDB/browser integration NOT verified in this environment (client dependencies unavailable offline).
- No manufacturing route business rules were changed.
