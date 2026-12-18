# Interio AI

Build your home by talking to Aria: plot → plan → paint, tiles, furniture → 3D → loan → approvals → contractor → construction → handover.

## Run
Needs Node 25 or newer (`/opt/homebrew/bin/node` on this Mac).

    npm start        # builds the page once, then serves it on http://localhost:4000

- Contractor portal: http://localhost:4000/#/contractor  (contractor / 1234)
- Admin: http://localhost:4000/#/admin  (PIN 0000; set ADMIN_PIN for real use)
- Editing the code with live reload: `npm start` in one terminal, `npm run dev` in another (http://localhost:5173).
- After changing code: `npm run build`, then restart `npm start`.

## Where things are
- `server.ts`: the whole backend (page, API, database, files). No packages needed to run it.
- `data/interio.db`: SQLite — projects, admin catalogue, leads.
- `data/assets/`: photos and uploads as plain files.
- `.env.local`: Gemini keys (server only, never sent to the page).
- `src/`: the page (React). `api/`: Aria, live voice, catalogue, bids.
