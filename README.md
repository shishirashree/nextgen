# SymbioMatch

**AI-powered industrial by-product discovery and exchange platform.**
*Find the right industrial resource. Discover nearby opportunities. Compare the true estimated sourcing cost.*

```
frontend/   Next.js 15 · React 19 · TypeScript · Tailwind v4 · shadcn-style UI (Radix) · Lucide · Recharts · MapLibre
backend/    Python · FastAPI · SQLAlchemy · GeoAlchemy2 · PostgreSQL + PostGIS · OSRM · Anthropic SDK (optional)
```

## Quick start

Prerequisites: PostgreSQL with PostGIS, Python 3.12+, Node 20+.

```bash
# 1. Database
createdb symbiomatch_app

# 2. Backend
cd backend
python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env               # set JWT_SECRET; optionally ANTHROPIC_API_KEY
.venv/bin/python -m app.seed --reset   # creates schema + loads labelled demo data
.venv/bin/uvicorn app.main:app --port 8000

# 3. Frontend (new terminal)
cd frontend
npm install
npm run dev                        # http://localhost:3000  (proxies /api → :8000)
```

Demo accounts (password `Demo@1234`), also available as one-click buttons on the sign-in page:

| Role | Email |
|---|---|
| Buyer | `buyer@demo.symbiomatch.in` (Kunigal Eco Bricks) |
| Supplier | `supplier@demo.symbiomatch.in` |
| Technical reviewer | `reviewer@demo.symbiomatch.in` |

## Main demo walkthrough

1. Sign in as **Buyer** → **Find Materials** → *Fill demo example* (500 t fly ash, ≤ ₹800/t, Kunigal, 100 km, moisture ≤ 5 %) → **Find potential matches**.
2. **AI Matches** shows ranked cards with the score breakdown, why each one matched, missing information and technical status. Click *4 same-material listings filtered out* to see why the others were excluded (over budget, outside radius, too little quantity, moisture too high).
   - *Boiler combustion residue* (Mandya) was listed as "Other". It is matched as **fly ash** from its description alone and labelled **Insufficient Information**.
3. **Route & cost** opens the map. Select a supplier to see the OSRM road route, distance, travel time and delivered-cost breakdown. The freight slider recalculates the cost as you move it.
4. **Compare top 4** → **Compare Suppliers**. Doddaballapur has the cheapest material (₹420/t). Nelamangala (₹560/t, much closer) wins on **estimated delivered cost** at about ₹788/t versus ₹810/t at ₹5/t/km.
5. **Request a Quote**. Sign in as **Supplier** → **Connection Requests** → Accept → Mark completed.

## How the core features work

**Matching (`backend/app/matching.py`, `normalize.py`)**
1. *Normalisation.* Each listing description and buyer request is mapped to a standard material, category, source process and physical form. The original text is kept unchanged.
   - If `ANTHROPIC_API_KEY` is set, Claude does this with structured output (`claude-opus-5-5`, low effort, server-side refusal fallback enabled).
   - Otherwise a deterministic keyword/regex engine runs. The UI always shows which engine produced the result. A rule-based result is never presented as an LLM result.
   - Only values explicitly written in the text are extracted, each with its source quote.
2. *Deterministic filters.* Category (declared or normalised), PostGIS geodesic radius, budget, quantity, and stated specs that break the buyer's limits.
3. *Weighted score.* Category 35, quantity 25, specification 20, price 10, location 10. Buyers can change these in Settings.
   - Missing specs score zero, never as met.
4. *Labels.* **Potential Match**, **Requires Technical Verification** or **Insufficient Information**. All matches are presented as preliminary.

**Routing (`routing.py`)**
- Road distance and duration come from OSRM; the default is the public `router.project-osrm.org` demo server, which you can change with `OSRM_BASE_URL`.
- If OSRM fails, the UI shows an explicit "route unavailable" state and leaves that supplier out of the cost ranking. Straight-line distance is used only for the radius filter and is always labelled "straight-line".

**Delivered cost (`frontend/src/lib/cost.ts`)**
- Freight per tonne = road km × rate. Delivered cost = material price + freight. Total = delivered cost × quantity.
- The rate (default ₹5/t/km) is labelled as a demonstration assumption everywhere it appears and is saved per user in `freight_settings`.

**Roles.** Every API route enforces the user's role and ownership: suppliers can edit only their own listings, only reviewers can post reviews, and only the receiving supplier can change a quote request's status. The UI hides navigation items the role can't use and shows a role-gate message on direct URLs.

## Database

PostgreSQL + PostGIS. Spatial columns are `geography(Point, 4326)`. Tables:

`users`, `industrial_facilities`, `material_categories`, `material_listings`, `material_specifications`, `buyer_requirements`, `match_results`, `connection_requests`, `technical_reviews`, `freight_settings`, plus `saved_suppliers`.

Check constraints cover roles, statuses, and non-negative quantities and prices. `python -m app.seed --reset` drops and recreates the schema.

## Demo data disclaimer

All companies, quantities, prices, specifications and documents in the seed data are **illustrative**. They are marked `is_demo` and shown with a **DEMO** badge.

Facility coordinates are approximate points near the named towns, not real addresses. The landing-page statistics are labelled illustrative pilot-scale figures. SymbioMatch never certifies chemical compatibility, safety or regulatory compliance.

## Notes and substitutions

- **shadcn/ui.** The components in `frontend/src/components/ui` are written in the shadcn pattern (Radix primitives + `cva` + Tailwind) instead of being generated with the shadcn CLI.
- **Schema management.** The tables are created with SQLAlchemy `create_all` from the seed script. Alembic migrations are not set up yet.
- **Production.** Change `JWT_SECRET`, run your own OSRM instance and tile server (the public ones are for light demo use only), and put uploaded documents in object storage.
