"""Create schema and load clearly-labelled DEMO data for the Tumakuru–Bengaluru–Mandya–Mysuru region.

All companies, quantities, prices and specifications below are ILLUSTRATIVE. Facility coordinates are
approximate points near the named towns (offset from the town centre); they are not real addresses.

Run:  python -m app.seed            (create tables if missing, load demo data if DB empty)
      python -m app.seed --reset    (drop & recreate all tables, then load demo data)
"""
from __future__ import annotations

import os
import sys

from sqlalchemy import select, text

from .auth import hash_password
from .config import get_settings
from .db import Base, SessionLocal, engine
from .main import point
from .matching import resolve_weights, run_matching
from .models import (
    BuyerRequirement,
    ConnectionRequest,
    FreightSetting,
    IndustrialFacility,
    MaterialCategory,
    MaterialListing,
    MaterialSpecification,
    SavedSupplier,
    TechnicalReview,
    User,
)
from .normalize import CATEGORY_META, rule_normalize

DEMO_PASSWORD = "Demo@1234"
DEMO_NOTE = "Demo coordinates — approximate point near town, not a real facility address"

CATEGORY_DESCRIPTIONS = {
    "fly_ash": "Fine particulate residue captured from flue gas of coal-fired boilers.",
    "bottom_ash": "Coarse ash collected at the bottom of coal-fired boilers.",
    "blast_furnace_slag": "Granulated or air-cooled slag from iron-making blast furnaces.",
    "steel_slag": "Slag from steel-making furnaces (LD/BOF, EAF, induction).",
    "bagasse": "Fibrous residue remaining after sugarcane crushing.",
    "rice_husk": "Outer husk removed during paddy milling.",
    "foundry_sand": "Spent moulding and core sand from metal casting.",
    "scrap_metal": "Ferrous and non-ferrous process scrap, turnings and off-cuts.",
    "waste_heat": "Recoverable heat from exhaust gases, kilns or surplus steam.",
    "other": "By-products not covered by the categories above.",
}

USERS = [
    # key, email, name, org, role
    ("buyer", "buyer@demo.symbiomatch.in", "Ananya Rao", "Kunigal Eco Bricks (Demo)", "buyer"),
    ("supplier", "supplier@demo.symbiomatch.in", "Ravi Kumar", "Southern Industrial Resources Group (Demo)", "supplier"),
    ("reviewer", "reviewer@demo.symbiomatch.in", "Dr. Meera Iyer", "SymbioMatch Technical Desk (Demo)", "reviewer"),
    # supporting demo accounts (same password)
    ("s_mandya", "mandya.sugar@demo.symbiomatch.in", "Prakash Gowda", "Mandya Sugar & Power Co. (Demo)", "supplier"),
    ("s_peenya", "peenya.foundry@demo.symbiomatch.in", "Suresh N.", "Peenya Foundry Works (Demo)", "supplier"),
    ("s_bidadi", "bidadi.steel@demo.symbiomatch.in", "Farhan Ali", "Bidadi Steel Re-rolling (Demo)", "supplier"),
    ("s_gubbi", "gubbi.rice@demo.symbiomatch.in", "Lakshmi Devi", "Gubbi Agro Processing (Demo)", "supplier"),
    ("s_nela", "nelamangala.boilers@demo.symbiomatch.in", "Kiran Shetty", "Nelamangala Industrial Boilers (Demo)", "supplier"),
    ("s_south", "south.power@demo.symbiomatch.in", "Arjun Hegde", "Mysuru Region Power Utilities (Demo)", "supplier"),
    ("b_cement", "tumakuru.cement@demo.symbiomatch.in", "Vikram Joshi", "Tumakuru Cement Works (Demo)", "buyer"),
    ("b_paper", "nanjangud.paper@demo.symbiomatch.in", "Shalini Murthy", "Nanjangud Paper Mills (Demo)", "buyer"),
    ("b_constr", "bengaluru.infra@demo.symbiomatch.in", "Rahul Menon", "Bengaluru Infra Constructions (Demo)", "buyer"),
    ("b_biomass", "malavalli.biomass@demo.symbiomatch.in", "Deepa Nayak", "Malavalli Biomass Energy (Demo)", "buyer"),
]

