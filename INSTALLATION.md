# Installation (Docker)

Ziel: Die Einkaufsliste unter **Port 4000** im Browser erreichen  
(Beispiel: `http://localhost:4000` oder `http://192.168.x.x:4000`).

## Was du brauchst

- Docker und Docker Compose (v2: Befehl `docker compose`)
- Etwa 1 GB freier Speicher
- Schreibrechte im Projektordner

## ZimaOS – schnell (ohne .env)

Genau drei Schritte:

1. **Compose holen** — auf GitHub die Datei [`docker-compose.yml`](https://github.com/FringeBreak/Einkaufsliste/blob/main/docker-compose.yml) öffnen → Raw/Download (oder das ganze Repo klonen, wenn du lokal bauen willst).  
2. **Custom App** — in ZimaOS: App Store → Custom App → Compose importieren → Inhalt der Datei einfügen oder Datei wählen.  
3. **Starten** — App starten, Port **4000** freigeben, Browser: `http://<zima-ip>:4000`

Keine `.env`-Datei anlegen. Passwort und `SECRET_KEY` haben Heimnetz-Defaults in der Compose-Datei.

Falls Zima nach einem **Bild** / Image fragt:

| Service | Bildname |
|---------|----------|
| `einkauf-web` | `einkaufsliste-web:1.0.0` |
| `einkauf-api` | `einkaufsliste-api:1.0.0` |
| `einkauf-db` | `postgres:16-alpine` |

Hinweis: Die Services `einkauf-api` und `einkauf-web` werden beim ersten Start **gebaut** (`build:` + `image:`). Dafür braucht Zima den Projektordner (Repo) oder du startest einmal per Terminal im geklonten Ordner mit `docker compose up -d --build`.

Administrator-Name + PIN im Browser wählen, danach unter **Admin** ein Geschäft anlegen.

## Klassisch (Terminal)

### 1. Dateien bereitlegen

Repo klonen oder Update-Archiv flach entpacken:

```bash
git clone https://github.com/FringeBreak/Einkaufsliste.git
cd Einkaufsliste
```

### 2. Starten (ohne .env)

```bash
docker compose up -d --build
```

Beim ersten Start werden Datenbank-Tabellen angelegt und Standard-Kategorien gesetzt. **Keine Geschäfte** sind vorinstalliert.

Falls Container sich untereinander nicht erreichen:

```bash
docker compose -f docker-compose.host.yml up -d --build
```

### 3. Ersteinrichtung im Browser

1. Öffne `http://localhost:4000` (oder deine IP + Port 4000)
2. Administrator-Name und PIN wählen
3. Anmelden → **Admin** → Geschäft anlegen
4. Danach Artikel hinzufügen

Hard-Refresh nach Updates: oft Strg+Shift+R.

## Optional: eigene Geheimnisse (Fortgeschritten)

Nur nötig, wenn die App **außerhalb des Heimnetzes** erreichbar sein soll (oder du die öffentlichen Defaults nicht magst):

```bash
cp .env.example .env
```

In `.env` z. B. setzen:

- `POSTGRES_PASSWORD` — eigenes Passwort  
- `SECRET_KEY` — langer Zufallstext (`openssl rand -hex 32`)

Dann erneut `docker compose up -d` (oder in Zima die Umgebungsvariablen der Custom App anpassen).

`CORS_ORIGINS` anpassen, wenn du nicht über `localhost:4000` zugreifst, z. B.:

```env
CORS_ORIGINS=http://192.168.1.10:4000,http://localhost:4000
```

Port ist fest **`4000:80`**. Anderen Port: linke Seite in `docker-compose.yml` ändern (z. B. `"4001:80"`).

## Updates

```bash
git pull
docker compose build
docker compose up -d
```

Oder neues flaches Tar über die vorhandenen Dateien entpacken, dann dieselben Build/Up-Befehle.

## Hinweise

- PostgreSQL ist **nicht** von außen erreichbar — nur die Web-Oberfläche auf Port 4000.
- Push-Benachrichtigungen brauchen oft **HTTPS**; ohne VAPID-Schlüssel bleibt Push aus (App funktioniert trotzdem).
- Backups liegen unter `./backups` und lassen sich im Admin-Bereich verwalten.
- Syntax wie `${WEB_PORT:-4000}:80` unter ZimaOS **nicht** verwenden (Fehler „Ungültige Ports: -4000“).
