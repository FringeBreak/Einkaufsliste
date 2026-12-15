# Installation (Docker)

Ziel: Die Einkaufsliste im Browser erreichen. Intern lauscht die UI auf **Port 4000**.  
Beispiele: `http://localhost:4000`, `http://192.168.x.x:4000` oder über Reverse Proxy `https://einkauf.home`.  
Es gibt **keinen festen Pflicht-Host** — Hostname und Base-URL sind frei (Proxy-freundlich).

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

### Warum „Deinstallieren“ in Zima die alten Daten oft lässt

Zima / CasaOS Custom App entfernt meist nur den **Compose-Stack** (Container).  
**Named Volumes** (`einkauf-db-data`, `einkauf-media`, `einkauf-backups`) und oft auch **Images** bleiben liegen. Deshalb sind alte Listen / das alte DB-Passwort nach der Neuinstallation noch da.

Die Daten liegen **nicht** unter `/DATA/AppData/…` als normale Dateien. Der App-Ordner im Files Browser wirkt oft leer — das ist normal. Speicherung = Docker-Volumes (überall gleich: Zima, Proxmox, NAS, PC). Pfad anzeigen:

```bash
sudo docker volume ls | grep einkauf
sudo docker volume inspect einkauf-db-data
# → Mountpoint z. B. /var/lib/docker/volumes/einkauf-db-data/_data
```

Fremde Installationen brauchen **keine** feste Verzeichnisstruktur — nur diese Compose-Datei und Docker.

### Restlos entfernen (Beta / wirklich frischer Start)

**Achtung:** Alle Listen, Profile und Medien gehen verloren.

Auf dem Zima (SSH/Terminal), Befehle oft mit `sudo`:

```bash
# 1) Noch vorhandene Container anzeigen
sudo docker ps -a | grep einkauf

# 2) Container stoppen und entfernen (Fehler „not found“ ist ok)
sudo docker stop einkauf-web einkauf-api einkauf-db
sudo docker rm einkauf-web einkauf-api einkauf-db

# 3) Volumes auflisten und löschen (= Daten weg)
sudo docker volume ls | grep einkauf
sudo docker volume rm einkauf-db-data einkauf-media einkauf-backups

# 4) Optional: Netzwerk und Images (nur Speicherplatz)
sudo docker network rm einkauf-net 2>/dev/null
# sudo docker rmi ghcr.io/fringebreak/einkaufsliste-web:1.0.0
# sudo docker rmi ghcr.io/fringebreak/einkaufsliste-api:1.0.0
```

Zusätzlich in der Zima-UI die Custom App **deinstallieren**, falls die Kachel noch da ist (Reihenfolge egal: UI zuerst oder Terminal zuerst).

### Frisch installieren

1. Compose von **main** holen (**Raw**, keine alte Kopie):  
   https://raw.githubusercontent.com/FringeBreak/Einkaufsliste/main/docker-compose.yml
2. **Custom App** → Compose importieren → Inhalt einfügen → Installieren/**Starten**.  
   Erwartung: Kachel mit Einkaufsliste-Icon, Port **4000**.
3. 1–3 Minuten warten (Images laden) → Browser: `http://<zima-ip>:4000` → Administrator neu anlegen.

Kurz prüfen:

```bash
sudo docker ps -a
# alle drei Up; einkauf-web nicht nur „Created“
sudo ss -ltnp | grep 4000
# 0.0.0.0:4000
```

### Nur App ersetzen, Daten behalten

Volumes **nicht** löschen. Alte Custom App deinstallieren → neue Compose importieren → starten.  
Bei `password authentication failed`: entweder altes `POSTGRES_PASSWORD` setzen oder bewusst nur `einkauf-db-data` löschen (siehe unten).

### Fehler: `password authentication failed for user "einkauf"`

Postgres speichert das Passwort **nur beim ersten Anlegen** des Volumes. Spätere Compose-Defaults ändern es nicht.

- **Beta / frischer Start (Daten weg ok):** Volume `einkauf-db-data` löschen (bei restlosem Aufräumen mit den anderen Volumes), Stack neu starten.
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

Frontend nutzt **relative** `/api`-URLs. Hinter einem Reverse Proxy mit gleicher Origin (empfohlen) brauchst du oft **kein** CORS.

Wenn du die Seite unter einer anderen Origin öffnest (andere IP/Hostname ohne Proxy), Origins setzen — `CORS_ORIGINS` und/oder `ALLOWED_ORIGINS` (die API wertet beide; in der Compose kein nested `${…:-${…}}`, das bricht Zima):

```env
CORS_ORIGINS=http://192.168.178.33:4000,http://localhost:4000,http://127.0.0.1:4000
# Reverse Proxy Beispiel:
# CORS_ORIGINS=https://einkauf.home,http://localhost:4000
# ALLOWED_ORIGINS=https://einkauf.home,http://localhost:4000
# COOKIE_SECURE=true
```

Interner Port bleibt **`4000`** (Host → Container-Port 80). Anderen Port: in `docker-compose.yml` bei `published` und bei `x-casaos.port_map` dieselbe Zahl setzen.  
Reverse Proxy: [docs/reverse-proxy.md](docs/reverse-proxy.md).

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

- PostgreSQL ist **nicht** von außen erreichbar — nur die Web-Oberfläche (intern Port 4000, oder dein Proxy-Hostname).
- Push-Benachrichtigungen brauchen oft **HTTPS**; ohne VAPID-Schlüssel bleibt Push aus (App funktioniert trotzdem).
- Backups liegen im Docker-Volume `einkauf-backups` und lassen sich im Admin-Bereich verwalten.
- Syntax wie `${WEB_PORT:-4000}:80` unter ZimaOS **nicht** verwenden (Fehler „Ungültige Ports: -4000“).
- Images müssen in GHCR **öffentlich** sein. Nach dem ersten Actions-Lauf ggf. unter GitHub → Packages die Sichtbarkeit auf Public stellen.
- Zima/CasaOS lesen den **top-level**-Block `x-casaos` (Icon-URL, Haupt-Service `einkauf-web`, `port_map: "4000"`). Plain Docker und Proxmox ignorieren diesen Block. Die Kachel kann `:4000` zeigen — im Browser darfst du trotzdem `einkauf.home` nutzen.
- **Nicht** in die Compose schreiben (bricht Zima Custom-App Import/Update mit „invalid user override…“): `x-casaos` unter einzelnen Services, Shell-`command` mit `$$`, `depends_on.restart`, nested `${a:-${b:-…}}`, spitze Klammern `<>` in Tips. Workaround bei dem Fehler: frische Compose von `main` (Raw) neu einfügen oder per Terminal `sudo docker compose pull && sudo docker compose up -d`.
