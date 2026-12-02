# SymbioMatch

B2B marketplace for industrial by-products in Mysuru and Bengaluru. Suppliers list by-products and buyers post requirements. The platform suggests matches, estimates delivered cost and runs a deal room.

Build rules: [`code.md`](code.md) · Build prompts: [`prompt.md`](prompt.md)

## Stack
Next.js (App Router) + TypeScript + Tailwind · FastAPI + Pydantic v2 + SQLAlchemy 2.0 + Alembic · PostgreSQL 16 + PostGIS · MapLibre + OpenStreetMap · OSRM · Jitsi

## Features
- **Suppliers** list by-products from an SDS or test-report upload (AI-extracted, then reviewed) or with a manual form. Small producers and farmer groups use a big-button form in English, Kannada or Hindi.
- **Buyers** post requirements with spec ranges, either typed or read from a spec document.
- **Matching** gives a score from 0 to 100 with plain-English reasons (material, quantity, spec, distance, trust). Failed specs are excluded, and alerts go out at score ≥ 60.
- **Delivered cost** is the listed price plus OSRM road km × freight rate. You can sort by score or by cost, with savings against your current price.
- **AI Match Advisor** reviews the top 5 matches. Its numbers are checked against the cards and no company names are sent to the model.
- **Combined suppliers** (up to 3) with group quotes, and a **shared-truck** route (OSRM `/trip`) with the freight saving.
- **Deal room**:
  - live chat and shared files;
  - quotes (contacts and WhatsApp appear only after acceptance);
  - Jitsi calls and meetings with .ics files;
  - sample test, deal summary/LOI, delivery, ratings and trust score.
- **Supplier tools**: Nearby Buyers (reverse matching), reuse ideas from reference sources, the alerts bell and company profiles.
- **Buyer tools**: local resources within 50 km and the **Symbiosis map** of your own flows.
- **Help**: FAQ help centre, support tickets, callback requests with an admin queue, and the **SymbioGuide** chatbot (FAQ and your own data only, en/kn/hi).

## Setup

### Docker (recommended)
```bash
cp .env.example .env          # set JWT_SECRET; LLM_API_KEY enables extraction, advisor and chatbot
docker compose up --build     # db :5432, backend http://localhost:8000/docs, frontend http://localhost:3000
```
The backend applies the Alembic migrations when it starts. Then load the public data (safe to re-run) and create an admin:
```bash
docker compose exec backend python -m app.seed.import_public
docker compose exec backend python -m app.seed.import_reuse_pathways
docker compose exec backend python -m app.seed.create_admin you@yourorg.in   # prompts for a password
docker compose exec backend pytest                                         # uses <POSTGRES_DB>_test
```
`data/` is mounted into the backend, so edited CSVs are picked up without a rebuild. Uploaded files live in the `uploads` volume.

### Local (no Docker)
Needs PostgreSQL 16 with PostGIS, Python 3.11+ and Node 20+.

```bash
cp .env.example .env          # set DATABASE_URL to localhost and a real JWT_SECRET
createdb symbiomatch
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --reload     # http://localhost:8000/docs
.venv/bin/pytest                            # creates and drops <db>_test
.venv/bin/python -m app.seed.import_public
.venv/bin/python -m app.seed.import_reuse_pathways
.venv/bin/python -m app.seed.create_admin you@yourorg.in
cd ../frontend && npm install
echo NEXT_PUBLIC_API_URL=http://localhost:8000 > .env.local
npm run dev                                 # http://localhost:3000
```

## Data sources
Nothing in the product is invented (code.md §4). Every public number carries `source_type`, `source_url` and `source_year`, shown as a **Source** link. A missing value shows "Not provided".

| Data | Where it comes from |
|---|---|
| Public company profiles and by-products | `data/public_profiles.csv`, filled by the team from BRSR reports, SDSs, environmental clearance (EC) reports, KSPCB records and company websites. These profiles stay **"Public data — Unclaimed"** until the company claims them. |
| Reuse ideas | `data/reuse_pathways.csv`. Rows without a `reference_url` are skipped. They are shown as "Reuse idea from reference source — needs technical trial." |
| Listings, requirements, quotes and deals | Entered by signed-up companies. AI-extracted values are kept only when their source snippet is found word for word in the uploaded document, and the user reviews them before saving. |
| Help and chatbot answers | `content/faq.json` plus the signed-in user's own data |
| Maps | OpenStreetMap tiles (© OpenStreetMap contributors) through MapLibre GL JS |
| Road distance, time and shared-truck order | OSRM HTTP API at `OSRM_URL` |
| Landing-page counts | Live from the database (`GET /stats`): counts only, no names |

### Public profile CSV
`data/public_profiles.csv` ships with the **header only**.

| Column | Rule |
|---|---|
| `lat`, `lng` | required, so the row is skipped without them |
| `source_type` | one of `BRSR`, `SDS`, `EC_REPORT`, `KSPCB`, `COMPANY` |
| `source_url` | required, http(s) |
| `source_year` | optional. For BRSR this is the year the financial year **ends** (2025 means FY 2024-25) |
| `is_hazardous` | required, `true`/`false` (or yes/no) |
| `quantity_tonnes_per_year`, `composition_notes`, `industry`, `address`… | optional. Blank stays null and the UI shows "Not provided" |

The import is safe to re-run: existing listings are counted as "already imported", and invalid rows are skipped and listed with their line number and reason.

## Assumptions (labelled "Assumption" or "Estimate" in the UI)
- **Freight** = `FREIGHT_RATE_PER_TONNE_KM` (₹5 / t-km in `.env.example`) × road km. When OSRM is unreachable, distance is the straight line × 1.3 and is labelled "estimated".
- **Shared truck**: each trip is costed as a full truck (rate × capacity × km). The default capacity is 20 t, and a bigger load needs N trips. "Estimate — actual freight depends on transporter quote."
- **Platform fee** = `PLATFORM_FEE_PERCENT` (2%) of the deal value on deals completed on the platform.
- **Match score weights**: material 35, quantity 20, spec 25, distance 10, trust 10. Alerts go out at ≥ 60. Nearby Buyers and reuse companies are within 150 km, and local resources within 50 km.
- Every match says "Potential match — companies must verify technical suitability." Hazardous materials need an SPCB-authorised receiver before terms can be agreed.

## Limitations
- The two CSVs ship empty: until the team adds sourced rows there are no public profiles or reuse ideas.
- Without `LLM_API_KEY`, document extraction, the AI Match Advisor, reuse explanations and SymbioGuide replies are unavailable. Each shows a clear message, and manual forms and matching still work.
- There is no admin UI for `spcb_authorised` yet; an admin sets it in the database.
- Rate limits (chatbot, callbacks) and the OSRM and advisor caches are in memory, so they reset on restart and are per process.
- The public `router.project-osrm.org` and `meet.jit.si` servers are for demos. Production needs your own OSRM and JaaS or a self-hosted Jitsi (the public server limits embedded calls).
- The Kannada and Hindi strings need review by a native speaker.
- The official PostGIS image is amd64-only, so it runs under emulation on Apple silicon.

## 3-minute demo script
Before you start: run the setup and CSV import, set `LLM_API_KEY`, and have a real SDS or test-report PDF of a by-product (for example, a fly ash SDS published by its producer). Use two browsers, or one normal and one private window.

