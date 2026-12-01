# SymbioMatch

B2B marketplace for industrial by-products in Mysuru and Bengaluru. Suppliers list by-products and buyers post requirements. The platform suggests matches, estimates delivered cost and runs a deal room.

Build rules: [`code.md`](code.md) · Build prompts: [`prompt.md`](prompt.md)

## Stack
Next.js (App Router) + TypeScript + Tailwind · FastAPI + Pydantic v2 + SQLAlchemy 2.0 + Alembic · PostgreSQL 16 + PostGIS · MapLibre + OpenStreetMap · OSRM · Jitsi

## Setup

### Local (no Docker)
Needs PostgreSQL with PostGIS, Python 3.11+ and Node 20+.

```bash
cp .env.example .env          # then set DATABASE_URL to localhost and a real JWT_SECRET
createdb symbiomatch
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --reload     # http://localhost:8000/docs
.venv/bin/pytest                            # creates and drops <db>_test
```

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

> The earlier prototype (with illustrative demo data, which code.md §4/§8 forbid) is kept for reference in `legacy/`. It is not part of the product.
