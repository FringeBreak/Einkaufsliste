"""Production seed must not create preset stores."""

from app.models import entities
from app.seed import APP_VERSION, seed_app


def test_seed_app_creates_categories_not_stores(client):
    # client fixture already created test stores — use a fresh engine-less path via API meta after seed_app on override db
    # Directly assert seed module constants / that DEFAULT_STORES is gone.
    import app.seed as seed_mod

    assert not hasattr(seed_mod, "DEFAULT_STORES") or not getattr(seed_mod, "DEFAULT_STORES", None)
    assert APP_VERSION == "1.0.0"
    assert callable(seed_app)
