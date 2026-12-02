# Built from the repo root (see docker-compose.yml): the backend reads ../content/faq.json and ../data/*.csv.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /srv/backend

# Same layout as a local run (backend/.venv), so `pytest` also works inside the container.
COPY backend/requirements.txt .
RUN python -m venv .venv && .venv/bin/pip install -r requirements.txt
ENV PATH=/srv/backend/.venv/bin:$PATH

COPY backend/ .
COPY content/ /srv/content/
COPY data/ /srv/data/

EXPOSE 8000
CMD ["sh", "-c", "alembic upgrade head && exec uvicorn app.main:app --host 0.0.0.0 --port 8000"]
