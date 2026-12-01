# prompt.md — SymbioMatch Build Prompts (run in order)

**How to use:** paste ONE prompt at a time into your coding AI. Check the "Done when" list, then commit before moving on. Every prompt starts with "Follow code.md" so the AI reloads the rules.
If a prompt fails, reply: "Fix only the failing part. Follow code.md. Don't rewrite working code."

---

## P1 — Project scaffold
```
Follow code.md strictly.
Create the monorepo exactly as in code.md section 3:
- docker-compose.yml with services: db (postgis/postgis:16-3.4), backend (FastAPI, hot reload), frontend (Next.js dev).
- backend: main.py with CORS for localhost:3000, GET /health, config.py using pydantic-settings, db.py (SQLAlchemy 2.0 session), Alembic init.
- frontend: Next.js App Router + TypeScript + Tailwind, lib/api.ts (fetch wrapper with JWT header + error handling), a simple home page with "I am a Supplier" / "I am a Buyer" buttons.
- .env.example with: DATABASE_URL, JWT_SECRET, LLM_PROVIDER, LLM_API_KEY, LLM_MODEL, OSRM_URL, JITSI_DOMAIN, FREIGHT_RATE_PER_TONNE_KM, PLATFORM_FEE_PERCENT.
- README with setup steps.
Done when: docker compose up works, /health returns ok, home page loads.
```

## P2 — Database schema
```
Follow code.md.
Create SQLAlchemy models + one Alembic migration (enable PostGIS extension):
users(id, email, password_hash, role, company_id, created_at)
companies(id, name, industry, city, spcb_authorised bool, claimed bool, trust_score float null)
facilities(id, company_id, name, address, city, location geography(Point,4326))
data_sources(id, source_type enum[BRSR,SDS,EC_REPORT,KSPCB,COMPANY], source_url, source_year, notes)
materials(id, name, category, is_hazardous bool, aliases text[])
listings(id, facility_id, material_id, title, quantity_tonnes_per_month null, price_per_tonne null, composition jsonb, properties jsonb, is_hazardous, status enum[unclaimed_public,draft,active,closed], data_source_id null, document_path null, created_at)
requirements(id, facility_id, material_id null, category, quantity_tonnes_per_month, max_price_per_tonne null, max_distance_km, spec jsonb, status, created_at)
extractions(id, document_path, doc_type, fields jsonb, source_snippets jsonb, reviewed bool)
enquiries(id, listing_id, requirement_id, buyer_company_id, supplier_company_id, status enum[enquiry,quote,sample_test,terms_agreed,delivered,cancelled], created_at)
messages(id, enquiry_id, sender_user_id, body, attachment_path null, created_at)
quotes(id, enquiry_id, price_per_tonne, quantity_tonnes, freight_by enum[buyer,supplier], valid_until, status enum[sent,accepted,rejected])
meetings(id, enquiry_id, scheduled_at, room_name, created_by)
deals(id, enquiry_id, summary jsonb, buyer_accepted bool, supplier_accepted bool, deal_value, platform_fee, status)
ratings(id, deal_id, from_company_id, to_company_id, quality int, timeliness int, communication int, comment)
alerts(id, user_id, listing_id, requirement_id, seen bool, created_at)
Add Pydantic schemas for each. Add useful indexes (GIST on location).
Done when: migration applies cleanly, tables visible.
```

## P3 — Auth + roles + two dashboards shell
```
Follow code.md.
Backend: /auth/signup (email, password, role supplier|buyer, company name, city, facility address + lat/lng), /auth/login (JWT), /auth/me. Dependencies require_role("supplier"/"buyer").
Frontend: signup page with role choice cards, login page, auth stored safely, redirect by role:
- /supplier dashboard shell: tabs "My Listings", "Enquiries", "Nearby Buyers", "Deals".
- /buyer dashboard shell: tabs "My Requirements", "Matches", "Enquiries", "Deals".
Facility location: simple MapLibre click-to-pick-point on signup.
Tests: role guard returns 403 for wrong role.
Done when: both roles can sign up, log in, and see their own dashboard only.
```

## P4 — Real public data import (BRSR) + Claim profile
```
Follow code.md section 4 strictly. NO invented data.
1. Create data/public_profiles.csv with HEADER ONLY:
company_name,industry,city,facility_name,address,lat,lng,material_name,material_category,is_hazardous,quantity_tonnes_per_year,composition_notes,source_type,source_url,source_year
2. backend/app/seed/import_public.py: validates each row (lat/lng required, source_url required, numbers nullable), creates companies(claimed=false), facilities, data_sources, materials (dedupe by name), listings(status=unclaimed_public, quantity converted to per month). Skip invalid rows and print a report.
3. Endpoint POST /profiles/{company_id}/claim (logged-in user with a matching company email domain OR admin approval flag) -> sets claimed=true and links user.
4. UI: unclaimed listings show grey "Public data — Unclaimed" badge + "Source: BRSR 2024-25" link + "Claim this profile" button.
Done when: importing a CSV the team fills in works; empty CSV imports zero rows without error.
```

