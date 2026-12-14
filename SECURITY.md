# Sicherheit – Grundlagen

## Geheimnisse

- Alle Geheimnisse stehen in `.env` (Vorlage: `.env.example`).
- Niemals echte Passwörter oder `SECRET_KEY` committen.
- `POSTGRES_PASSWORD` und `SECRET_KEY` beim ersten Setup setzen.
- Docker Compose startet nicht, wenn `SECRET_KEY` / `POSTGRES_PASSWORD` fehlen.

## PIN & Profile

- PINs werden mit **Argon2id** gespeichert (kein Klartext).
- Gast-Profil ohne PIN (bewusst für schnellen Zugriff in der Familie).
- Nach mehreren falschen PINs wird das Profil zeitweise gesperrt (`MAX_FAILED_PIN_ATTEMPTS`, `LOCKOUT_MINUTES`).

## Sessions

- Anmeldung über HttpOnly-Cookie (`einkauf_session`), SameSite=Lax.
- Sitzungsdauer über `SESSION_HOURS` (Standard: 7 Tage).
- Abmelden widerruft die Session serverseitig.
- CORS erlaubt nur Origins aus `CORS_ORIGINS` (kein `*`).

## Uploads & Medien

- Produktbilder und Ladenlogos: Größenlimit, nur gängige Rasterformate (PNG/JPG/WebP/GIF).
- **Kein SVG-Upload** (verhindert Script in SVG).
- Backup-Download nur mit Admin-Freigabe; Dateinamen streng geprüft (kein Path-Traversal).

## Offline-Sync

- Sync-Endpunkte erfordern eine gültige Session.
- Service Worker cached nur sichere GET-Antworten; Schreib-APIs gehen nicht aus dem Cache.

## Push & Backups

- VAPID-Schlüssel nur in `.env`; ohne Schlüssel bleibt Push deaktiviert.
- Backups unter `./backups`; Wiederherstellung nur mit Admin + Bestätigung.
- Backup-Dateien enthalten DB-Inhalte — sicher aufbewahren.

## Katalog / externe Lookups

- Reihenfolge: lokale Produkte → optionale Händler-Abfrage → Open Food Facts.
- Abschaltbar: `RETAILER_LOOKUP_ENABLED`, `OFF_LOOKUP_ENABLED`.
- Entfernte Produktbilder werden nur von öffentlichen http(s)-URLs gespiegelt (Schutz vor SSRF).

## Netzwerk

- PostgreSQL ist nicht nach außen veröffentlicht.
- Nur `einkauf-web` lauscht auf dem Host (Standard-Port **4000**).
- Fürs Internet: Reverse-Proxy mit HTTPS empfohlen; Cookie `COOKIE_SECURE=true` setzen.

## Ersteinrichtung

- Kein fest hinterlegter Dauer-Admin-PIN im Code.
- Solange Setup nicht abgeschlossen ist, ist die App nur für die Ersteinrichtung nutzbar.
- Keine vorinstallierten Geschäfte — der Admin legt Märkte selbst an.