# key, owner, name, industry, kind, city, lat, lng
FACILITIES = [
    ("tum_thermal", "supplier", "Tumakuru Thermal Energy Unit (Demo)", "Coal-fired thermal power", "supplier", "Tumakuru", 13.3215, 77.1180),
    ("dob_captive", "supplier", "Doddaballapur Captive Power Plant (Demo)", "Captive coal power (textiles)", "supplier", "Doddaballapur", 13.2790, 77.5520),
    ("dob_iron", "supplier", "Doddaballapur Ironworks (Demo)", "Pig iron / blast furnace", "supplier", "Doddaballapur", 13.3050, 77.5180),
    ("mandya_sugar", "s_mandya", "Mandya Sugar & Power Cogeneration (Demo)", "Sugar mill with co-fired cogeneration", "supplier", "Mandya", 12.5350, 76.9120),
    ("maddur_sugar", "s_mandya", "Maddur Sugars Unit 2 (Demo)", "Sugar mill", "supplier", "Maddur", 12.5950, 77.0550),
    ("pandavapura", "s_mandya", "Pandavapura Cooperative Sugar (Demo)", "Sugar mill", "supplier", "Pandavapura", 12.5060, 76.6900),
    ("peenya_foundry", "s_peenya", "Peenya Foundry Works (Demo)", "Grey-iron foundry", "supplier", "Bengaluru (Peenya)", 13.0330, 77.5150),
    ("peenya_machining", "s_peenya", "Peenya Precision Machining (Demo)", "CNC machining", "supplier", "Bengaluru (Peenya)", 13.0250, 77.5260),
    ("nela_castings", "s_nela", "Nelamangala Castings (Demo)", "SG-iron foundry", "supplier", "Nelamangala", 13.1050, 77.3800),
    ("nela_boilers", "supplier", "Nelamangala Industrial Boilers (Demo)", "Coal-fired process boilers", "supplier", "Nelamangala", 13.0900, 77.4050),
    ("bidadi_steel", "s_bidadi", "Bidadi Steel Re-rolling Mill (Demo)", "Induction furnace steel", "supplier", "Bidadi", 12.8050, 77.3950),
    ("bidadi_power", "s_bidadi", "Bidadi Power Utilities (Demo)", "Coal-fired captive power", "supplier", "Bidadi", 12.7900, 77.3780),
    ("bidadi_auto", "s_bidadi", "Bidadi Auto Components (Demo)", "Sheet-metal stamping", "supplier", "Bidadi", 12.8000, 77.4050),
    ("gubbi_rice", "s_gubbi", "Gubbi Rice Mills Cluster (Demo)", "Paddy milling", "supplier", "Gubbi", 13.3050, 76.9500),
    ("malavalli_rice", "s_gubbi", "Malavalli Rice Mill (Demo)", "Paddy milling", "supplier", "Malavalli", 12.3950, 77.0500),
    ("mandya_paddy", "s_gubbi", "Mandya Paddy Processors (Demo)", "Paddy parboiling & milling", "supplier", "Mandya", 12.5100, 76.8800),
    ("nanjangud_power", "s_south", "Nanjangud Thermal Station (Demo)", "Coal-fired thermal power", "supplier", "Nanjangud", 12.1300, 76.6950),
    ("hosakote_iron", "s_south", "Hosakote Pig Iron Works (Demo)", "Pig iron / blast furnace", "supplier", "Hosakote", 13.0800, 77.7850),
    # buyer facilities
    ("kunigal_bricks", "buyer", "Kunigal Eco Bricks Plant (Demo)", "Fly ash brick manufacturing", "buyer", "Kunigal", 13.0230, 77.0290),
    ("tum_cement", "b_cement", "Tumakuru Cement Works (Demo)", "Cement manufacturing", "both", "Tumakuru", 13.3600, 77.0850),
    ("nanjangud_paper", "b_paper", "Nanjangud Paper Mills (Demo)", "Paper manufacturing", "buyer", "Nanjangud", 12.1100, 76.6700),
    ("blr_infra", "b_constr", "Bengaluru Infra Batching Yard (Demo)", "Construction & ready-mix", "buyer", "Bengaluru (City)", 12.9600, 77.5800),
    ("malavalli_biomass", "b_biomass", "Malavalli Biomass Power (Demo)", "Biomass power generation", "buyer", "Malavalli", 12.3800, 77.0700),
]

