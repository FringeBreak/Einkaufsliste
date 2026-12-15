# Einkaufsliste

<p align="center">
  <img src="icon.png" alt="Einkaufsliste Icon" width="128" height="128" />
</p>

Lokale Familien-Einkaufslisten-App (PWA) für Docker Compose — NAS, Linux-Server, Heimrechner, ZimaOS, Proxmox.

**Standard-Port: 4000** (intern/LAN; Host → Container-Port 80). Öffentlicher Hostname frei — auch Reverse Proxy wie `einkauf.home` (siehe [docs/reverse-proxy.md](docs/reverse-proxy.md)).

## Was kann die App?

- Ersteinrichtung mit Administrator-Name + PIN (kein fest hinterlegter Dauer-PIN)
- Profile mit PIN, Gast ohne PIN, Sperre nach Fehlversuchen
- Geschäfte selbst anlegen (keine vorinstallierten Märkte)
- Artikel hinzufügen (manuell, Katalog, Barcode-Scan, Sprache)
- Startseite bedarfsgesteuert: Was fehlt — und wo?
- Einkaufsmodus je Geschäft
- Admin-Bereich: Profile, Rechte, Geschäfte, Kategorien, Katalog, Backups
- Offline-Sync (IndexedDB), Themes, optionale Web-Push-Benachrichtigungen

## Schnellstart (alle Hosts)

Keine `.env` nötig. Kein lokales Bauen. Nur Compose holen und starten — fertige Images kommen von GitHub Container Registry (`ghcr.io`).

```bash
# 1) Compose-Datei speichern (oder Repo klonen)
# 2) Starten:
docker compose up -d
```

Browser: `http://localhost:4000`, `http://<dein-host>:4000` oder über Proxy z. B. `https://einkauf.home`

**ZimaOS / CasaOS:** dieselbe `docker-compose.yml` als Custom App importieren → Installieren/**Starten** → Port **4000**. Die Datei enthält `x-casaos` (Icon, Titel, Port). Bei „Verbindung abgelehnt“: `sudo docker ps` prüfen (braucht `0.0.0.0:4000`) oder Fallback `docker-compose.host.yml`.  
Alte Daten nach Deinstall? Named Volumes bleiben oft liegen — restlos aufräumen: [INSTALLATION.md](INSTALLATION.md#neuinstallation-auf-zima-alte-app-ersetzen).

**Warum volle Image-Namen?** Früher hießen die Images nur `einkaufsliste-web:1.0.0`. Manche Hosts (z. B. Zima/1Panel) haben das in einen China-Spiegel umgeschrieben (`docker.1panel.live/library/...`) → Pull abgelehnt. Jetzt stehen in der Compose-Datei feste öffentliche Adressen (`ghcr.io/fringebreak/...`).

Images:

| Service | Image |
|---------|--------|
| Web | `ghcr.io/fringebreak/einkaufsliste-web:1.0.0` |
| API | `ghcr.io/fringebreak/einkaufsliste-api:1.0.0` |
| DB | `docker.io/library/postgres:16-alpine` |

Fallback bei Netzwerkproblemen zwischen Containern:

```bash
docker compose -f docker-compose.host.yml up -d
```

Optional später (nur wenn die App von außerhalb des Heimnetzes erreichbar sein soll): eigene `SECRET_KEY` / `POSTGRES_PASSWORD` setzen — siehe [INSTALLATION.md](INSTALLATION.md).

## Projektstruktur

| Ordner / Datei | Bedeutung |
|----------------|-----------|
| `frontend/` | React-Oberfläche (Browser) |
| `backend/` | API, Datenbank-Logik, Migrationen |
| `nginx/` | Webserver + Weiterleitung `/api` |
| `docker-compose.yml` | Pull-and-run (GHCR-Images, Port 4000) |
| `docker-compose.build.yml` | Optional: lokal bauen (Mitwirkende) |
| `docs/` | Architektur-Hinweise |
| `icon.png` / `icon.svg` | App-Icon (GitHub / Readme) |
| `.env.example` | Optionale Vorlage für eigene Geheimnisse |

## Dokumentation

- [INSTALLATION.md](INSTALLATION.md) – Installation Schritt für Schritt
- [docs/reverse-proxy.md](docs/reverse-proxy.md) – Reverse Proxy / freier Hostname
- [SECURITY.md](SECURITY.md) – PIN, Sessions, Geheimnisse
- [CHANGELOG.md](CHANGELOG.md) – Versionshistorie
- [docs/adr-001-architecture.md](docs/adr-001-architecture.md) – Architektur

## Entwicklung / lokal bauen

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

Tests:

```bash
cd backend && pip install -r requirements.txt && pytest
cd frontend && npm install && npm test
```

**Release:** Version in Compose-Tags und Workflow `IMAGE_VERSION` anheben, auf `main` mergen bzw. Git-Tag (`v1.0.1`) pushen — GitHub Actions baut und pusht Images nach GHCR (amd64 + arm64).

Version: **1.0.0**
