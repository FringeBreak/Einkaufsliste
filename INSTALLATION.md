# Installation (Docker)

Ziel: Die Einkaufsliste unter **Port 4000** im Browser erreichen  
(Beispiel: `http://localhost:4000` oder `http://192.168.x.x:4000`).

## Was du brauchst

- Docker und Docker Compose (v2: Befehl `docker compose`)
- Etwa 1 GB freier Speicher
- Schreibrechte im Projektordner

## 1. Dateien bereitlegen

Entpacke das Update-Archiv in einen leeren Ordner (flach — Dateien liegen direkt im Ordner, ohne äußeren `einkaufsliste/`-Wrapper):

```bash
mkdir -p ~/einkaufsliste && cd ~/einkaufsliste
tar -xzf /pfad/zu/einkaufsliste-v1.0-update.tar.gz
```

## 2. Geheimnisse setzen

```bash
cp .env.example .env
```

Öffne `.env` und setze mindestens:

- `POSTGRES_PASSWORD` — langes, eigenes Passwort
- `SECRET_KEY` — langer Zufallstext, z. B.:

```bash
# Linux
od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
# oder
openssl rand -hex 32
```

Der Host-Port ist in `docker-compose.yml` fest als **`4000:80`** eingetragen (ZimaOS-tauglich). Anderen Port brauchen? Linke Seite anpassen, z. B. `"4001:80"`, und im Browser den neuen Port nutzen.  
Nur beim Host-Netzwerk-Fallback (`docker-compose.host.yml`) lauscht nginx direkt auf **4000**.

`CORS_ORIGINS` anpassen, wenn du nicht über `localhost:4000` zugreifst, z. B.:

```env
CORS_ORIGINS=http://192.168.1.10:4000,http://localhost:4000
```

## 3. Starten

```bash
docker compose up -d --build
```

Beim ersten Start werden Datenbank-Tabellen angelegt und Standard-Kategorien gesetzt. **Keine Geschäfte** sind vorinstalliert — die legst du nach dem Setup selbst an.

Falls Container sich untereinander nicht erreichen:

```bash
docker compose -f docker-compose.host.yml up -d --build
```

## 4. Ersteinrichtung im Browser

1. Öffne `http://localhost:4000` (oder deine IP + Port 4000)
2. Administrator-Name und PIN wählen
3. Anmelden → **Admin** → Geschäft anlegen (z. B. „Supermarkt um die Ecke“)
4. Danach Artikel hinzufügen

Hard-Refresh nach Updates (Cache / Service Worker): oft Strg+Shift+R bzw. auf dem Handy „Daten löschen“ für die Seite.

## 5. Updates

Neues flaches Tar entpacken (über die vorhandenen Dateien), dann:

```bash
docker compose build
docker compose up -d
```

Migrationen und Version (`1.0.0`) laufen automatisch mit.

## ZimaOS – Compose als Custom App

1. Projektordner mit `docker-compose.yml` und `.env` bereitstellen (oder Compose in der UI importieren).  
2. Port **4000** öffnen / freigeben.  
3. Browser: `http://<zima-ip>:4000`.

Wichtig: Die Port-Zeile muss **`4000:80`** sein (Host → Container). Syntax wie `${WEB_PORT:-4000}:80` führt unter ZimaOS zu Fehlern („Ungültige Ports: -4000“). `WEB_PORT` steuert hier nicht den Host-Publish; nginx im Container lauscht auf **80**.

## Hinweise

- PostgreSQL ist **nicht** von außen erreichbar — nur die Web-Oberfläche auf Port 4000.
- Push-Benachrichtigungen brauchen oft **HTTPS**; ohne VAPID-Schlüssel in `.env` bleibt Push aus (App funktioniert trotzdem).
- Backups liegen unter `./backups` und lassen sich im Admin-Bereich verwalten.
