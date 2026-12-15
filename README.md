# Interio AI — AI interior design prototype (bathrooms first)

Pick a bathroom, set a budget, get three ABC product plans that fit it, and see the room redesigned — before and after — with totals that update on every change.

## Run it

```bash
npm install
npm run dev        # open http://localhost:5173
```

Works fully offline after `npm install`: no API keys, no external images, no backend.

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Self-check of the budget engine (135 plan/budget/room combinations; totals re-derived from catalogue prices) |
| `npm run build && npm run preview` | Production build served on port 4173 |
| `python3 -I scripts/import_abc.py` | Re-imports the curated products from abcemporio.com (names, item numbers, brands, dimensions, photos) |
| open `http://localhost:5173/?prerender` (dev only) | Re-renders the no-WebGL fallback images into `public/renders/` — run after changing products or 3D models, then close the tab |

## 60-second demo script

1. Home → **Skip to the ₹2,00,000 demo** (Family Bathroom, ₹2,00,000, Modern Minimal).
2. Add a product from **ABC Catalogue** on the right → budget bar and the After render update.
3. **Design My Room Within Budget** → three plans (Budget Friendly / Best Value / Premium Look) with totals, remaining budget and per-product reasons.
4. **Apply** Premium Look → drag the Before/After slider.
5. Replace the toilet with *Roca In-Wash smart toilet* → red over-budget banner with cheaper swaps; click the one tagged *fixes budget*.
6. **3D explore** → orbit the room, click any fixture to jump to that category.
7. **Save & view summary** → Save design (browser storage) / Download PDF (print dialog).

## What is real AI, what is 3D, what is pre-generated

| Capability | How it works |
|---|---|
| Recommendations ("AI plans") | **Not an AI model.** A deterministic optimiser in `src/lib/engine.ts`: starts from the cheapest product per category, drops optional categories (tub, vanity, accessories) if the essentials don't fit, then greedily upgrades by score-gain-per-rupee up to each plan's spend cap (55% / 80% / 100% of budget). Keeps products the customer picked. Same inputs → same plans. |
| Room visualisation | **Real-time 3D** (Three.js / React Three Fiber) with a photographic look: warm sun through a window with soft shadows, LED cove wall-wash, downlights, backlit mirror, pendants, glossy reflective floor, ambient occlusion, bloom and filmic tone mapping (`src/three/RoomScene.tsx`). Each catalogue product maps to a distinct model or tile texture, so the After render always matches the selected products. Unselected categories keep the existing fixture. Plants, bottles, rug, pendants and lighting are styling only and are not priced. |
| Before/After images | Rendered in the browser from the same 3D room and camera (`src/three/snapshot.tsx`). |
| Uploaded photos | Shown as "Before". The After is a **3D concept of the chosen layout**, clearly labelled *simulated* — it is not an edit of the photo. |
| Pre-generated content | `public/renders/` — 32 images used **only when the browser has WebGL disabled**: the demo rooms and every plan that fits a preset budget for the 3 rooms × 3 styles. Custom combinations without WebGL show an explicit "render unavailable" note instead of a mismatched image. |
| Products | **53 real ABC Emporio products** from the public catalogue at abcemporio.com (Roca, VitrA, Kohler, Grohe, Toto, Gessi, Brizo, Armani/Roca, Bath Xperience, Ispira, WOW): real names, item numbers, brands, collections, dimensions and product photos (local copies in `public/products/`, data in `src/lib/abc-catalogue.json`). Each card links to the product page. |
| Prices | **Indicative.** abcemporio.com publishes no prices ("Get a Quote"), so each product has an estimated price set in `scripts/import_abc.py` and labelled "indicative" in the app and summary. Replace them with ABC's price list before showing real customers. Tiles are priced per sq.ft × room area + 10% wastage. Installation, plumbing, demolition, adhesive and far delivery are excluded and listed in the summary. |
| Tile textures | Ispira tiles use the product photo itself as the 3D texture; WOW subway tiles use a procedural pattern coloured from their photo. |

## Adding real AI photo editing later

The swap point is `useRoomImage` in `src/three/images.tsx`: for uploaded photos, call a server endpoint that runs inpainting with the selected products' images and return its URL instead of the 3D render. Keep the API key on the server.

## Layout

```
src/lib/catalogue.ts    products, rooms, styles, exclusions
src/lib/engine.ts       totals, plans, cheaper alternatives (+ engine.test.ts)
src/three/              procedural textures, fixture models, room scene, snapshot renderer, 3D view
src/ui/                 Home, RoomStep, BudgetStep, Studio, Summary
```

## Deployment

Pushes to `main` deploy automatically to Vercel (project `room-designer`, https://room-designer-chi.vercel.app). Build settings live in `vercel.json`.

## Aria, AR try-on and leads

| Feature | Where | Needs |
|---|---|---|
| **Aria**, voice AI designer | "Talk to Aria" on the home page and studio | `GEMINI_API_KEY` (server only): Gemini is her brain (`gemini-3.8-flash`) and her voice (`gemini-3.8-flash-lite-tts`, voice Sulafat). Optional overrides: `GEMINI_MODEL`, `GEMINI_TTS_MODEL`, `GEMINI_VOICE`. If unset, `ANTHROPIC_API_KEY` makes Claude the brain with the browser voice; with neither, Aria runs an offline keyword brain (English) labelled "Offline demo brain". |
| **AR try-on** | "See it in my bathroom" → QR → `?ar=<product ids>` | Chrome on Android with Google Play Services for AR. Other devices get a 3D showroom preview. |
| **Lead capture** | Aria, AR page "Save", "Get my quote" | Upstash Redis (Vercel → Storage → Marketplace → Upstash Redis; it sets `KV_REST_API_URL` / `KV_REST_API_TOKEN`). Local dev stores leads in `.leads.dev.json`. |
| **Lead inbox** | `/?inbox` | `INBOX_PIN` (local dev PIN is `0000`) |
| WhatsApp button after a lead | lead form | optional `VITE_SHOWROOM_WHATSAPP`, e.g. `919800000000` |

How Aria works: `api/aria.ts` sends the conversation to Gemini through the Interactions API (`api/_lib/gemini.ts`, stateful via `previous_interaction_id`, low thinking for fast replies), or to Claude Opus 5.5 if only an Anthropic key is set, with the catalogue in the system prompt (`api/_lib/aria-prompt.ts`). The model calls tools (`src/aria/tools.ts`) that run in the browser (`src/aria/agent.ts`): they change the live design and return totals from the budget engine, so Aria never invents prices. Listening uses the browser's speech recognition (English, Hindi, Malayalam). Speaking uses Gemini TTS via `api/speak.ts`, falling back to the browser's voice if that fails.

Leads: `api/leads.ts` validates input, re-prices the design from catalogue ids on the server (browser prices are never trusted), scores how ready the lead is ("heat"), and stores it. The inbox needs the PIN because it shows phone numbers.

AI photo editing (off unless both `VITE_AI_PHOTO=on` for the app and `AI_PHOTO=on` for the server; at most 20 photos per visitor and 300 for the whole site per day) uses `GEMINI_IMAGE_API_KEY`, a separate key from a Google project with billing on (image models are not in the free tier); it falls back to `GEMINI_API_KEY`. Optional `GEMINI_IMAGE_MODEL`.

Local dev: put server-only keys in `.env.local` (git-ignored), e.g. `GEMINI_API_KEY=...`, then restart `npm run dev`; `npm run dev` serves `/api/*` through a small Vite bridge.
