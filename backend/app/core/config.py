from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://einkauf:einkauf@localhost:5432/einkaufsliste"
    secret_key: str = "dev-only-change-me"
    session_hours: int = 168
    max_failed_pin_attempts: int = 5
    lockout_minutes: int = 15
    # Browser-Origins (kommagetrennt). Alias: ALLOWED_ORIGINS.
    # Hinter Reverse Proxy (z. B. https://einkauf.home) denselben Host eintragen —
    # bei Same-Origin über Nginx/Caddy oft optional, aber unschädlich.
    cors_origins: str = "http://localhost:4000"
    allowed_origins: str = ""
    media_root: str = "data/media"
    cookie_name: str = "einkauf_session"
    # Hinter HTTPS-Proxy (Caddy/Traefik) auf true setzen.
    cookie_secure: bool = False
    cookie_samesite: str = "lax"

    # Phase 5 — Web Push (VAPID). Empty = push disabled gracefully.
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:admin@localhost"

    # Phase 5 — Backups
    backup_dir: str = "/data/backups"
    backup_retention_days: int = 7
    backup_hour_utc: int = 3
    urgent_reminder_hours: int = 12

    # V2 — Catalog lookup (retailer first, then Open Food Facts)
    off_user_agent: str = "Einkaufsliste/1.0 (family PWA; contact=admin@localhost)"
    off_lookup_enabled: bool = True
    retailer_lookup_enabled: bool = True
    catalog_http_timeout: float = 6.0

    @property
    def cors_origin_list(self) -> list[str]:
        # Never allow wildcard with credentialed cookies.
        # ALLOWED_ORIGINS wins when set (env alias for clearer Proxy-Docs).
        raw = (self.allowed_origins or self.cors_origins or "").strip()
        origins = [o.strip() for o in raw.split(",") if o.strip()]
        return [o for o in origins if o != "*"]

    @property
    def push_configured(self) -> bool:
        return bool(self.vapid_public_key.strip() and self.vapid_private_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