COMP_FA = "SiO₂ 58%, Al₂O₃ 27%, Fe₂O₃ 5.2%, CaO 2.1% (supplier-reported lab summary)"

# facility, category, name, source, qty, price, state, description, specs{key:(num,text,unit)}, review, docs
LISTINGS = [
    # ------------------------------------------------------------------ fly ash (Kunigal demo cluster)
    ("tum_thermal", "fly_ash", "Dry fly ash (ESP, Class F)", "Coal-fired thermal power", 1200, 650, "Fine powder",
     "Dry fly ash collected from electrostatic precipitator hoppers. Loaded in bulkers from silo.",
     {"moisture_pct": (1.2, None, "%"), "purity_pct": (92, None, "%"), "chemical_composition": (None, COMP_FA, None), "loi_pct": (1.8, None, "%")},
     "information_complete", True),
    ("dob_captive", "fly_ash", "Fly ash — pond-conditioned", "Captive coal power (textiles)", 1500, 420, "Fine powder",
     "Conditioned fly ash from a captive coal boiler serving a textile mill.",
     {"moisture_pct": (3.5, None, "%"), "purity_pct": (88, None, "%"), "chemical_composition": (None, "SiO₂ 55%, Al₂O₃ 25%, LOI 3.9% (supplier-reported)", None)},
     "information_complete", True),
    ("nela_boilers", "fly_ash", "Fly ash from process boilers", "Coal-fired process boilers", 650, 560, "Fine powder",
     "Fly ash from two coal-fired process boilers. Stored in covered shed.",
     {"moisture_pct": (2.4, None, "%")},
     "review_pending", False),
    ("mandya_sugar", "other", "Boiler combustion residue", "Sugar mill with co-fired cogeneration", 2000, 480, None,
     "Fine powder residue generated during coal combustion in our co-firing boiler. Collected from ESP hoppers during the off-season.",
     {}, "more_information_required", False),
    ("bidadi_power", "fly_ash", "Fly ash (dry, silo)", "Coal-fired captive power", 900, 900, "Fine powder",
     "Dry fly ash, silo storage, bulker loading available.",
     {"moisture_pct": (1.0, None, "%"), "purity_pct": (93, None, "%")}, "information_complete", True),
    ("peenya_foundry", "fly_ash", "Fly ash — small lot", "Grey-iron foundry (coal boiler)", 300, 500, "Fine powder",
     "Small quantity of fly ash from on-site coal boiler.", {"moisture_pct": (2.0, None, "%")}, "review_pending", False),
    ("nanjangud_power", "fly_ash", "Fly ash (Class F, bulk)", "Coal-fired thermal power", 3000, 350, "Fine powder",
     "Bulk Class F fly ash available on continuous basis.",
     {"moisture_pct": (1.5, None, "%"), "purity_pct": (91, None, "%"), "chemical_composition": (None, "SiO₂ 60%, Al₂O₃ 26% (supplier-reported)", None)},
     "information_complete", True),
    ("nela_castings", "fly_ash", "Wet fly ash (pond)", "Coal-fired boiler", 800, 380, "Wet powder",
     "Fly ash reclaimed from ash pond. Moisture 9% as dispatched.",
     {"moisture_pct": (9.0, None, "%")}, "review_pending", False),
    # ------------------------------------------------------------------ bottom ash
    ("tum_thermal", "bottom_ash", "Bottom ash (coarse)", "Coal-fired thermal power", 800, 250, "Granular",
     "Coarse bottom ash from boiler hoppers, suitable for screening.", {"moisture_pct": (12, None, "%")}, "review_pending", False),
    # ------------------------------------------------------------------ slags
    ("dob_iron", "blast_furnace_slag", "Granulated blast furnace slag (GBS)", "Pig iron / blast furnace", 5000, 1100, "Granular",
     "Water-granulated blast furnace slag from pig-iron production.",
     {"moisture_pct": (8, None, "%"), "chemical_composition": (None, "CaO 36%, SiO₂ 34%, Al₂O₃ 17%, MgO 8% (supplier-reported)", None)},
     "information_complete", True),
    ("hosakote_iron", "blast_furnace_slag", "Air-cooled BF slag", "Pig iron / blast furnace", 2500, 750, "Lumps / aggregate",
     "Air-cooled blast furnace slag lumps.", {}, "review_pending", False),
    ("bidadi_steel", "steel_slag", "Induction furnace slag", "Induction furnace steel", 1800, 300, "Lumps / aggregate",
     "Induction furnace slag; metallics partially recovered by magnetic separation.",
     {"purity_pct": (85, None, "%")}, "lab_verification_recommended", False),
    # ------------------------------------------------------------------ biomass
    ("mandya_sugar", "bagasse", "Sugarcane bagasse (baled)", "Sugar milling", 4000, 1200, "Fibrous",
     "Baled sugarcane bagasse after crushing; seasonal availability Nov–Apr.",
     {"moisture_pct": (48, None, "%"), "gcv_kcal_kg": (2250, None, "kcal/kg")}, "information_complete", False),
    ("maddur_sugar", "bagasse", "Loose bagasse", "Sugar milling", 2500, 1050, "Fibrous",
     "Loose bagasse, can be picked up from mill yard.", {"moisture_pct": (50, None, "%")}, "review_pending", False),
    ("pandavapura", "bagasse", "Surplus bagasse", "Sugar milling", 3000, 1000, None,
     "Surplus sugarcane fibre residue after boiler requirement is met.", {}, "review_pending", False),
    ("gubbi_rice", "rice_husk", "Rice husk (loose)", "Paddy milling", 900, 2800, "Loose bulk solid",
     "Dry rice husk from paddy milling cluster.",
     {"moisture_pct": (10, None, "%"), "gcv_kcal_kg": (3200, None, "kcal/kg")}, "information_complete", True),
    ("malavalli_rice", "rice_husk", "Paddy husk", "Paddy milling", 450, 2600, None,
     "Paddy husk from rice mill, available weekly.", {}, "review_pending", False),
    ("mandya_paddy", "rice_husk", "Rice husk (parboiling unit)", "Paddy parboiling & milling", 600, 3000, "Loose bulk solid",
     "Rice husk from parboiled paddy milling.", {"moisture_pct": (12, None, "%")}, "review_pending", False),
    # ------------------------------------------------------------------ foundry sand
    ("peenya_foundry", "foundry_sand", "Spent green sand", "Metal casting", 1200, 150, "Granular",
     "Spent green moulding sand from grey-iron casting line.",
     {"moisture_pct": (4, None, "%"), "chemical_composition": (None, "Silica sand with bentonite & coal dust (supplier-reported)", None)},
     "lab_verification_recommended", False),
    ("nela_castings", "foundry_sand", "Spent foundry sand", "Metal casting", 700, 180, "Granular",
     "Used core and moulding sand from SG-iron castings.", {}, "review_pending", False),
    # ------------------------------------------------------------------ scrap metal
    ("peenya_machining", "scrap_metal", "MS turnings & borings", "CNC machining", 150, 28000, "Solid pieces",
     "Mild steel turnings and borings, oil-contaminated, sorted by grade.", {"purity_pct": (95, None, "%")}, "information_complete", False),
    ("bidadi_auto", "scrap_metal", "CRCA sheet off-cuts", "Sheet-metal stamping", 220, 32000, "Solid pieces",
     "Clean CRCA steel sheet off-cuts from stamping press lines.", {"purity_pct": (98, None, "%")}, "information_complete", True),
    # ------------------------------------------------------------------ waste heat
    ("tum_cement", "waste_heat", "Kiln exhaust waste heat (steam-equivalent)", "Cement manufacturing", 1500, 600, "Thermal energy",
     "Recoverable waste heat from pre-heater exhaust, quoted as tonnes of low-pressure steam equivalent per month.",
     {}, "review_pending", False),
]