## P5 — AI document extraction (SDS / test report / requirement spec)
```
Follow code.md sections 4.8 and 5.
1. services/llm.py: one function call_llm_json(prompt, schema) with timeout, retry once, JSON validation via Pydantic.
2. services/extraction.py: accept PDF/DOCX/image upload -> extract text (pypdf / python-docx; for images, tell user to upload PDF). Then ask LLM for:
   doc_type (SDS|TEST_REPORT|SPEC_SHEET|REQUIREMENT_SPEC|OTHER), material_name, category, physical_form, composition[{component, cas_no, percent_min, percent_max}], properties{moisture_pct, ph, particle_size, density, calorific_value, ...}, hazard_classification, is_hazardous, quantity, unit, location_text.
   For SDS, map Section 3 -> composition, Section 9 -> properties, Section 2 -> hazards.
   Every field: value or null + source_snippet (exact text from document). Never guess.
3. POST /extract (both roles) stores in extractions(reviewed=false), file saved to backend/uploads/.
4. Reusable ReviewForm component: shows each field, editable, with snippet shown beside it, "Not provided" for null, "Confirm" button sets reviewed=true.
Tests: parsing of a valid and an invalid LLM JSON response (mock the LLM call in tests only).
Done when: uploading a real SDS PDF shows prefilled editable fields with snippets.
```

## P6 — Supplier listing flow
```
Follow code.md.
Supplier "My Listings": "Add by-product" -> two options: (a) Upload SDS/test report -> ReviewForm -> publish, (b) Fill form manually.
Fields: material, quantity t/month, price/t (optional), composition, properties, hazardous, facility, document.
CRUD endpoints (supplier only, own listings only). Status draft/active/closed.
Hazardous => badge from code.md 4.7.
Done when: supplier creates a listing from an uploaded SDS in ≤3 clicks after upload.
```

## P7 — Buyer requirement flow
```
Follow code.md.
Buyer "My Requirements": "Post a need" -> upload requirement spec -> ReviewForm, OR simple form:
material/category, quantity t/month, max price/t (optional), max distance km (default 150), required ranges in spec jsonb e.g. {"moisture_pct":{"max":10},"SiO2_pct":{"min":35}}.
CRUD endpoints (buyer only). After saving, redirect to Matches tab for that requirement.
Done when: buyer posts a requirement and lands on its Matches page.
```

## P8 — Matching engine with reasons
```
Follow code.md. Rules-based, explainable, no black box.
services/matching.py: find_matches(requirement_id) ->
1. Candidates: listings status in (active, unclaimed_public), ST_DWithin(facility, buyer facility, max_distance_km straight-line *1.0) .
2. Score 0-100: material/category match 35 (exact material 35, same category or alias 20), quantity fit 20, spec fit 25 (each spec range met / unknown / failed), distance 10, trust_score 10 (neutral 5 if null).
3. Reasons list, e.g. "Same material: fly ash", "Quantity 400 t/month covers 80% of need", "Moisture 8% ≤ 10% max", "SiO2 not provided — verify".
4. Hard fail: spec range explicitly failed -> exclude but count in "excluded" with reason.
5. Hazardous listing + buyer not spcb_authorised -> keep but add warning reason.
GET /requirements/{id}/matches returns ranked list (top 20).
Also create alerts when a new active listing matches an open requirement with score ≥ 60.
Tests: scoring cases (exact, partial, unknown spec, failed spec, hazardous).
Done when: matches return with score + human-readable reasons.
```

## P9 — Route distance + delivered cost + savings
```
Follow code.md.
services/routing.py: OSRM /table API for 1 buyer -> N suppliers (distance km, duration h). Timeout 8s; on failure fallback to straight-line × 1.3 and flag "estimated (routing unavailable)". Cache results in memory by coordinate pair.
services/cost.py:
freight_per_tonne = road_km × FREIGHT_RATE_PER_TONNE_KM (config, labelled "Assumption")
delivered_per_tonne = price_per_tonne + freight_per_tonne (if price null -> show "Price on request", freight still shown)
monthly_cost = delivered_per_tonne × quantity
Attach to each match result. Re-rank option: by score (default) or by delivered cost.
Tests: cost math, null price, routing fallback.
Done when: each match shows road km, travel time, material ₹/t, freight ₹/t, delivered ₹/t.
```

