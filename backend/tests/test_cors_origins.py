from app.core.config import Settings


def test_cors_origins_default_splits() -> None:
    s = Settings(cors_origins="http://localhost:4000, http://127.0.0.1:4000")
    assert s.cors_origin_list == ["http://localhost:4000", "http://127.0.0.1:4000"]


def test_allowed_origins_alias_wins() -> None:
    s = Settings(
        cors_origins="http://localhost:4000",
        allowed_origins="https://einkauf.home,http://localhost:4000",
    )
    assert s.cors_origin_list == ["https://einkauf.home", "http://localhost:4000"]


def test_cors_rejects_wildcard() -> None:
    s = Settings(cors_origins="*,https://einkauf.home")
    assert s.cors_origin_list == ["https://einkauf.home"]