# owner, facility, material_text, slug, qty, max_price, location(name, lat, lng), radius, application, specs
REQUIREMENTS = [
    ("buyer", "Bottom ash", "bottom_ash", 300, 400, ("Kunigal, Karnataka", 13.0230, 77.0290), 80, "Brick manufacturing (aggregate)", {}),
    ("b_cement", "Fly ash (Class F)", "fly_ash", 3000, 700, ("Tumakuru, Karnataka", 13.3600, 77.0850), 120, "Blended cement (PPC)", {"moisture_pct_max": 2}),
    ("b_cement", "GGBS / blast furnace slag", "blast_furnace_slag", 2000, 1200, ("Tumakuru, Karnataka", 13.3600, 77.0850), 150, "Slag cement (PSC)", {}),
    ("b_paper", "Bagasse", "bagasse", 2000, 1300, ("Nanjangud, Karnataka", 12.1100, 76.6700), 100, "Paper pulp feedstock", {"moisture_pct_max": 52}),
    ("b_constr", "Steel slag aggregate", "steel_slag", 1000, 500, ("Bengaluru (City), Karnataka", 12.9600, 77.5800), 80, "Road sub-base / construction aggregate", {}),
    ("b_constr", "Fly ash for ready-mix", "fly_ash", 1000, 750, ("Bengaluru (City), Karnataka", 12.9600, 77.5800), 100, "Concrete / ready-mix", {}),
    ("b_biomass", "Rice husk", "rice_husk", 400, 3200, ("Malavalli, Karnataka", 12.3800, 77.0700), 120, "Biomass boiler fuel", {"moisture_pct_max": 12}),
    ("b_biomass", "Bagasse", "bagasse", 1500, 1250, ("Malavalli, Karnataka", 12.3800, 77.0700), 80, "Biomass boiler fuel", {}),
]


