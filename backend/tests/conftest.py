import os
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

# Ensure settings before app import
os.environ.setdefault("SECRET_KEY", "test-secret-key-not-for-production")
os.environ.setdefault("DATABASE_URL", "sqlite+pysqlite:///:memory:")
os.environ.setdefault("MEDIA_ROOT", "/tmp/einkauf-test-media")
os.environ.setdefault("RETAILER_LOOKUP_ENABLED", "false")
os.environ.setdefault("OFF_LOOKUP_ENABLED", "false")

from app.core.db import Base, get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import entities  # noqa: F401,E402


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)

    # Seed stores
    db = TestingSessionLocal()
    logos = {
        "Aldi Süd": "aldi-sued",
        "Edeka": "edeka",
        "Rossmann": "rossmann",
        "dm": "dm",
        "Toom": "toom",
        "Apotheke": "apotheke",
        "Getränkemarkt": "getraenkemarkt",
        "Penny": "penny",
        "Bäcker": "baecker",
    }
    for idx, name in enumerate(
        [
            "Aldi Süd",
            "Edeka",
            "Rossmann",
            "dm",
            "Toom",
            "Apotheke",
            "Getränkemarkt",
            "Penny",
            "Bäcker",
        ]
    ):
        db.add(
            entities.Store(
                name=name,
                logo_key=logos[name],
                sort_order=idx * 10,
                sync_uuid=uuid.uuid4(),
                version=1,
            )
        )
    db.add(entities.AppMeta(setup_completed=False))
    db.commit()
    db.close()

    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