| Time | Step |
|---|---|
| 0:00 | **Landing page**: "One factory's waste. Another factory's raw material.", with live counts from the database. |
| 0:15 | **Sign up as a supplier**: pick the factory location on the map. The dashboard shows KPI cards and the **Next best action**. |
| 0:35 | **New listing → Upload SDS or test report**: the SDS is read by AI. Fields carry an **AI** tag; hover it to see the source snippet. Review, set a price and quantity, and publish. |
| 1:00 | In the second window, **sign up as a buyer** nearby. **Post a need** for the same material with a quantity and a spec range. |
| 1:20 | **View matches**: cards with score ring, delivered ₹/tonne and km. Open **Details and reasons**: ✓ / ? / ! reasons, a material vs freight cost bar and sources. Show the **AI Advisor** card and, if no single supplier covers the quantity, the **Combined option** with its **Shared truck** route and saving. |
| 1:50 | **Request quote**, which opens the deal room: 3 columns and a status stepper. Chat live between the two windows. |
| 2:10 | **Supplier sends a quote → buyer accepts**: contacts and **Chat on WhatsApp** appear only now. |
| 2:25 | **Create deal summary**, both sides accept, then **Mark delivered** and rate each other. The trust score updates. |
| 2:45 | Ask **SymbioGuide** "What should I do next?" (it answers with links to your own pages). Then ask "Is this material safe for my process?" (it refuses and points to test reports and SPCB). Show the **Symbiosis map**. |
| 3:00 | Done. |

The same path runs automatically through the API in `backend/tests/test_flow.py`.

## Progress

### P2 — Database schema ✅
- SQLAlchemy models in `backend/app/models/` (accounts, catalogue, deals) for: users, companies, facilities, data_sources, materials, listings, requirements, extractions, enquiries, messages, quotes, meetings, deals, ratings, alerts.
- One Alembic migration (`backend/alembic/versions/…_initial_schema.py`):
  - enables PostGIS and creates native PostgreSQL enums;
  - `facilities.location` is `geography(Point,4326)` with a GIST index;
  - GIN index on `materials.aliases`, plus indexes on foreign keys and status columns;
  - check constraints for non-negative quantities and prices and for 1–5 ratings.
- Pydantic v2 schemas for every table in `backend/app/schemas/`. `GeoPoint` converts lat/lng to and from PostGIS.
- Missing values stay `null` (no defaults that invent data).
- **Try it:** `alembic upgrade head`, then `psql -d symbiomatch -c '\dt'`. `pytest` checks the tables, the GIST index, the location round-trip and an `ST_DWithin` radius search.

### P3 — Auth and role dashboards ✅
- `POST /auth/signup` creates the company, the main facility (with map-picked lat/lng) and the user. `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` and `GET /auth/session` are also available.
- JWTs are signed with bcrypt-hashed passwords behind them. The JWT is stored in an **httpOnly cookie**, not localStorage, and a `Bearer` header also works. `require_role()` returns 403 for the wrong role.
- Frontend: signup with role cards and a MapLibre click-to-pick location (© OpenStreetMap contributors), a login page, and a redirect by role.
  - `/supplier` tabs: My Listings, Enquiries, Nearby Buyers, Deals.
  - `/buyer` tabs: My Requirements, Matches, Enquiries, Deals.
  - Visiting the other role's dashboard redirects you to your own.
- `pytest`: signup, login and me; duplicate email; admin signup blocked; wrong password; tampered token; **403 role guard in both directions**.

### P4 — Public profiles (import and claim) ✅
- `data/public_profiles.csv` is header only. `app/seed/import_public.py` validates each row. It creates unclaimed companies and facilities, `data_sources` and materials (deduplicated by name, case-insensitive), plus `unclaimed_public` listings, converting the annual quantity to a monthly one.
  - Price is always null.
  - A company name that is already claimed on the platform is never overwritten.
- `GET /profiles` and `GET /profiles/{id}` show unclaimed profiles only.
- `POST /profiles/{id}/claim` (suppliers only) succeeds when the user's email domain matches the company domain, or when an admin approved that email through `PUT /admin/profiles/{id}/claim-rules`.
  - Personal email domains such as gmail are refused.
  - On success the user is linked to the company, its listings become **drafts** for review, and the placeholder company created at signup is replaced.
- UI: `/profile` shows a grey "Public data — Unclaimed" badge, a "Source: BRSR 2024-25" link, the hazardous badge, "Not provided" for missing values, and a "Claim this profile" button.
- `pytest` (26 tests) covers a header-only CSV (0 rows, no error), invalid-row reasons, idempotent re-import, material dedupe, the claim rules, 401/403/409 errors and the admin guard.

### P5 — AI document extraction with review ✅ (needs `LLM_API_KEY` to run for real)
- `services/llm.py` → `call_llm_json(prompt, schema)` is the only LLM entry point. Provider, key, model and timeout come from `.env`.
  - The call streams the response, retries once, then validates the JSON with Pydantic.
  - If no key is set it returns a clear 503 and does not retry.
- `services/extraction.py` reads PDFs with pypdf and DOCX files with python-docx.
  - Images get "please upload the document as a PDF".
  - Scanned PDFs with no text, broken files and files over 15 MB are rejected with plain messages.
  - The prompt maps SDS Section 3 to composition, Section 9 to properties and Section 2 to hazards.
- **No guessing:** every value comes with `source_snippet`. Any value whose snippet is not found word-for-word in the document (whitespace and case ignored) is **removed** and listed in `notes`.
- `POST /extract` (supplier or buyer) saves the file to `backend/uploads/` (gitignored) and stores an `extractions` row with `reviewed=false`.
  - `GET /extractions/{id}` and `PUT /extractions/{id}` work for the owner only. PUT saves the edited values, sets `reviewed=true` and keeps the original snippets.
- UI: `/supplier/extract` and `/buyer/extract` upload a file and show the `ReviewForm`.
  - Each field is editable, with the exact source text beside it.
  - Missing values show "Not provided". Composition rows can be added or removed.
  - A hazardous material shows the "Requires SPCB-authorised receiver" badge.
  - "Confirm" saves the review.
- `pytest` (41 tests) mocks the LLM in tests only. It covers:
  - valid, fenced, truncated, non-JSON and wrong-shape replies;
  - retry once, then fail;
  - snippet checks;
  - PDF and DOCX parsing and file-type errors;
  - upload → confirm, plus the owner-only check.

### P6 — Supplier listings ✅
- **My Listings → "Add by-product"** offers two ways:
  - **Upload SDS or test report.** Reading starts as soon as the file is chosen. The `ReviewForm` shows each AI-suggested value beside its source text, plus a "Listing details" section (facility, tonnes/month, optional ₹/tonne). **"Publish listing" is the only click needed after upload.** It confirms the review (`reviewed=true`) and creates an **active** listing linked to the document. "Save as draft" does the same but keeps the listing as a draft.
  - **Fill in the form.** Material, category, facility, quantity, optional price, hazardous yes/no, composition rows, properties and an optional document.