def write_demo_doc(listing_name: str, facility: str) -> dict:
    s = get_settings()
    os.makedirs(s.upload_dir, exist_ok=True)
    import uuid

    doc_id = uuid.uuid4().hex
    path = os.path.join(s.upload_dir, f"{doc_id}.txt")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(
            "DEMONSTRATION DOCUMENT — ILLUSTRATIVE ONLY\n"
            f"Listing: {listing_name}\nFacility: {facility}\n\n"
            "This placeholder stands in for a supplier-uploaded lab report or material data sheet.\n"
            "It is not a real test certificate and certifies nothing.\n"
        )
    return {"id": doc_id, "name": "demo_material_datasheet.txt", "path": path, "size": os.path.getsize(path)}


def create_schema(reset: bool):
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS postgis"))
    if reset:
        Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)


def load_demo():
    db = SessionLocal()
    if db.scalar(select(User).limit(1)):
        print("Database already has data — skipping demo load (use --reset to reload).")
        return

    db.add(FreightSetting(user_id=None, rate_per_tonne_km=get_settings().default_freight_rate,
                          label="Platform default — demonstration assumption"))
    cats = {}
    for slug, meta in CATEGORY_META.items():
        c = MaterialCategory(slug=slug, name=meta["name"], family=meta["family"], description=CATEGORY_DESCRIPTIONS[slug])
        db.add(c)
        cats[slug] = c

    pw = hash_password(DEMO_PASSWORD)
    users = {}
    for key, email, name, org, role in USERS:
        u = User(email=email, password_hash=pw, full_name=name, organization=org, role=role, preferences={}, is_demo=True)
        db.add(u)
        users[key] = u
    db.flush()

    facs = {}
    for key, owner, name, industry, kind, city, lat, lng in FACILITIES:
        f = IndustrialFacility(owner_id=users[owner].id, name=name, industry_type=industry, facility_kind=kind, city=city,
                               latitude=lat, longitude=lng, location=point(lat, lng), coordinates_note=DEMO_NOTE, is_demo=True)
        db.add(f)
        facs[key] = f
    db.flush()

    listings = []
    for fkey, slug, name, source, qty, price, state, desc, specs, review, docs in LISTINGS:
        f = facs[fkey]
        owner = next(u for u in users.values() if u.id == f.owner_id)
        l = MaterialListing(
            supplier_id=owner.id, facility_id=f.id, category_id=cats[slug].id, name=name, source_industry=source,
            quantity_tonnes=qty, price_per_tonne=price, description=desc, physical_state=state,
            contact_name=owner.full_name, contact_email=owner.email, review_status=review, is_demo=True,
            documents=[write_demo_doc(name, f.name)] if docs else [],
            ai_normalized=rule_normalize(name, desc, slug),
            specifications=[MaterialSpecification(key=k, value_num=n, value_text=t, unit=u) for k, (n, t, u) in specs.items()],
        )
        db.add(l)
        listings.append(l)
    db.flush()

    reviewer = users["reviewer"]
    review_notes = {
        "information_complete": "Supplier provided moisture, purity and chemistry summary. Values are supplier-reported; buyer should still request batch test results before use.",
        "more_information_required": "Description indicates coal-combustion fly ash but no moisture, purity or chemistry data provided. Requested supplier lab report.",
        "lab_verification_recommended": "Composition may vary by batch; independent laboratory testing recommended before reuse.",
    }
    for l in listings:
        if l.review_status in review_notes:
            db.add(TechnicalReview(listing_id=l.id, reviewer_id=reviewer.id, status=l.review_status,
                                   notes=review_notes[l.review_status], missing_fields=[]))

    reqs = []
    for owner, text_, slug, qty, maxp, (loc, lat, lng), radius, app_, specs in REQUIREMENTS:
        r = BuyerRequirement(buyer_id=users[owner].id, category_id=cats[slug].id, material_text=text_, quantity_tonnes=qty,
                             max_price_per_tonne=maxp, location_name=loc, latitude=lat, longitude=lng, location=point(lat, lng),
                             radius_km=radius, application=app_, required_specs=specs, is_demo=True,
                             ai_normalized=rule_normalize(text_, None, slug))
        db.add(r)
        reqs.append(r)
    db.commit()

    for r in reqs:
        db.refresh(r)
        summary = run_matching(db, r, resolve_weights({}))
        r.match_summary = {**summary, "weights": resolve_weights({})}
    db.commit()

    # Demo connection requests into the main demo supplier's inbox
    by_name = {l.name: l for l in listings}
    sample_requests = [
        ("b_cement", "Dry fly ash (ESP, Class F)", 1000, "Blended cement (PPC)", "Can you supply 1,000 t over the next quarter?", "pending"),
        ("b_constr", "Fly ash — pond-conditioned", 600, "Ready-mix concrete", "Please share latest test certificate.", "accepted"),
        ("b_cement", "Granulated blast furnace slag (GBS)", 2000, "Slag cement (PSC)", "Looking for a 6-month offtake.", "completed"),
    ]
    for buyer_key, lname, qty, app_, msg, status_ in sample_requests:
        l = by_name[lname]
        db.add(ConnectionRequest(buyer_id=users[buyer_key].id, supplier_id=l.supplier_id, listing_id=l.id, quantity_tonnes=qty,
                                 application=app_, message=msg, status=status_, is_demo=True))
    db.add(SavedSupplier(buyer_id=users["buyer"].id, listing_id=by_name["Dry fly ash (ESP, Class F)"].id))
    db.commit()
    print(f"Loaded demo data: {len(users)} users, {len(facs)} facilities, {len(listings)} listings, {len(reqs)} requirements.")
    print(f"Demo logins (password {DEMO_PASSWORD}): buyer@ / supplier@ / reviewer@demo.symbiomatch.in")


if __name__ == "__main__":
    create_schema(reset="--reset" in sys.argv)
    load_demo()
