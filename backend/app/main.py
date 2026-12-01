from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from .config import get_settings
from .routers import alerts, assistant, auth, dashboard, deals, extraction, listings, matching, profiles, requirements, resources, support

settings = get_settings()

app = FastAPI(title="SymbioMatch API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth.router)
app.include_router(dashboard.router)
app.include_router(profiles.router)
app.include_router(extraction.router)
app.include_router(listings.router)
app.include_router(requirements.router)
app.include_router(matching.router)
app.include_router(deals.router)
app.include_router(alerts.router)
app.include_router(support.router)
app.include_router(assistant.router)
app.include_router(resources.router)


class Health(BaseModel):
    status: str


@app.get("/health", response_model=Health)
def health() -> Health:
    return Health(status="ok")