- Quantity is prefilled only when the document itself states tonnes per month. Otherwise it shows "The document states 500 kg. Enter tonnes per month yourself." There is no unit conversion and no guessing.
- Endpoints (supplier only; another company's listing returns 404):
  - `GET/POST /listings`, `GET/PUT/DELETE /listings/{id}`, `PATCH /listings/{id}/status`;
  - `POST/GET /listings/{id}/document` (file saved in `backend/uploads/`, only the path is stored in the DB);
  - `GET /facilities` lists your company's facilities.
- Status is `draft` → `active` → `closed` (and can be reopened). `unclaimed_public` stays reserved for imported public data.
- A listing can't be deleted once a buyer has enquired about it; close it instead.
- Creating from a document requires the extraction to be **reviewed** and owned by you (code.md §4.8). `listings.extraction_id` (new migration) keeps the link to the source snippets.
- A hazardous listing shows **"Requires SPCB-authorised receiver"** on the card, edit page and form (shared `HazardBadge`).
- `pytest` (55 tests in total) covers CRUD, validation, the 403 role guard, own-listings-only access, the unreviewed-extraction block, the delete guard, and document attach, replace and cleanup.
- **Try it:** log in as a supplier → My Listings → **Add by-product** → **Upload SDS or test report** → choose a PDF → check the values, enter tonnes/month → **Publish listing**. You need `LLM_API_KEY` in `.env` for the read step. Without it you get a clear 503, and the manual form still works.

### P7 — Buyer requirements ✅
- **My Requirements → "Post a need"** offers two ways:
  - **Fill in a simple form:** material (optional), category, tonnes/month, optional maximum ₹/tonne, maximum distance (**default 150 km**) and required ranges.
  - **Upload a requirement spec:** the `ReviewForm` shows each AI-suggested value beside its source text. "Post and see matches" confirms the review and posts the requirement in one click.
- Required ranges are stored in `spec` jsonb as `{"moisture_pct": {"max": 10}, "SiO2_pct": {"min": 35}}`. Every range needs a minimum, a maximum or both, and the minimum can't be above the maximum.
  - From a spec sheet, the confirmed composition ranges become required ranges (SiO2 ≥ 35 % → `SiO2_pct {min: 35}`).
  - Properties the document states (e.g. "moisture 10 %") are offered with **blank** bounds. Whether that is a minimum or a maximum is the buyer's call, not the AI's.
- **After saving, the buyer lands on `/buyer/requirements/{id}/matches`.** That page shows the requirement, the "Potential match — companies must verify technical suitability" line, and an empty state until P8 adds matching. The dashboard's Matches tab links to each open requirement.
- Endpoints (buyer only, 403 otherwise; another company's requirement returns 404):
  - `GET/POST /requirements`, `GET/PUT/DELETE /requirements/{id}`, `PATCH /requirements/{id}/status` (`open`/`closed`);
  - delete is blocked once enquiries exist (close it instead).
- New migration: `requirements.material_name` (what the buyer typed) and `requirements.extraction_id`. `material_id` is linked only when the name matches a catalogue material or alias. Buyers never create catalogue materials.
- Shared helpers: `services/facilities.py`, `services/materials.py` (`find_material` by name or alias) and `extraction.reviewed_extraction`. `GET /facilities` moved to the dashboard router (both roles).
- `/buyer/extract` was removed; the upload path in "Post a need" replaces it.
- `pytest` (73 tests in total) adds: spec range rules, alias lookup, CRUD, the default distance, validation, the 403 and own-only checks, the unreviewed-extraction block and the delete guard.
- **Try it:** log in as a buyer → **Post a need** → **Fill in a simple form** → category, tonnes/month → **Post and see matches**.

### P8 — Matching engine with reasons ✅
- `services/matching.py` is rules-based, with no AI and no black box. `GET /requirements/{id}/matches` (buyer, own requirements only) returns the top 20.
- **Candidates:** `active` and `unclaimed_public` listings whose facility is within the requirement's maximum distance in a straight line (`ST_DWithin`). The buyer's own company is left out.
  - Listings of an unrelated material (not the same material, not an alias, not the same category) are not candidates. Showing them would be misleading.
- **Score 0–100.** Each rule's points are returned in `breakdown` and shown under "All reasons and points".

  | Rule | Points |
  |---|---|
  | Material | same material 35; alias or same category 20 |
  | Quantity | 20 × share of the buyer's tonnes/month covered (0 when not provided) |
  | Spec | 25 shared equally by the required ranges: met = full share, not provided = half; none set = 25 |
  | Distance | 10 at the buyer's facility, falling to 0 at the maximum distance |
  | Trust | trust score (0–5) scaled to 10; 5 (neutral) when there are no ratings yet |
- **Reasons** in plain English, for example "Same material: Fly ash", "Quantity 400 t/month covers 80% of need", "Moisture 8% ≤ 10% max", "SiO2 not provided — verify".
  - Spec values come from the listing's properties (`moisture_pct`) or its composition (`SiO2_pct` ↔ component "SiO2").
  - A range that is only partly inside the requirement counts as "verify", not as a fail.
- **Hard fail:** a listing whose value is clearly outside a required range is excluded. It is counted in `excluded` with the reason, e.g. "Moisture 14% is above the 10% maximum".
- **Hazardous** listing and the buyer is not `spcb_authorised`: the match is kept, with a warning reason at the top. It is a warning, not a penalty.
- **Alerts:** whenever a listing is saved or set as `active`, every open requirement it matches with a score ≥ 60 gets an alert for that company's buyers (no duplicates). The alerts are stored; showing them is part of P14.

### P9 — Road distance and delivered cost ✅
- `services/routing.py` calls the OSRM `/table` API, one buyer to N suppliers, with `OSRM_URL` from `.env` and an 8 s timeout.
  - If routing fails, or OSRM finds no road, it falls back to straight line × 1.3. That result is flagged as estimated, the UI says "estimated — routing unavailable", and no travel time is given (we don't guess a speed).
  - Real OSRM results are cached in memory by coordinate pair.
- `services/cost.py`:
  - freight / t = road km × `FREIGHT_RATE_PER_TONNE_KM` (shown as "Assumption");
  - delivered / t = price + freight ("Price on request" when the supplier gave no price; freight is still shown);
  - monthly cost = delivered / t × the buyer's tonnes/month.
- `?sort=score` (default) or `?sort=delivered_cost`. When sorting by cost, priced matches come first, cheapest first, then "Price on request" matches by score. Re-sorting happens within the top 20.

### P10 — Buyer Matches page (map, cards, compare) ✅
- `/buyer/requirements/{id}/matches`:
  - **Left:** ranked cards with company, city, an "On SymbioMatch" or "Public data — Unclaimed" badge, score, the top 3 reasons (warnings always shown), delivered ₹/t, road km, travel time, material ₹/t, freight ₹/t, Source link and the hazard badge. A sort toggle switches between **Best match** and **Lowest delivered cost**.
  - **Right:** a MapLibre map with your facility pin and numbered supplier pins. Clicking a pin highlights its card. "© OpenStreetMap contributors" is shown.
  - **Compare:** the top 3 are ticked by default and you can change the selection (up to 3). **Compare selected** opens a table of material price, freight, delivered cost, monthly cost, road distance, travel time, quantity, spec fit, trust score and match score.
  - The disclaimer "Potential match — companies must verify technical suitability." and the freight "Assumption" note are on the page.
  - **Request quote** (`POST /enquiries`, buyer only) opens an enquiry for that listing and requirement. Asking twice returns the same enquiry.
  - For unclaimed public profiles, "Request quote" is disabled (409 from the API). **Invite this company** copies a claim link (`/profile#company-{id}`).
- The badge says "On SymbioMatch" rather than "Verified": code.md §8 forbids claiming verification we don't do.
- `pytest` (91 tests in total) adds: exact, alias and category, unknown-spec, failed-spec, hazardous and no-spec scoring cases; spec checks; cost math and null price; OSRM parsing, caching and fallback; the matches endpoint (ranking, exclusion, cost, sort, own-only and 403); quote requests (unclaimed 409, duplicates, drafts); alerts (threshold, no duplicates).
- **Try it:** log in as a buyer → Matches tab → **View matches** (1) → **Compare selected** (2) → **Request quote** (3). There must be active listings of the same material or category within range; the matches page shows a clear empty state otherwise.

### P11 — Deal room: live chat and shared files ✅
- **Request quote** now opens an enquiry with a first automatic message holding the delivered-cost estimate. The estimate is worked out as on the Matches page: listed price + road km × the freight rate ("assumption").
- `/deals/{enquiryId}` is shared by buyer and supplier:
  - **Top:** a status bar: Enquiry → Quote → Sample test → Terms agreed → Delivered.
  - **Chat:** a live WebSocket at `/ws/enquiries/{id}`. The login JWT (cookie or `Authorization` header) is checked on connect. Only the two companies in the enquiry can join, and other websites' origins are refused. Messages are saved in the DB and history loads when you open the room. The socket reconnects on its own.
  - **Files:** **Attach file** shares a PDF, image, Word, Excel, CSV or text file. Files are saved in `backend/uploads/`; the DB stores only the path. A **Shared documents** list sits beside the chat.
  - Contact details (login emails) stay hidden until a quote is accepted (code.md §5).
- The supplier and buyer **Enquiries** tabs list each enquiry with the other company, status, last message and an **unread** count.
- Anyone else gets 404 on the messages, files and enquiry, and can't join the socket.

### P12 — Quotes, calls, meetings, sample test ✅
- **Send quote** (supplier only): price per tonne, quantity, freight paid by, valid until. One pending quote at a time. The buyer can **Accept** or **Reject** it. Accepting moves the status to Quote and reveals contact details to both companies.
- **Start call:** creates a unique, unguessable room name and opens Jitsi (`JITSI_DOMAIN`) in a modal with a **Video / Voice only** toggle. **Open meeting in new tab** is always there as the fallback. The other company gets a **Join call** button in the chat.
- **Schedule meeting:** a date/time picker saves a `meetings` row, posts a note in the chat, and offers **Add to calendar (.ics)** with the meeting link.
- **Move to Sample test** (either company, from Quote) takes a note.
- Status rules live in `services/deals.py` (`TRANSITIONS`): Quote is reached only by accepting a quote, and Terms agreed only by both companies accepting the deal summary.
- With `meet.jit.si`, the free public server limits embedded calls. For production, set `JITSI_DOMAIN` to a JaaS or self-hosted domain.

### P13 — Deal summary, delivery and ratings ✅
- **Create deal summary** (after a quote is accepted):
  - Fills in material, quantity, price and freight terms from the accepted quote.
  - Fills in the delivery schedule from the buyer's requirement.
  - Payment terms are left for the companies to write.
  - All of these can be edited. Editing clears both acceptances.
  - The platform fee = deal value × `PLATFORM_FEE_PERCENT` and is labelled "Assumption".
- **Printable summary** (`/deals/{id}/summary`): "Deal summary / Letter of Intent — not a legal contract." **Download PDF** uses the browser's print dialog.
- Both companies click **Accept terms**, and the status becomes Terms agreed.
  - Accepting twice is refused.
  - A hazardous material is blocked unless the buyer's company is `spcb_authorised`. There is no screen for setting that yet; an admin sets it in the database.
- **Mark delivered** (from Terms agreed). After that, each company can rate the other once: quality, timeliness and communication, 1–5, plus an optional comment.
- `trust_score` = the average of the ratings a company has received, where each rating counts as the mean of its three scores. It is null with no ratings. It is shown on match cards, the compare table, profiles, the dashboard company card and the deal room.
- The supplier and buyer **Deals** tabs list deals with deal value, platform fee and status.
- `pytest` (115 tests in total) adds:
  - status transitions, allowed and blocked;
  - fee calculation, rounded half-up to the paisa;
  - the `.ics` format;
  - non-parties refused by the API and the socket;
  - live chat and file sharing between the two sockets;
  - quotes and contact reveal;
  - calls and meetings;
  - accepting twice;
  - the hazardous block;
  - one rating per deal and trust-score updates.
- **Try it:** use two browsers (or one normal window and one private window), one logged in as the buyer and one as the supplier.
  1. Buyer: Matches → **Request quote** → **Open deal room**.
  2. Supplier: Enquiries tab → open the enquiry.
  3. Chat and attach a PDF.
  4. Supplier: **Send quote**. Buyer: **Accept quote**.
  5. **Start call** and **Schedule meeting**, then download the .ics.
  6. **Create deal summary**, fill in the payment terms, and both click **Accept terms**.
  7. **Mark delivered**, then rate.

### P14 — Nearby Buyers, alerts, company profiles, savings ✅
- **Supplier → Nearby Buyers** (`GET /supplier/nearby-buyers`, supplier only):
  - The P8 matching rules run in reverse. Your **active** listings are matched against **open** requirements within **150 km** of your facility that are also within the buyer's own maximum distance.
  - The score is the same one the buyer sees. The reasons are worded for the supplier, e.g. "covers the buyer's full need", "Your trust score". A hazardous listing warns when the buyer is not SPCB-authorised.
  - A requirement whose required range your listing fails is left out.
  - Each requirement appears once, with your best-fitting listing.
  - The tab shows a ranked list and a MapLibre map: your facilities as dark pins and buyers as numbered pins. Each card has the score, top reasons with "All reasons and points", the tonnes needed, max price, straight-line distance, the buyer's trust score, and a link to the buyer's profile, or **Open deal room** once they have asked for a quote.
- **Alerts bell** for both roles, in the dashboard header (`GET /alerts`, `POST /alerts/{id}/seen`, `POST /alerts/seen`):
  - **Buyers** get an alert when a new active listing matches an open requirement with a score of 60 or more (from P8).
  - **Suppliers** now get one when a requirement is posted, edited or reopened and one of their active listings within 150 km matches it with a score of 60 or more.
  - The bell shows the number of unseen alerts. Opening an alert marks it as seen and takes you to the match. **Mark all as seen** is also available.
  - Alerts about a closed listing or requirement are hidden. Another user's alert returns 404. The bell refreshes every minute.
- **`/profile/{companyId}`** (`GET /companies/{id}`, any logged-in user):
  - Shows company info, the trust score and SPCB status, facilities, listings with Source links, a Sources list, and ratings received (averages and the latest comments, without the rater's name).
  - A claimed company shows only its **active** listings, never drafts. An unclaimed company shows its public-record listings, its public address, and **Claim this profile**.
  - The badge says **"On SymbioMatch"** / **"Public data — Unclaimed"** rather than "Verified", as on the match cards (code.md §8: no verification claims).
  - Company names on match cards and Nearby Buyers cards link to the profile. The dashboard header has a **Company profile** link, and each public profile has a **Full profile** link.
- **Savings cards**, shown only after you type in your own figure. The figure is not saved:
  - **Buyer Matches page:** "What you pay per tonne today" → **Raw material saved per month** = (your price − delivered ₹/t) × your tonnes/month (`?current_price=`). The card shows the best saving and each match card shows its own. Matches with "Price on request" get no figure, and a dearer match shows "₹X more than today".
  - **Supplier Nearby Buyers:** "What you pay per tonne to dispose of it today" → **Disposal cost avoided per month** = your disposal ₹/t × the tonnes that would move, which is the smaller of your supply and their need (`?disposal_cost=`).
- `components/match-map.tsx` became the shared `components/pin-map.tsx`, and the claim button moved to `components/claim-button.tsx`. No table changes, so there is no new migration.
- `pytest` (126 tests in total) adds:
  - the savings and disposal math, including null and negative cases;
  - reasons worded for the supplier with the same score;
  - the nearby-buyers rules: the 150 km cap, the buyer's own distance, failed specs, closed requirements, one entry per requirement, the deal-room link, `disposal_cost`, and 403 for buyers;
  - supplier alerts: active listings only, no duplicates, and the 60-point threshold;
  - the alerts API for both roles: titles and links, seen and mark-all, 404 on another user's alert, stale alerts hidden, 401;
  - the `current_price` saving;
  - claimed and unclaimed company profiles.
- **Try it:**
  - **Supplier:** have an **Active** listing.
  - **Buyer:** within 150 km, post a need for the same material. The supplier's bell shows "New nearby buyer…".
  - **Supplier:** open the **Nearby Buyers** tab to see the buyer on the map and in the list with reasons. Enter a disposal cost and click **Show savings**.
  - **Buyer:** activate another matching listing as the supplier, and the buyer's bell shows "New match…". On the Matches page, enter your current price and click **Show savings**. Click a company name to open its profile.

### P16 — AI Match Advisor ✅
- `services/advisor.py` takes the **top 5 matches** already computed by `matching.py` and `cost.py`. For each one it sends only these values to `call_llm_json`:
  - option number and listing id;
  - score and reasons;
  - material, freight and delivered ₹/t;
  - road km, and whether it is an estimate;
  - quantity, missing spec fields, hazardous flag and trust score.
  - It also sends the buyer's tonnes/month, max price and the freight rate. **Company names are never sent.**
- The prompt's rules:
  - use only the given numbers, exactly as written, and never calculate new ones;
  - never judge technical suitability;
  - always mention missing data;
  - refer to "Option N".
- **Checks on the reply.** Any part that fails is dropped and counted:
  - Every number in the summary, pros, cons, next steps and questions must appear in the input. "SiO2" isn't read as a number, and a rounded or totalled figure fails.
  - `best_pick_listing_id` and each `per_option` listing id must be one of the 5 options. Duplicates are dropped.
  - The summary must be at most 80 words.
- **`GET /requirements/{id}/advice`** (buyer, own requirements only):
  - Cached in memory for **10 minutes**, keyed by a fingerprint of the input. Any change to the matches (new listing, price, score…) regenerates it at once.
  - When the LLM is not set up or fails, or nothing passes the checks, it returns `advice: null` and the Matches page hides the box. The matches themselves are unaffected.
- **UI:** an **AI Advisor** card at the top of the Matches page contains:
  - the summary;
  - the suggested pick, highlighted, with **Show this match**; that card also gets an "AI suggested pick" badge;
  - pros and cons per option;
  - **Questions to ask**;
  - the label "AI suggestion based on estimates — verify before deciding.";
  - a note when parts were removed for using figures not on the cards.
- `pytest` (134 tests in total) adds: a hallucinated number dropped while true numbers are kept, a rounded number dropped, a fake listing id dropped, the 80-word limit, only numbers sent (no company name), caching and regeneration when matches change, 10-minute expiry, LLM failure and bad JSON giving `advice: null` while matches still return 200, no LLM call without matches, and 403/404.
- **Try it:** set `LLM_API_KEY` (with `LLM_PROVIDER=gemini` or `anthropic`, and `LLM_MODEL`) in `.env`. As a buyer, open **View matches**: the AI Advisor card appears above the list, and its figures match the cards. Without a key the card is simply not shown.

### P17 — Help centre, support tickets and SymbioGuide ✅
- **code.md §9 "Chatbot rules"** added: answer only from `content/faq.json` and the user's own data; refuse material safety/compatibility, legal and price advice; never reveal other users' data; never act, only return link buttons; at most 120 words; reply in the selected language (en/kn/hi).
- **`content/faq.json`**: 16 questions tagged `supplier`, `buyer` or `both` (listing, SDS/test report upload, Unclaimed profiles and BRSR sources, claiming, matching, Nearby buyers, AI Advisor, delivered cost, hidden contacts, deal room, fees, hazardous rules, ratings, privacy, support). The answers describe only how the app works; there are no invented figures.
- **`/help`** (suppliers and buyers): searchable FAQ accordion filtered by role, a **Contact support** form, and **Your tickets** with status. A "Help" link sits in the dashboard header.
- **Support tickets**: table `support_tickets` (Alembic migration `e7a3b9d4c215`) with category `account|listing|deal|bug|other` and status `open|resolved`.
  - `POST /support/tickets` and `GET /support/tickets`: suppliers and buyers, own tickets only.
  - `GET /admin/support/tickets?status=` and `POST /admin/support/tickets/{id}/resolve`: admin only (403 for others).
  - **`/admin/support`**: the admin page to read and resolve tickets. Admins now land here after login.
- **SymbioGuide** (`services/assistant.py`, `POST /assistant/chat`): a floating "Ask SymbioGuide" button on every logged-in supplier and buyer page.
  - The system prompt holds the role, the role's FAQ, and only the user's own data: counts of listings/requirements/enquiries/deals, their 5 most recent items with ids, and the current page.
  - Safety/compatibility, legal and price questions are refused **before** any LLM call, with a fixed reply in the chosen language.
  - It returns `{reply, actions:[{label, href}]}`. Every href is checked against the real app routes for that role, and ids must be the user's own (their requirement, listing, deal or company). Anything else, such as outside links, the other role's pages, other users' ids or unknown tabs, is dropped. At most 3 buttons.
  - The reply is cut to 120 words. When the model is unsure, fails, or is not set up, the widget shows a **Raise a support ticket** button that opens `/help#contact`.
  - Language selector (English / ಕನ್ನಡ / हिन्दी) and 3 starter chips per role. The fixed Kannada and Hindi texts should be checked by a native speaker.
  - **20 messages per user per hour** (429 after that). The counter is in memory, so it is per backend process.
  - Chat history is kept in the browser tab's `sessionStorage` only; the server stores nothing.
- `pytest` (147 tests in total) adds: refusal of "Is this material safe for my process?" with no LLM call (also in Kannada), invalid hrefs dropped (outside link, other role, another user's requirement, unknown tab), no other user's data in the prompt, the 120-word cut, unsure and failure offering a ticket, the hourly rate limit, every FAQ link being a real route, and ticket access by role (own tickets only, admin-only list and resolve).
- **Try it:** log in as a supplier or buyer and open **Help** in the header. Search the FAQ and send a ticket. Press **Ask SymbioGuide** and try a starter chip, or ask "Is this material safe for my process?" to see the refusal. Answers need `LLM_API_KEY` in `.env`; without it SymbioGuide says it is unavailable and offers a ticket. To resolve tickets, create an admin with `python -m app.seed.create_admin you@example.com` (from `backend/`), log in and open `/admin/support`.

### P18 — Reuse ideas, local resources, symbiosis map, combined suppliers, small producers ✅
- **Migration `9c5670c52ffb`**: new table `reuse_pathways(id, material_category, use_case, receiving_industry, reference_url, notes)`; `listings.allow_cluster_pooling` (default true), `listings.available_months`, `listings.photo_path`; `companies.producer_scale` enum `enterprise|sme|micro_rural` (default enterprise); `enquiries.group_id`.
- **Reuse ideas** (supplier). Ideas only: never recipes or compatibility verdicts.
  - `data/reuse_pathways.csv` is created **header only**. The team fills it from reference sources and imports it with `python -m app.seed.import_reuse_pathways` (from `backend/`). Rows without a `reference_url` (or with a non-http one) are skipped and reported. Re-importing is safe.
  - `GET /listings/{id}/reuse-ideas`: pathways for the listing's material category, each with its reference link, the label "Reuse idea from reference source — needs technical trial.", and real companies within 150 km whose industry equals the receiving industry (signed-up or public profiles, marked Unclaimed).
  - The LLM gets only the CSV row and writes a 2-line explanation. The text is dropped if it has more than 2 lines, a number not in the row, or a recipe/verdict word ("ratio", "safe", "compatible", "approved", …). Without the LLM, the row itself is shown.
  - On the listing page, under **Reuse ideas**; every listing card links there.
- **Local resources** (buyer): `GET /facilities/{id}/local-resources` and the **Local resources** dashboard tab. By-products within 50 km grouped by category: number of listings (public ones counted separately), total t/month of the quantities given, how many have no quantity, average delivered ₹/t of the priced listings (road distance from `routing.py`, cost from `cost.py`), nearest road km.
- **Symbiosis map** (`/map`, header link for both roles, `GET /symbiosis-map`): your own company's enquiries and deals as supplier → buyer lines, coloured by stage (in discussion / agreed / delivered), with totals of tonnes in each. Tonnes come from the deal summary, else the latest quote; enquiries without a quote are counted separately, not guessed. Other companies' flows are never shown.
- **Combined suppliers** (`matching.combine_suppliers`, `GET /requirements/{id}/combined`). If no single active match covers the buyer's tonnes/month, the best set of up to 3 active, pooling-allowed listings with a stated quantity (failed-spec listings are already excluded) that together cover it:
  - "Best" means fewest suppliers, then the highest total score, then the lowest weighted delivered cost.
  - Tonnes are allocated in score order. Each supplier delivers separately (no multi-pickup routing).
  - A **Combined option** card sits on top of the Matches page with each part, the tonnage-weighted delivered ₹/t, and "Quality may vary — test each supplier's material separately."
  - **Request quotes from all** (`POST /enquiries/group`) opens one enquiry per supplier sharing a `group_id`. Every listing is checked first, so either all are sent or none is.
  - Suppliers can opt out with "Buyers may combine this with other suppliers" on the listing form.
- **Small producers**:
  - Signup has a third option, **Small producer / farmer group** (supplier with `producer_scale = micro_rural`). It lands on `/supplier/listings/simple`, a big-button form in English, Kannada and Hindi (JSON dictionaries in `frontend/lib/locales/`).
  - The form: material from a list (rice husk, coconut husk, coffee husk, bagasse, areca husk, other → category "Agricultural residue"), tonnes/month, available months, pickup point on the map (or "Use my location"), optional photo.
  - No SDS is needed (`POST /listings/simple`, `POST/GET /listings/{id}/photo`). The listing goes live with "Price on request". Buyers see the badge **"No lab report — sample test needed"** until a document is attached.
  - The Kannada and Hindi texts should be checked by a native speaker.
- SymbioGuide's link allow-list and the FAQ cover the new pages (`/map`, `/buyer?tab=local`, `/supplier/listings/simple`).
- `pytest` (162 tests in total) adds:
  - a pathway without a reference is skipped;
  - the 150 km radius and industry filter for reuse companies, and only the CSV row being sent to the LLM;
  - explanation checks;
  - the 50 km radius and grouping for local resources;
  - combinations: best set, at most 3, none if impossible, opt-out and active-only respected, weighted cost;
  - group quotes are all or nothing;
  - the map shows only your own flows;
  - a micro_rural listing saves without an SDS, plus the photo upload.
- **Try it:**
  - Sign up as **Small producer / farmer group**, switch the form to ಕನ್ನಡ, tap a material, a quantity, months and a map point, then **ಪಟ್ಟಿ ಮಾಡಿ**.
  - As a buyer, open **Local resources** and a requirement's **View matches**. A combined option appears when no single supplier covers the need.
  - Open **Symbiosis map** from the header.
  - Reuse ideas appear once `data/reuse_pathways.csv` has rows and is imported.

### P19 — Shared truck, callbacks, WhatsApp ✅
- **Shared truck** (on the Combined option card). Real OSRM only:
  - `routing.shared_trip` calls OSRM `/trip` (`source=first`, `destination=last` = the buyer's facility, `roundtrip=false`) to order the pickups.
  - The card shows the pickup order on a map with the road line, shared-truck km against separate-trucks km (the sum of each supplier → buyer), freight ₹/t both ways at `FREIGHT_RATE_PER_TONNE_KM`, and the saving %.
  - **Truck capacity (t)** input (default 20). When the combined load is bigger, it shows "Needs N trips" and multiplies.
  - Each trip is costed as a full truck: rate × capacity × km. With full loads this equals the usual freight/tonne; part loads cost more per tonne, which is what sharing saves.
  - If OSRM fails, the shared-truck card is hidden and the separate costs stay. Label: "Estimate — actual freight depends on transporter quote."
- **Request a callback** (`POST /callbacks`, public, or logged in to link it to the account):
  - The form asks for name, mobile (Indian numbers, stored as +91…), preferred language en/kn/hi, preferred time and topic, in English, Kannada or Hindi.
  - It is saved as a `support_ticket` with category `callback` (migration `4b8e2d61a7f3`, which also allows tickets without a user). 5 per person (or IP address) per hour.
  - The button is on the home page, login, the dashboard header and Help, and is shown big on the small-producer screens.
  - `/admin/support` has a **Callback queue** tab (`?queue=callbacks`) with "Mark called". Callbacks stay out of the ticket list, and the support form can't create them.
- **WhatsApp**:
  - Companies can add a mobile number at signup or in the deal room (`PUT /company/contact-phone`, column `companies.contact_phone`).
  - "Chat on WhatsApp" (a `wa.me` link with a message naming the enquiry ID) and the phone numbers appear **only after a quote is accepted**, the same rule as emails.
  - Without the other company's number, WhatsApp asks whom to send it to.
- `pytest` (172 tests in total) adds:
  - the trip ordering parsed from an OSRM reply, plus the same against the real OSRM server (skipped only when it can't be reached);
  - capacity trips maths;
  - real OSRM failure (closed port), which hides the shared truck but keeps the separate costs;
  - phone normalising;
  - public and logged-in callbacks, the admin queue and "Mark called", and the callback rate limit;
  - WhatsApp hidden before acceptance (and with a quote only sent).
- **Try it:**
  - On a requirement where no single supplier covers the need, the Combined option shows the **Shared truck** route. Change the truck capacity to see "Needs N trips".
  - Press **Request a callback** on the home page, then see it under **Callback queue** as an admin.
  - In a deal room, add your WhatsApp number. After the buyer accepts a quote, **Chat on WhatsApp** appears.

### P20 (A4) — "Industrial Circular" restyle ✅
Restyle only: the same routes, API calls and rules. The look is original (no brand logos, colours or assets).
- **Tokens** live in `frontend/app/globals.css` `@theme`, because Tailwind v4 keeps its theme in CSS, not `tailwind.config`:
  - forest-green `brand` (#0F5132 at 700), a warm `accent` amber, slate greys and a `canvas` background #FAFAF7;
  - a 16px card radius, pill chips, `shadow-soft` and `shadow-lift`;
  - material family colours (biomass, mineral, metal, chemical, hazard) used only for chips and card banners;
  - Inter through `next/font`, and lucide-react icons.
- **Shared UI** in `components/ui.tsx`: Card, PageHeader, Pill, Chip, MaterialChip and MaterialBanner, ScoreRing, KpiCard, Skeleton, AiTag (with a source-snippet tooltip), Stepper, Drawer and FormSteps. Toasts are in `components/toast.tsx`.
- **Workspace shell** (`components/app-shell.tsx`), used by every signed-in area:
  - a sidebar with Dashboard, Listings or Requirements, Matches, Deals, Map and Help;
  - a top bar with help search, the alerts bell, a role badge and the account menu;
  - a bottom nav on mobile and a "Skip to content" link.
- **Dashboards** (`components/overview.tsx`): 4 KPI cards, a "Next best action" card and recent activity, built from the existing endpoints.
- **Matches**:
  - a card grid with a material banner, chips, a big delivered ₹/t, km and a score ring;
  - filter pills, sort, and a grid or map toggle;
  - a side drawer with ✓ / ? / ! reasons, a material vs freight cost bar and source links.
- **Deal room**: 3 columns (enquiry | chat | documents, quote, deal and meetings) with a horizontal status stepper.
- **Forms**: one column with step progress. AI-extracted fields carry an "AI" tag that shows the source snippet.
- **Landing page**: "One factory's waste. Another factory's raw material.", two role CTAs, how it works in 3 steps, and live counts from `GET /stats`.
- **Small additions needed for the restyle:**
  - `GET /stats` is public. It returns counts only (active listings, open requirements, claimed companies, unclaimed public profiles, tonnes delivered on completed deals) and never names a company.
  - `useApi(null)` waits without fetching.
- **Checked:**
  - Every page was loaded as each role at 1366px and 390px wide: no console errors, no failed requests, no sideways scroll.
  - Lighthouse accessibility scored 100 on all 31 page checks: focus rings, contrast, labels, headings, and underlined map attribution links.

### P21 (A5) — Final testing and demo readiness ✅
- **End-to-end test** `backend/tests/test_flow.py` runs the whole product through the HTTP API in one pass:
  - signup for both roles, then extraction from a PDF (an AI value without its snippet would be dropped) and a listing from the reviewed extraction;
  - a requirement, then matches with reasons and delivered cost, and the AI advisor;
  - the combined option with the shared truck (2 trips on a 20 t truck);
  - an enquiry, then a quote that is accepted: contacts and the WhatsApp link appear only then;
  - the deal summary accepted by both sides, delivered, rated by both sides;
  - a SymbioGuide reply that keeps only the user's own link;
  - the landing-page counts follow all of it.
  - Only the LLM provider call and the OSRM `/trip` reply are replaced in this test. A second test checks that `GET /stats` needs no login and leaves out drafts and unclaimed profiles. 174 tests in total.
- **Docker**: `docker-compose.yml` (PostGIS 16, backend, frontend), `backend/Dockerfile` (runs migrations on start; `pytest` works inside) and `frontend/Dockerfile` (`NEXT_PUBLIC_API_URL` set at build time).
- `.env.example` now lists every setting, including `JWT_EXPIRY_MINUTES`, `COOKIE_SECURE` and `ADMIN_PASSWORD`.
- **Pages checked** as each role (public, supplier, buyer, admin) at desktop and mobile widths: no console errors, no failed requests, no sideways scroll, and Lighthouse accessibility 100.
- **Dead code**: no unused files, TODOs, debug prints or mocks in app code. `.DS_Store` is no longer tracked.
- This README now covers features, Docker setup, data sources, assumptions, limitations and a 3-minute demo script.

### P22 — Deal success celebration ✅
- `components/success-celebration.tsx` is one reusable component (`variant`, `title`, `lines`, `actions`, `onClose`). It uses CSS keyframes and inline SVG only, with no new packages.
- **Delivered**: when the deal room sees the status change to Delivered (your own "Mark delivered", or the other company's through the live chat system message), both companies see a full-screen overlay. It shows:
  - a green circle that pops in, a check mark that draws itself, rings rippling outward, and a short burst of leaves and dots;
  - real deal data only: "Delivered!", "{quantity} t of {material} reused instead of wasted", buyer ← supplier, "Deal #{id} · {date}". A line whose value is missing is hidden.
  - "Rate {other company}" scrolls to the rating form and focuses it. It is hidden once your company has rated. Close, Esc or a click outside closes it, and it never closes by itself.
- **Terms agreed**: a smaller toast-sized card, "Terms agreed by both companies", with the same check and no particles. It closes after 6 s.
- **Shown once** per deal in each browser (`localStorage` keys `sm_celebrated_delivered_<id>` and `sm_celebrated_terms_<id>`). Opening a deal that is already delivered shows nothing.
- Accessibility:
  - The overlay is `role="dialog"` with `aria-modal`. Focus starts on the primary button and stays inside the dialog.
  - Screen readers hear it through an `aria-live="polite"` announcement.
  - `prefers-reduced-motion` shows the finished state with no ripples or particles.
- It fits a 360 px screen.
- **Try it**: open the same deal room as the buyer in one browser and as the supplier in another (or on two laptops). Accept the terms on both sides, then press "Mark delivered".

> The earlier prototype (with illustrative demo data, which code.md §4/§8 forbid) is kept for reference in `legacy/`. It is not part of the product.

### P23 — Gemini provider and Google Places address search ✅
- **Gemini** (`LLM_PROVIDER=gemini`, for example `LLM_MODEL=gemini-3.5-flash`) sits next to Anthropic in `services/llm.py`. It is the only file that changed for AI; extraction, the advisor, SymbioGuide and reuse explanations are unchanged.
  - Each call is one `generateContent` request over httpx, with `responseMimeType: application/json`. It also sends `responseJsonSchema` built from the same Pydantic model that validates the reply.
  - The key travels in the `x-goog-api-key` header, never in a URL or a log line. `LLM_TIMEOUT_SECONDS` applies.
  - Clear errors:
    - a rejected key (400 `API_KEY_INVALID`, 401 or 403) → "LLM key invalid", with no retry;
    - 404 → model not available;
    - 429 → rate limited;
    - timeout, unreachable, blocked, empty or cut-off reply, or invalid JSON → 502 or 504, retried once by `call_llm_json` as before.
  - **Check your key:** `cd backend && .venv/bin/python -m scripts.check_llm` makes one real call and prints `OK` or the exact error.
- **Address search** (`components/address-search.tsx`, `lib/google-places.ts`) sits above the map picker on **signup** and the **small-producer listing**, the two pages where a location is picked. The listing and requirement forms choose an existing facility, and the company profile has no location editor.
  - Typing shows Google Places suggestions labelled "powered by Google". Picking one moves the MapLibre pin there. The pin can then be dragged, or the map clicked, to correct it.
  - The map stays MapLibre with OpenStreetMap tiles.
  - Google's script loads only when the box is first used, and only if `NEXT_PUBLIC_GOOGLE_MAPS_KEY` is set (`frontend/.env.local`, or a Docker build arg).
  - With no key, the box is not shown. If Google rejects the key or the script fails, the box hides itself. Either way the plain pin picker and the latitude/longitude fields keep working.
  - The key needs **Maps JavaScript API** and **Places API (New)** enabled in Google Cloud, and should be restricted to your site's address.
- `pytest` (192 tests) adds the Gemini provider against an httpx `MockTransport` in tests only. It covers:
  - success with the schema sent and the key kept out of the URL;
  - a bad key (400 and 403) with no retry, and other 400s not reported as a key problem;
  - a 429 retried once, then reported;
  - timeout and unreachable;
  - invalid JSON, a reply that doesn't match the schema, and an unreadable body;
  - blocked, empty and cut-off replies;
  - a missing key making no call at all.

### P24 — Palette and motion polish ✅
Restyle only: no logic, API or route changes, and no new packages.
- **Palette** (tokens in `frontend/app/globals.css`):
  - primary forest green `#0F5132` with `#0B3F27` on hover, used for every primary button;
  - soft green fill `#E8F3EC`;
  - amber `#F59E0B` with dark text for calls to action on dark surfaces (for example "View matches" on the Next best action card);
  - text `#1E293B`, muted text `#64748B`, background `#FAFAF7`;
  - white cards with a 1px `#E7E5E0` border.
  - A soft green→teal wash appears only behind the landing hero and the dashboard header.
- **Motion** (150–200 ms, ease-out):
  - buttons, links, cards and navigation transition their colour, border and shadow; buttons press down 1px;
  - cards lift 2px with a deeper shadow on hover;
  - every page fades in;
  - the side drawer slides in, modals rise in, menus and the alerts list pop in, and toasts and SymbioGuide slide up;
  - map and page loading placeholders pulse as skeletons.
  - Everything that moves is inside `prefers-reduced-motion: no-preference`. With reduced motion, only the shadow and colour change.
- **Consistency**:
  - one card radius (16px) and pill buttons;
  - one action-button size (`px-4 py-2 text-sm`, 42 buttons aligned);
  - one focus colour.
- **Layout fixes**:
  - The deal room title no longer hides under the sticky top bar: `scroll-padding-top` on the page and a scroll margin on page headers.
  - The Deals tab no longer scrolls sideways on phones and tablets. A screen-reader-only table header escaped its scroll box; every scrolling table box is now `relative`.
- **Checked**:
  - 84 page views (every page as public, supplier, buyer and admin, at 360, 768 and 1440px): no console errors, no failed requests, no sideways scroll, no title under the top bar;
  - Lighthouse accessibility 100 (including colour contrast) on 16 key pages, desktop and mobile;
  - `npm run lint`, `npx tsc --noEmit`, `npm run build` and `pytest` (192) all pass.

### P25 — Deal-room calls: one room, secure-context handling, JaaS and HTTPS ✅
- **One room per deal.** Every "Start call" and every "Join call" in the same deal opens the same Jitsi room, `SymbioMatch-deal-<enquiry id>-<random secret>`. The secret is kept on the enquiry (new migration `a1c4e8f2b953`) and is not guessable. Before this, each press made a new room, so the two companies never met.
- **Join link per person.** `GET /enquiries/{id}/call?room=…` returns the call link for the person asking. It posts no chat message, and it works for the deal's call room and for its scheduled meetings. Anyone outside the deal gets 404, the same rule as every enquiry route.
- **Secure context.** Browsers only give camera and microphone to a secure page (https or localhost). On plain http over a network address the call window now says "Video calls need a secure connection" and makes **Open call in new tab** the main button. It no longer shows a dead iframe.
- **HTTPS for the LAN demo:** see the steps in *Known notes* below.
- **JaaS (8x8.vc) option.** With `JITSI_APP_ID`, `JITSI_JAAS_KEY_ID` and `JITSI_JAAS_PRIVATE_KEY_PATH` set, each person's link carries a short-lived RS256 token that makes them a moderator. `meet.jit.si` stays the default, and nothing changes when the JaaS settings are absent.
- **Phone call.** After a quote is accepted, the Companies card shows a `tel:` link to the other company's phone. Before that, only email and WhatsApp are shown, as before.
- **Chat "Join call" buttons** match the deal's call prefix, so a link opens the same room whichever message it comes from.
- **Tests:** `backend/tests/test_calls.py` covers one shared room and its secret, a non-member getting 404 on both the start and join endpoints, the JaaS URL and token claims (checked with a generated RSA key), and meeting rooms only opening when they belong to the deal. `test_deals.py` now expects one room per deal instead of a new one per call.
- **Tested here:** two participants on `https://<LAN IP>:3001` (self-signed certificate, with the certificate error ignored in the test browser). Both were on a secure page, both got the same room, both reached the Jitsi join screen, and the `tel:` links showed. The call then stopped at Jitsi's moderator wall (see Known notes). A real two-laptop call with audio and video both ways was **not** completed (see Known notes).

## Known notes

- **`meet.jit.si` blocks anonymous calls.** Tested on 2 Dec 2026, both in the iframe and in a normal tab: the first person to join sees "The conference has not yet started because no moderators have yet arrived" and waits. Two people who have no Jitsi login cannot start a call there. To make calls work, use one of these:
  1. **JaaS (8x8.vc)**, configured as above. This needs your JaaS app id and private key. The token code is in place and tested for its contents, but it has **not** been tested against 8x8.vc, because no JaaS account was available.
  2. **Self-hosted Jitsi** on your network, with `JITSI_DOMAIN` pointing at it.
  3. A workaround for now: one person signs in to Jitsi in the call window (or opens the link in a new tab and signs in), and then the other person joins.
- **Non-members get 404, not 403,** on call links, the same as every other enquiry route. A 403 would show that the enquiry exists.
- **Scheduled meeting links in calendar invites** (`.ics`) are plain links. Under JaaS, the person still gets their own token when they open the meeting from the deal room.
- **Two laptops need HTTPS** for the camera and microphone. Plain `http://<LAN IP>` only works for the chat, the calls open in a new tab.
  1. Create a certificate for your LAN address (repeat when the IP changes):
     ```bash
     mkdir -p certs && cd certs
     openssl req -x509 -newkey rsa:2048 -nodes -days 30 -keyout lan-key.pem -out lan.pem -subj "/CN=SymbioMatch LAN demo" \
       -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:<LAN IP>"
     ```
     The `certs/` folder is git-ignored. `mkcert` also works and avoids the browser warning, but it has not been tested here.
  2. `backend/.env`: `COOKIE_SECURE=true` and `CORS_ORIGINS=https://localhost:3000,https://<LAN IP>:3000`.
  3. `frontend/.env.local`: `NEXT_PUBLIC_API_URL=https://<LAN IP>:8000`.
  4. Backend: `cd backend && .venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000 --ssl-keyfile ../certs/lan-key.pem --ssl-certfile ../certs/lan.pem`
  5. Frontend: `cd frontend && npx next dev -H 0.0.0.0 -p 3000 --experimental-https --experimental-https-key ../certs/lan-key.pem --experimental-https-cert ../certs/lan.pem`
  6. Open `https://<LAN IP>:3000` on both laptops and accept the certificate warning. Chat switches to `wss://` on its own when the page is https.
  Both laptops must use the same address, because the login cookie does not carry across different addresses.
- **Two-laptop call test not done.** The call in the browser was tested with two participants on one Mac, using fake camera and microphone. A real two-laptop call with audio and video both ways for 3 minutes is still to be done, and it will hit the `meet.jit.si` limit above until a JaaS or self-hosted Jitsi is set up.
- **Browser warning in the console:** `Failed to load resource: net::ERR_BLOCKED_BY_CLIENT` comes from a browser extension blocking requests, not from the app.

## Reset to fresh data

For a clean demo, or to start over locally:

```bash
backend/scripts/reset_db.sh
```

- The database name comes from `DATABASE_URL` in `backend/.env`. Nothing is hard-coded.
- The script asks `Type RESET to delete ALL data in <dbname>:`. Anything other than `RESET` stops it, and nothing changes.
- Before deleting anything it saves a backup to `backups/backup_<timestamp>.sql` (git-ignored). If the backup fails, nothing is deleted.
- It uses Docker (`docker compose down -v`, then `up -d`) when the compose database is running, and local Postgres (`DROP` and `CREATE DATABASE`) otherwise.
- It then enables PostGIS, empties `backend/uploads/` (keeping `.gitkeep`), runs `alembic upgrade head`, and loads `data/public_profiles.csv` and `data/reuse_pathways.csv`.
- If a database has no rows in those CSV files, the reset leaves it empty. It doesn't invent companies.

After the reset:

1. Restart the backend (stop uvicorn, then start it again), so it drops its old connections.
2. Optional admin login: `cd backend && .venv/bin/python -m app.seed.create_admin you@example.com`.
3. On **every laptop** that used the app, clear this site's browser data, or use a private window. An old login cookie or saved chat can point at accounts that no longer exist.
4. Sign up again. Accounts, listings and deals from before the reset are only in the backup.

**Tests never touch this data.** `pytest` uses `TEST_DATABASE_URL` (for example `symbiomatch_test`), drops and recreates that database, and refuses to run if it is missing or is the same as `DATABASE_URL`.
