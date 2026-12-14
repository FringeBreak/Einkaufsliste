# Einkaufsliste

<p align="center">
  <img src="icon.png" alt="Einkaufsliste Icon" width="128" height="128" />
</p>

Lokale Familien-Einkaufslisten-App (PWA) für Docker Compose — NAS, Linux-Server, Heimrechner.

**Standard-Port: 4000** (Host → Container `4000:80` in `docker-compose.yml`).

## Was kann die App?

- Ersteinrichtung mit Administrator-Name + PIN (kein fest hinterlegter Dauer-PIN)
- Profile mit PIN, Gast ohne PIN, Sperre nach Fehlversuchen
- Geschäfte selbst anlegen (keine vorinstallierten Märkte)
- Artikel hinzufügen (manuell, Katalog, Barcode-Scan, Sprache)
- Startseite bedarfsgesteuert: Was fehlt — und wo?
- Einkaufsmodus je Geschäft
- Admin-Bereich: Profile, Rechte, Geschäfte, Kategorien, Katalog, Backups
- Offline-Sync (IndexedDB), Themes, optionale Web-Push-Benachrichtigungen

## Schnellstart

Keine `.env` nötig für den ersten Start — Compose bringt sichere Heimnetz-Defaults mit.

```bash
docker compose up -d --build
```

Browser: `http://localhost:4000` (oder `http://<dein-host>:4000`)

Fallback bei Netzwerkproblemen zwischen Containern:

```bash
docker compose -f docker-compose.host.yml up -d --build
```

### ZimaOS (Custom App) — ohne .env

1. `docker-compose.yml` von GitHub holen (Raw / Download) oder Repo klonen  
2. In ZimaOS: **App Store → Custom App → Compose importieren** → Datei einfügen/hochladen  
3. Starten → Port **4000** öffnen → `http://<zima-ip>:4000`

Falls die UI nach einem **Bildnamen** fragt: `einkaufsliste-web:1.0.0` (API: `einkaufsliste-api:1.0.0`, DB: `postgres:16-alpine`).

Optional später (nur wenn die App von außerhalb des Heimnetzes erreichbar sein soll): eigene `SECRET_KEY` / `POSTGRES_PASSWORD` in der Compose-Umgebung oder einer `.env` setzen — siehe [INSTALLATION.md](INSTALLATION.md).

## Projektstruktur

| Ordner / Datei | Bedeutung |
|----------------|-----------|
| `frontend/` | React-Oberfläche (Browser) |
| `backend/` | API, Datenbank-Logik, Migrationen |
| `nginx/` | Webserver + Weiterleitung `/api` |
| `docker-compose.yml` | Startet Datenbank + API + Web zusammen |
| `docs/` | Architektur-Hinweise |
| `icon.png` / `icon.svg` | App-Icon (GitHub / Readme) |
| `.env.example` | Optionale Vorlage für eigene Geheimnisse |

## Dokumentation

- [INSTALLATION.md](INSTALLATION.md) – Installation Schritt für Schritt
- [SECURITY.md](SECURITY.md) – PIN, Sessions, Geheimnisse
- [CHANGELOG.md](CHANGELOG.md) – Versionshistorie
- [docs/adr-001-architecture.md](docs/adr-001-architecture.md) – Architektur

## Entwicklung

```bash
cd backend && pip install -r requirements.txt && pytest
cd frontend && npm install && npm test
```

Version: **1.0.0**