## P10 — Buyer Matches UI (map + cards + compare)
```
Follow code.md section 6.
/buyer/requirements/[id]/matches:
- Left: ranked cards (company, city, badge Unclaimed/Verified, score, top 3 reasons, delivered ₹/t, road km, Source link, hazardous badge). Sort toggle: Best match | Lowest delivered cost.
- Right: MapLibre map with buyer pin + supplier pins (click pin highlights card), OSM attribution.
- Select up to 3 -> "Compare" table: material price, freight, delivered cost, distance, quantity, spec fit, trust score.
- Disclaimer line from code.md 4.6. "Assumption: freight ₹X/t-km" note.
- Button "Request quote" (disabled for unclaimed: show "Invite this company" which copies a claim link).
Done when: a judge can go Requirement -> Matches -> Compare -> Request quote in ≤3 clicks.
```

## P11 — Deal room: enquiry + realtime chat + documents
```
Follow code.md.
POST /enquiries (buyer, from a match) creates enquiry + first auto message with delivered-cost estimate.
/deals/[enquiryId] page shared by both roles:
- Top: status bar Enquiry -> Quote -> Sample test -> Terms agreed -> Delivered.
- Middle: chat via WebSocket /ws/enquiries/{id} (JWT auth on connect, only the 2 parties), messages saved in DB, load history, file attachment upload (shared docs list on side).
- Contact details hidden until a quote is accepted (code.md 5).
Supplier "Enquiries" tab and buyer "Enquiries" tab list their enquiries with unread count.
Tests: non-party cannot join socket or read messages.
Done when: buyer and supplier chat live in two browsers and share a PDF.
```

## P12 — Quotes + calls + scheduled meetings
```
Follow code.md.
In deal room:
1. Supplier "Send quote" form (price/t, quantity, freight paid by, valid until). Buyer Accept/Reject. Accept -> status quote, reveal contact details to both.
2. "Start call" -> create unique room name, embed Jitsi iframe using JITSI_DOMAIN in a modal (voice or video toggle); fallback "Open meeting in new tab" link.
3. "Schedule meeting" -> date/time picker -> save meetings row, post system message in chat, provide downloadable .ics file with the meeting link.
4. Supplier/buyer can move status to "Sample test" with a note.
Tests: status transitions allowed/blocked.
Done when: quote accept works, a real call opens, .ics downloads and imports into Google Calendar.
```

## P13 — Agreement, platform fee, ratings, trust score
```
Follow code.md.
1. "Create deal summary" (after quote accepted): auto-fills material, quantity, price, freight terms, delivery schedule, payment terms (editable), platform fee = deal_value × PLATFORM_FEE_PERCENT (labelled). Shown as a clean printable page (Download PDF via browser print).
   Text: "Deal summary / Letter of Intent — not a legal contract."
2. Both parties click Accept -> status terms_agreed. Block if hazardous and buyer not spcb_authorised.
3. Mark "Delivered" -> both can rate each other (quality, timeliness, communication 1-5 + comment), once per deal.
4. trust_score = average of received ratings (null if none), shown on match cards and profiles.
5. Supplier & buyer "Deals" tabs list deals with value and status.
Tests: fee calc, double-accept, one rating per deal, hazardous block.
Done when: full flow reaches Delivered and rating updates trust score.
```

## P14 — Supplier extras: Nearby Buyers + alerts + public profile
```
Follow code.md.
1. Supplier "Nearby Buyers": open requirements within 150 km that match the supplier's listings (reuse matching service in reverse), map + list, reasons shown.
2. Alerts bell for both roles (from P8 alerts), mark as seen.
3. /profile/[companyId] page: company info, Verified/Unclaimed badge, listings, source links, trust score, ratings.
4. Savings card on matches: "Raw material saved per month" for buyer (current_price input optional vs delivered cost) and "Disposal cost avoided" for supplier (optional input). Show only when user provides the input.
Done when: supplier sees real nearby demand and both roles get alerts.
```

## P15 — Testing, cleanup, demo readiness
```
Follow code.md section 7 and 8.
1. Run all tests; fix failures. Add an end-to-end smoke script (backend/tests/test_flow.py) covering: signup both roles -> listing -> requirement -> matches -> enquiry -> quote accept -> deal accept -> delivered -> rating.
2. Check every page for empty/loading/error states and console errors.
3. Remove dead code and unused deps; ensure .env.example complete.
4. README: setup, data sources used (with links), assumptions (freight rate, fee), limitations, and a 3-minute demo script.
Done when: fresh clone + docker compose up + import CSV + demo script works with zero errors.
```

---

### Team task in parallel (not a prompt)
Fill `data/public_profiles.csv` with 15–30 real Mysuru/Bengaluru facilities from **BRSR reports** (Principle 6 waste section) and real **SDS/test reports**. Every row needs a `source_url`. Verify each company's plant location. After that, polish the UI as a final step.
