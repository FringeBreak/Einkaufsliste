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

1. `.env.example` nach `.env` kopieren und Passwörter/`SECRET_KEY` setzen  
2. Starten:

```bash
docker compose up -d --build
```

3. Browser: `http://localhost:4000` (oder `http://<dein-host>:4000`)

Fallback bei Netzwerkproblemen zwischen Containern:

```bash
docker compose -f docker-compose.host.yml up -d --build
```

### ZimaOS (Custom App / Compose-Import)

1. `docker-compose.yml` (+ `.env` mit Geheimnissen) importieren bzw. Ordner deployen  
2. Port **4000** freigeben / öffnen (Mapping `4000:80` — nginx lauscht im Container auf 80)  
3. App unter `http://<zima-ip>:4000` öffnen  

Kein `${WEB_PORT:-…}` in der Port-Zeile — ZimaOS würde das sonst als ungültigen Port (z. B. `-4000`) ablehnen.

## Projektstruktur

| Ordner / Datei | Bedeutung |
|----------------|-----------|
| `frontend/` | React-Oberfläche (Browser) |
| `backend/` | API, Datenbank-Logik, Migrationen |
| `nginx/` | Webserver + Weiterleitung `/api` |
| `docker-compose.yml` | Startet Datenbank + API + Web zusammen |
| `docs/` | Architektur-Hinweise |
| `icon.png` / `icon.svg` | App-Icon (GitHub / Readme) |
| `.env` | Geheimnisse (nicht in Git) |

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
