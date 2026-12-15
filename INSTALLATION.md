# Installation (Docker)

Ziel: Die Einkaufsliste unter **Port 4000** im Browser erreichen  
(Beispiel: `http://localhost:4000` oder `http://192.168.x.x:4000`).

Gilt für **ZimaOS, Proxmox, plain Docker** und ähnliche Hosts — ein Weg für alle.

## Was du brauchst

- Docker und Docker Compose (v2: Befehl `docker compose`)
- Etwa 1 GB freier Speicher
- Schreibrechte im Projektordner (oder nur die Compose-Datei)

## Ein Weg für alle (ohne .env, ohne Build)

1. **Compose holen** — auf GitHub die Datei [`docker-compose.yml`](https://github.com/FringeBreak/Einkaufsliste/blob/main/docker-compose.yml) öffnen → **Raw** / Download.  
   Oder: Repo klonen (`git clone https://github.com/FringeBreak/Einkaufsliste.git`).
2. **Starten**
   - **Terminal:** im Ordner mit der Datei: `docker compose up -d`  
     (auf ZimaOS oft mit `sudo`: `sudo docker compose up -d`)
   - **ZimaOS / CasaOS:** App Store → **Custom App** / Compose importieren → dieselbe Datei einfügen oder hochladen → Installieren / Starten  
     (die Datei enthält `x-casaos` mit Icon, Titel und Port **4000** — die Kachel bekommt das App-Icon automatisch)
3. **Browser:** `http://<dein-host>:4000` — Administrator anlegen, unter Admin ein Geschäft anlegen.

Keine `.env`-Datei. Kein `docker build`. Die App-Images kommen fertig von **GitHub Container Registry** (`ghcr.io`).

| Service | Image |
|---------|--------|
| `einkauf-web` | `ghcr.io/fringebreak/einkaufsliste-web:1.0.0` |
| `einkauf-api` | `ghcr.io/fringebreak/einkaufsliste-api:1.0.0` |
| `einkauf-db` | `docker.io/library/postgres:16-alpine` |

### Warum volle Image-Namen?

Früher standen kurze Namen wie `einkaufsliste-web:1.0.0` in der Compose-Datei. Manche Systeme (z. B. ZimaOS / 1Panel) haben das automatisch in einen China-Spiegel umgeschrieben (`docker.1panel.live/library/einkaufsliste-web`) — dort gibt es unsere Images nicht → **Pull denied**.  
Jetzt stehen komplette Adressen (`ghcr.io/...`, `docker.io/library/...`) in der Datei, damit jeder Host direkt von den öffentlichen Registries zieht.

Falls Container sich untereinander nicht erreichen **oder** der Browser `ERR_CONNECTION_REFUSED` auf Port 4000 zeigt:

```bash
docker compose -f docker-compose.host.yml up -d
```

Kurz prüfen (auf Zima oft mit `sudo`):

```bash
sudo docker ps -a
# einkauf-web sollte Up sein; bei Bridge-Compose: PORTS enthält 0.0.0.0:4000->80/tcp
sudo ss -ltnp | grep 4000
sudo docker logs einkauf-api --tail 50
```

## Neuinstallation auf Zima (alte App ersetzen)

Wenn noch eine alte Instanz läuft (Container oft `einkauf-web` / graue Kachel ohne Icon):

1. Alte Custom App in der Zima-UI **deinstallieren** (oder Container stoppen/entfernen).
2. **Wichtig bei Beta / neuem Compose-Default-Passwort:** Das Volume `einkauf-db-data` löschen, sonst bleibt das **alte** DB-Passwort und die API scheitert mit `password authentication failed`.  
   Media/Backups kannst du behalten (`einkauf-media`, `einkauf-backups`).
   ```bash
   sudo docker stop einkauf-web einkauf-api einkauf-db 2>/dev/null
   sudo docker rm einkauf-web einkauf-api einkauf-db 2>/dev/null
   sudo docker volume rm einkauf-db-data
   ```
   Daten **behalten** und Passwort war schon gesetzt: Volume nicht löschen — stattdessen `POSTGRES_PASSWORD` (und damit `DATABASE_URL`) auf das **alte** Passwort setzen.
3. Frische `docker-compose.yml` von GitHub holen (**Raw** von `main`, nicht eine alte Kopie):  
   https://raw.githubusercontent.com/FringeBreak/Einkaufsliste/main/docker-compose.yml
4. **Custom App** → Compose importieren → Inhalt einfügen → Installieren/**Starten**.  
   Erwartung: Kachel mit Einkaufsliste-Icon, Port **4000**.
5. Ersten Start abwarten (Images laden, oft 1–3 Minuten) → Browser: `http://<zima-ip>:4000`

Hinweis zum Files Browser: Die App speichert Daten in **Docker-Volumes** (`einkauf-db-data`, `einkauf-media`, `einkauf-backups`), nicht als normale Dateien im App-Ordner. Ein fast leerer App-Ordner ist deshalb normal.

### Fehler: `password authentication failed for user "einkauf"`

Postgres speichert das Passwort **nur beim ersten Anlegen** des Volumes. Spätere Compose-Defaults ändern es nicht.

- **Beta / frischer Start (Daten weg ok):** Volume `einkauf-db-data` wie oben löschen, Stack neu starten.
- **Daten behalten:** Altes Passwort als `POSTGRES_PASSWORD` setzen (Zima-Umgebungsvariablen oder `.env`), exakt wie beim ersten Init — User bleibt `einkauf`.

## Optional: eigene Geheimnisse (Fortgeschritten)

Nur nötig, wenn die App **außerhalb des Heimnetzes** erreichbar sein soll (oder du die öffentlichen Defaults nicht magst):

```bash
cp .env.example .env
```

In `.env` z. B. setzen:

- `POSTGRES_PASSWORD` — eigenes Passwort (**nur wirksam bei neuem** `einkauf-db-data`; bei bestehendem Volume muss es zum alten Passwort passen)  
- `SECRET_KEY` — langer Zufallstext (`openssl rand -hex 32`)

Dann erneut `docker compose up -d` (oder in Zima die Umgebungsvariablen der Custom App anpassen).

`CORS_ORIGINS` anpassen, wenn du über die LAN-IP zugreifst (sonst kann die Seite laden, API-Aufrufe aber scheitern), z. B.:

```env
CORS_ORIGINS=http://192.168.178.33:4000,http://localhost:4000,http://127.0.0.1:4000
```

Port ist fest **`4000`** (Host → Container-Port 80). Anderen Port: in `docker-compose.yml` bei `published` und bei `x-casaos.port_map` dieselbe Zahl setzen.

## Updates

Images neu ziehen und neu starten (Compose-Datei ggf. aktualisieren):

```bash
docker compose pull
docker compose up -d
```

Oder neues Release: neue Tag-Zeilen in `docker-compose.yml` (z. B. `:1.0.1`), dann `pull` + `up -d`.

## Mitwirkende: lokal bauen

```bash
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

## Hinweise

- PostgreSQL ist **nicht** von außen erreichbar — nur die Web-Oberfläche auf Port 4000.
- Push-Benachrichtigungen brauchen oft **HTTPS**; ohne VAPID-Schlüssel bleibt Push aus (App funktioniert trotzdem).
- Backups liegen im Docker-Volume `einkauf-backups` und lassen sich im Admin-Bereich verwalten.
- Syntax wie `${WEB_PORT:-4000}:80` unter ZimaOS **nicht** verwenden (Fehler „Ungültige Ports: -4000“).
- Images müssen in GHCR **öffentlich** sein. Nach dem ersten Actions-Lauf ggf. unter GitHub → Packages die Sichtbarkeit auf Public stellen.
- Zima/CasaOS lesen den Block `x-casaos` (Icon-URL, Haupt-Service `einkauf-web`, `port_map: "4000"`). Plain Docker und Proxmox ignorieren diesen Block.
