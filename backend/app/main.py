from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.api import admin, auth, backups, categories, items, products, push, setup, shopping, stores, sync
from app.core.config import get_settings
from app.core.db import engine
from app.schemas.common import HealthOut
from app.services.scheduler import start_scheduler, stop_scheduler

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Path(settings.media_root).mkdir(parents=True, exist_ok=True)
    start_scheduler()
    yield
    stop_scheduler()


app = FastAPI(title="Einkaufsliste API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

Path(settings.media_root).mkdir(parents=True, exist_ok=True)
app.mount("/api/media", StaticFiles(directory=settings.media_root), name="media")

app.include_router(setup.router)
app.include_router(auth.router)
app.include_router(stores.router)
app.include_router(items.router)
app.include_router(shopping.router)
app.include_router(categories.router)
app.include_router(products.router)
app.include_router(push.router)
app.include_router(admin.router)
app.include_router(backups.router)
app.include_router(sync.router)


@app.get("/api/health", response_model=HealthOut)
def health() -> HealthOut:
    db_status = "ok"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        db_status = "error"
    status = "ok" if db_status == "ok" else "degraded"
    return HealthOut(status=status, database=db_status)
