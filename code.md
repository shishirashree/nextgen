# code.md — SymbioMatch Build Rules

The AI coding assistant MUST read this file before every prompt and follow it. If a prompt conflicts with this file, this file wins. Ask before breaking a rule.

## 1. Product in one line
A B2B web marketplace in Mysuru and Bengaluru. **Suppliers** list industrial by-products, and **buyers** post material requirements. The system extracts data from SDS and test documents, matches suppliers to buyers, estimates route distance and delivered cost, and runs a deal room (chat, quote, call, agreement, rating). The platform earns a fee on deals that are completed on the platform.

## 2. Stack (do not change)
| Layer | Tech |
|---|---|
| Frontend | Next.js (App Router) + TypeScript + Tailwind CSS |
| Map | MapLibre GL JS + OpenStreetMap tiles (show "© OpenStreetMap contributors") |
| Backend | Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic |
| DB | PostgreSQL 16 + PostGIS (docker-compose) |
| Routing | OSRM HTTP API; base URL from env `OSRM_URL` |
| AI | Hosted LLM through ONE wrapper `backend/app/services/llm.py`; provider, key, and model come from env |
| Realtime chat | FastAPI WebSockets |
| Video/voice | Jitsi via JaaS (or self-hosted Jitsi) embedded iframe; base URL from env `JITSI_DOMAIN`. If embedding fails, fall back to an "Open meeting" link |
| Auth | JWT (access token), bcrypt passwords, role = `supplier` \| `buyer` \| `admin` |

## 3. Folder structure
```
symbiomatch/
  code.md  prompt.md  README.md  docker-compose.yml  .env.example
  data/public_profiles.csv        # real public data, filled by team
  backend/app/{main.py, config.py, db.py, models/, schemas/, routers/, services/, seed/}
  backend/alembic/  backend/tests/
  frontend/app/{(auth)/, supplier/, buyer/, deals/, profile/}
  frontend/components/  frontend/lib/api.ts
```

## 4. Data honesty (MOST IMPORTANT)
1. **Never invent companies, quantities, prices, or compositions.** All seed data comes ONLY from `data/public_profiles.csv`.
2. Every public number stores `source_type` (BRSR / SDS / EC_REPORT / KSPCB / COMPANY), `source_url`, and `source_year`. The UI shows these as a small "Source" link.
3. Public profiles are **Unclaimed** until a user claims them. Never show them as "active listings".
4. A missing value is `null` and the UI shows "Not provided". Never guess.
5. Freight rate and platform fee are **config values** labelled "Assumption" in the UI.
6. Every result says: "Potential match — companies must verify technical suitability."
7. Hazardous materials show the badge "Requires SPCB-authorised receiver". No hazardous deal can reach "Agreed" unless the buyer has `spcb_authorised = true`.
8. AI output is a **suggestion**. The user must review it before saving. Keep the source text snippet for each extracted field.

## 5. Coding rules
- Type everything (TypeScript strict; Pydantic schemas for all request and response bodies).
- Keep routers thin. Logic goes in `services/`. Use one service per domain: matching, routing, cost, extraction, deals.
- Read all secrets and URLs from `.env`, and keep `.env.example` updated. Never hard-code keys.
- Every external call (LLM, OSRM) gets a timeout, a try/except, and a clear error message. The app must not crash if one fails.
- Each table change gets an Alembic migration. Don't edit old migrations.
- Use PostGIS `geography(Point,4326)` for locations and `ST_DWithin` for radius search.
- Return errors as `{ "detail": "..." }` with the correct HTTP code.
- Role guard: supplier-only and buyer-only endpoints return 403 for the wrong role.
- Contact details (phone, email) are hidden from the other party until a quote is **accepted**.
- Add a pytest for every service function (matching, cost, extraction parsing, deal status transitions).
- No dead code, no TODO placeholders, no mock functions in final code paths.

## 6. UI/UX rules (keep it simple for now)
- Clean, white background, one accent color, Tailwind defaults, no animation libraries.
- Each role reaches its key action in 3 clicks or fewer.
- Every page has a clear title, one primary button, and empty, loading, and error states.
- Labels must be plain English: "Delivered cost / tonne", not jargon.
- Must be responsive on laptop; mobile is a bonus.

## 7. Definition of done (every prompt)
1. `docker compose up` runs cleanly, and the backend runs at `/docs` and the frontend at `:3000`.
2. New tests pass (`pytest`).
3. No console errors in the browser.
4. Update the README "Progress" section with what was built and how to try it.
5. Git commit message: `feat(<area>): <what>`.

## 8. Never do
- Never use fake or demo company data or lorem ipsum in the product.
- Never let the AI decide compatibility without reasons.
- Never claim certification, approval, or guaranteed deals.
- Never build video calling from scratch.
- Never store uploaded files in the DB. Save them in `backend/uploads/` (gitignored) and store only the path in the DB.

## 9. Chatbot rules (SymbioGuide)
1. Answer ONLY from `content/faq.json` and the logged-in user's own data (their counts, their own listings/requirements/enquiries, the page they are on). If the answer is not there, say so and offer "Raise a support ticket".
2. Refuse material safety or compatibility questions, legal advice, and price advice. Point the user to test reports, their SPCB/legal advisers, or the quote in the deal room instead.
3. Never reveal another user's or company's data.
4. Never act on the user's behalf (no creating, editing, sending, or accepting). Only return link buttons to real app routes; drop any other link.
5. Replies are 120 words or fewer.
6. Reply in the language the user selected: English (en), Kannada (kn), or Hindi (hi).
