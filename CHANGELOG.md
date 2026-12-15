# Changelog

## Unreleased – Zima Custom-App Override-Fix (2026-12-15)

### Behoben
- **ZimaOS/CasaOS:** Fehler „invalid user override: generated override does not reproduce submitted Compose“ beim Compose-Import/Update
- Ursache: Service-`x-casaos`, Multiline-`command` mit `$$`, `depends_on.restart`, `host_ip` und nested `${a:-${b}}` — Zima normalisiert/entfernt das; die erzeugte Override passt dann nicht mehr zur eingereichten Compose

### Geändert
- Compose nur noch top-level `x-casaos`; API-Start weiter über Image-CMD + `depends_on` healthy; Port **4000** unverändert
- `x-casaos.version`: `1.0.2`

## Unreleased – UI-Überlagerung + Proxy-Host (2026-12-15)

### Behoben
- **Markt-Seite:** Header (Zurück + Marktname) wieder in einer Zeile; Overflow-Menü (⋯) liegt über dem Listeninhalt (`z-index`), ohne Layout-Kollision
- **Katalog:** CSS-Grid für Pflege-Zeilen korrigiert — „Bearbeiten“ / „+ Hinzufügen“ überlagern Metadaten (z. B. Sonstiges · Aldi) nicht mehr

### Geändert
- **Proxy-freundlich:** relative `/api`-URLs bleiben; `ALLOWED_ORIGINS` als Alias zu `CORS_ORIGINS`; `COOKIE_SECURE` in Compose; kein erzwungener öffentlicher Host (Port 4000 intern)
- Kurz-Doku: [docs/reverse-proxy.md](docs/reverse-proxy.md), Hinweise in INSTALLATION / README / `.env.example`

## Unreleased – Themes + Einkauf A (2026-12-15)

### Geändert
- **Themes:** Frischmarkt klar, Ladenlicht, Familienküche (Spec); Legacy `kuehlregal`/`familienzettel` werden normalisiert
- **Ladenlicht:** folgt `prefers-color-scheme` (Hell standard, Dunkel bei System-Dark)
- **Einkauf A:** „Einkauf starten“ / `/shop/…` entfernt; Abhaken in der Markt-Liste; stille Presence + Hinweis „… ist gerade bei … einkaufen“

## Unreleased – UX: Katalog-Pflege + Listen-Vorschaubilder (2026-12-15)

### Neu
- **Vorschaubilder** in Markt-Liste (Katalogbild bzw. Motiv)
- **Tipp auf Produkt** öffnet große Produktansicht; bei Katalog-Link Weiter zu Bearbeiten
- **Katalog = Produktpflege:** anlegen/bearbeiten mit Filtern; Liste nur über „Hinzufügen“
- Admin-Tab Produkte verweist auf den Katalog (keine Doppel-Pflege)

### Geändert
- `/api/items` liefert `product_id` + `image_url`; `GET`/`PATCH /api/products/{id}` für Katalog-Detail

## Unreleased – Kamerabild zuverlässig speichern (2026-12-15)

### Behoben
- Produktfoto von der Kamera ging oft verloren: Upload scheiterte still an Nginx-1-MB-Limit; jetzt Kompression vor Upload, `client_max_body_size 10m`, Fehler sichtbar + einmal Retry

## Unreleased – UX: Ein-Tipp Erledigt + einheitliche Navigation (2026-12-15)

### Geändert
- **Erledigt:** Ein Tipp in Markt-Liste und Einkaufsmodus — kein Preis-Dialog davor
- **Navigation:** `AppChrome` auf den Hauptseiten; Bottom-Nav Home / Hinzufügen / Mehr (statt StatusBar-Doppelung + FAB)
- **Admin:** Tab „Profil“ → „Nutzer“; Option „Gast sieht Preise“ entfernt (Preise kein DB-Bestandteil) + kurzer Hinweis

## 1.0.2 – Port 4000 Connection Refused (2026-12-15)

### Behoben
- Web startet sobald die API-Container laufen (`service_started`), nicht erst bei healthy — sonst bleibt Port **4000** zu (`ERR_CONNECTION_REFUSED`)
- Port-Bindung explizit `host_ip: "0.0.0.0"` (LAN, nicht nur localhost)
- API wartet auf Postgres (`pg_isready`-Schleife) und hat längeren Healthcheck-`start_period`
- `docker-compose.host.yml`: gleiches `x-casaos` + weichere Depends — Fallback wenn Bridge API↔DB blockiert
- Doku/Checkliste für Zima: Container, `0.0.0.0:4000`, Logs, Host-Compose
- Klar dokumentiert: `password authentication failed` = altes Volume `einkauf-db-data` vs. neues Default-Passwort — Volume reset oder Passwort angleichen
- Doku: restlose Zima-Neuinstallation — warum UI-Deinstall Volumes lässt, `docker volume ls/inspect/rm`, frischer Start von `main`

## 1.0.1 – ZimaOS Custom-App Start + Icon (2026-12-15)

### Behoben
- ZimaOS/CasaOS: `x-casaos`-Metadaten (Icon-URL, `main: einkauf-web`, `port_map: "4000"`) — Kachel bekommt Icon und öffnet Port 4000
- ZimaOS: Port in langer Compose-Form (`target`/`published`) statt Kurzform `"4000:80"`
- Portable Volumes: `./backups` durch Named Volume `einkauf-backups` ersetzt (Custom-App-Arbeitsordner auf Zima oft leer/tmp)
- Top-level `name: einkaufsliste` für stabile CasaOS-Projektidentität
- Doku: Re-Install-Schritte und Hinweis, dass App-Daten in Docker-Volumes liegen

## 1.0.0 – Public release (2026-12-14)

### Neu / Behoben
- Öffentliche V1: allgemeine Docker-Compose-Nutzung (nicht nur ZimaOS)
- **Keine vorinstallierten Geschäfte** — Admin legt Märkte selbst an
- Version überall **1.0.0** (API, package, Service-Worker-Cache, Alembic `018_v1_public_release`)
- Code-/Doku-Bereinigung: interne Chat-/Scorecard-Reste entfernt
- Sicherheit: kein SVG-Logo-Upload, SSRF-Schutz bei Bild-URL-Spiegelung, CORS ohne `*`, Sicherheits-Header
- Sensible Leer-Startseite mit Hinweis „Geschäft anlegen“
- ZimaOS: Port fest `4000:80` (kein `${WEB_PORT:-…}`)
- ZimaOS/Anfänger: `SECRET_KEY` und `POSTGRES_PASSWORD` mit Heimnetz-Defaults — **keine `.env` nötig** zum Import
- **Portable Images:** `docker-compose.yml` nur noch `image:` mit `ghcr.io/fringebreak/einkaufsliste-{web,api}:1.0.0` (kein `build:`) — Pull-and-run auf Zima/Proxmox/Docker; CI pusht multi-arch (amd64/arm64) nach GHCR; Postgres als `docker.io/library/postgres:16-alpine`

## 7.5.0 – Exact Target-UI 9.5 (2026-12-14)

### Neu / Behoben
- **Chrome:** Online + Name + **ein** Overflow-Menü (Einstellungen/Katalog/Abmelden/Sync)
- **Home:** nur Bedarf-Karte + Markt-Logos; kurze Summary mit Store-Pills
- **Markt-Liste:** sauberer Header (Zurück, Titel, Einkauf starten) — kein Sync/Design/Logout; dichte Zeilen Thumb+Name+Menge+Erledigt
- **Katalog:** Suche dominant, Filter-Chips, Hinzufügen pro Zeile, CSV eingeklappt
- Struktur für alle drei Themes; Theme-Charakter bleibt
- Alembic `017_v75_exact_target_ui`; SW `einkauf-shell-v7.5`

## 7.4.0 – High UX: Demand-Home + kompakte Listen (2026-12-14)

### Neu / Behoben
- **Startseite ohne Offene Liste:** nur Bedarf + Märkte; Liste erst nach Markt-Tipp
- Store-Listen noch dichter (ultra-kompakte Zeilen für ~50 Artikel)
- Ehrliche Copy: „dringend“ nur bei Urgency urgent; sonst „offen“
- Artikelnamen in der Anzeige großgeschrieben
- Homes farbiger (kräftigere Verläufe/Akzente), weiterhin ohne Wallpaper
- Alembic `016_v74_high_ux`; SW `einkauf-shell-v7.4`

## 7.3.0 – Usability-Politur (2026-12-14)

### Neu / Behoben
- Homes etwas farbiger (flache Verläufe/Akzente), weiterhin ohne Wallpaper
- Store-Listen kompakter (dichte Foto-Zeilen für viele Artikel)
- Motiv-Fallback: kein falsches Lebensmittel-Foto mehr (z. B. Linsen ≠ Orangen); Platzhalter oder echtes Produktbild
- Katalog: Suche filtert die Tabelle sofort beim Tippen
- Frischmarkt: offene Liste heißt „Offene Liste“, nicht „Dringend“
- Alembic `015_v73_usability`; SW `einkauf-shell-v7.3`

## 7.2.0 – Echte Theme-Grafik in Home + Listen (2026-12-14)

### Neu / Behoben
- **Warum 7.1 wirkungslos wirkte:** Bei normalen offenen Artikeln (0× Dringend) zeigte Home nur Metriken/Store-Zeile — keine Foto-Karten. Store-Liste nutzte weiter die Utility-ItemCard ohne Theme-Variante.
- Home zeigt jetzt **alle offenen** Artikel als integrierte Foto-Karten (Kühlregal-Regal, Frischmarkt-Thumb, Familien-Slips)
- Store-Detail übernimmt dieselbe Theme-Grafik
- Motiv-Bilder sind **Vite-Bundles** (nicht nur `/public`), SW-Cache `einkauf-shell-v7.2`
- Home-API liefert `open_items`; Alembic `014_v72_theme_graphics`

## 7.1.0 – Integrierte Themes (Art Director) (2026-12-14)

### Neu / Behoben
- Wallpaper-Hintergründe entfernt; Fotos nur noch **in** Karten / Karussell / Slips
- Themes folgen dem freigegebenen WYSIWYG-Vertrag (Frischmarkt, Kühlregal Nacht, Familienzettel)
- Flache Flächen, knappe Texte, Demand-first unverändert; Name + Zahnrad oben rechts
- Alembic `013_v71_integrated_themes`

## 7.0.0 – UX-Aufräumen + Stimmungs-Themes (2026-12-14)

### Neu / Behoben
- Drei Themes mit echten Mood-Bildern (Frischmarkt, Kühlregal Nacht, Familienzettel) – nicht nur Farben
- Startseite demand-first: Brauchen wir etwas? Wo? Keine doppelte Geschäftsliste
- Profilname + Einstellungen/Katalog als Icons oben rechts
- Familien-Katalog mit Filtertabelle + Freitext-Hinzufügen für alle
- CSV-Import empfohlen; Händler-Scraping nur noch unter Admin → Erweitert
- Alembic `012_v7_ux_themes`

## 6.5.0 – Scan speichern + Kamera nach Abbruch (2026-12-14)

### Behoben
- Erkanntes Produkt nach Scan/Lookup lässt sich speichern: bei API-Fehler Fallback auf Dexie + Sync-Queue; Barcode-409 löst vorhandenes Produkt auf; Geschäft wird nachgeladen falls die Store-Liste noch leer war
- Kamera startet nach Abbruch/Zurück wieder ohne Seiten-Reload: Scanner-Instanz + MediaStream-Tracks werden freigegeben; kein Neustart unter dem Bestätigungsdialog (Race behoben)
- Nah-Scan unverändert: Standard-Rückkamera, kein Digitalzoom
- Alembic `011_v65_scan_save_camera`

## 6.4.0 – Phone Nah-Scan zuverlässig (2026-11-15)

### Behoben
- Smartphone: Standard-Rückkamera statt Ultraweit; Nah bei ~10–25 cm ohne Digitalzoom; Autofokus continuous/near + ImageCapture-Wakeup; Zoom auf 1× (kein zoom>1)
- Großer Scan-Rahmen + EAN_13/EAN_8/UPC_A/UPC_E, fps 20, BarcodeDetector wenn verfügbar — Desktop erkennt fokussierte Barcodes zuverlässiger
- Alembic `010_v64_phone_near_scan`

## 6.3.0 – Nah-Scan ohne Zoom + Namen/Import (2026-11-15)

### Behoben / Neu
- Barcode-Kamera: **kein Digitalzoom** mehr (kein CSS `scale`, kein `zoom > 1`); nur native Nahaufnahme + Autofokus
- Produktnamen: Händler-Seiten-Titel (Chrome, z. B. „ALDI Süd – Gutes für Alle…“) werden verworfen; Open Food Facts Titel/Bild bevorzugt (Regression EAN `4069365382097`)
- Admin: **Katalog pro Geschäft** importieren (mit optionalen OFF-Fotos); gemischter Seed-Button klar als sekundär beschriftet
- Alembic `009_v63_scan_import`

## 6.2.0 – Nahfokus-Scan + Admin-Logos (2026-11-15)

### Behoben / Neu
- Barcode-Kamera: Nahaufnahme mit Autofokus/mildem Zoom wo verfügbar; engeres Viewfinder; CSS-Zentrumvergrößerung; deutscher Hinweis wenn Fokus fehlt
- Admin → Geschäfte: Name, Reihenfolge, Aktiv bearbeiten; Logo hochladen (PNG/JPG/WebP/SVG) → `logo_path` / `logo_url`
- Home/Listen nutzen hochgeladenes Logo, sonst Seed-`logo_key`
- Alembic `008_v62_store_logos`

## 6.1.0 – Feedback: Themes, Add-Flow, Scan (2026-11-15)

### Neu / Behoben
- Themes näher an Moodboard-Mockups (Frischmarkt / Kühlregal Nacht / Familienzettel): Layout, Atmosphäre, Logo-Leiste, Chalkboard
- Manuelles Hinzufügen: Markt → Kategorie → scrollbare Katalog-Vorschläge (Filter + Suche); „Neues Produkt“
- Seed füllt jetzt auch `products` (mit store/category) für Vorschläge
- Scan: weite Kamerasicht (großes qrbox, Zoom-Reset), Lookup immer lokal→Händler→OFF mit Ladezustand/Fehlermeldung
- Katalog-Scan (`/scan?mode=catalog`) mit Toggle „Auch auf Liste“
- Alembic `007_v61_feedback`

## 6.0.0 – V2 UX + Katalog (2026-11-15)

### Neu
- Drei Themes pro Profil: Frischmarkt (Default), Kühlregal Nacht, Familienzettel — Settings mit Live-Swatches, Sync über API/Dexie
- Mobile-first Layout (~390px), größere Touch-Ziele, Safe-Area
- Markt-Logos (lokale SVG-Platzhalter unter `frontend/public/stores/`)
- EAN-Lookup: lokal → Händler-Seed/Live (optional) → Open Food Facts; Bestätigungsdialog mit Bild + Kamera/Galerie
- Begrenzter Katalog-Seed (`backend/data/catalog_seed.json`), Admin-Import idempotent; Alembic `006_v2_ux_catalog`
- Produktbilder (`image_url` / `image_path`), Katalog-Cache, SW v6

## 5.0.0 – Phase 5 Notifications & Backups (2026-11-15)

### Neu
- Web Push (VAPID): Opt-in pro Profil, Ereignisse für dringend / Einkaufsstart / Tageserinnerung, optionale Ruhezeiten
- Einstellungen-Seite für Benachrichtigungen; Admin zeigt Push-Status
- Automatische DB-Backups (täglich), Retention 7 Tage, Admin: anlegen / download / wiederherstellen
- Alembic `005_phase5`; SW v5 mit Push-Handler

## 4.0.0 – Phase 4 Smart Capture (2026-11-15)

### Neu
- Barcode-Scan (Kamera + manuelle Eingabe), Produkt-Lookup und Verknüpfung
- Spracheingabe (Web Speech API, Deutsch) mit Bestätigungsdialog vor dem Speichern
- FAB: Scannen und Sprache aktiv
- Produktfeld `barcode` (Alembic `004_phase4`), Admin kann Barcodes setzen

## 3.0.0 – Phase 3 Offline-Sync (2026-11-15)

### Neu
- Bidirektionale Offline-Sync: Dexie/IndexedDB, Sync-Queue, Service Worker v4
- API `GET /api/sync/pull`, `POST /api/sync/push`, Idempotenz per `client_mutation_id`
- Konfliktpolitik: Last-Write-Wins nach `updated_at` (siehe `docs/adr-001-phase3-sync.md`)
- Statusleiste: Online/Offline, ausstehende Änderungen, „Jetzt synchronisieren“
- Einkaufsmodus und Artikeländerungen offline nutzbar; Abgleich nach Reconnect
- Alembic-Migration `003_phase3` (`sync_mutation_logs`)

## 2.0.0 – Phase 2 (2026-11-13)

### Neu
- Einkaufsmodus mit Kategorie-Sortierung, großen Touch-Zeilen, „Nicht gefunden“, optionalem Preis
- Live-Einkaufspräsenz (ohne harte Sperre), Wake-Lock sofern verfügbar
- Kategorien, Produktstammdaten (Basis), Alternativ-Geschäfte
- Papierkorb (30 Tage), Wiederherstellen / Purge
- Admin-Bereich mit separatem Admin-PIN: Profile, Gast-Rechte, Geschäfte, Kategorien, Produkte, Papierkorb, Audit-Log, Systemstatus

## 1.0.1 – Dark-Theme (2026-11-13)

### Geändert
- Dark Mode: dunkler Grauhintergrund, ruhiges Blau für Text (bessere Lesbarkeit)
- Karten, Buttons, Badges und Eingabefelder im Dark Mode angepasst

## 1.0.0 – Phase 1 (2026-11-13)

### Neu

- Docker-Compose-Stack: `einkauf-web` (Port 4000), `einkauf-api`, `einkauf-db`
- Sichere Ersteinrichtung (Admin-Name + PIN)
- Profile, PIN-Auth (Argon2), Gast, Session, Lockout
- Seed-Geschäfte: Aldi Süd, Edeka, Rossmann, dm, Toom, Apotheke, Getränkemarkt, Penny, Bäcker
- Artikel manuell anlegen (Name, Menge, Einheit Pflicht; Dringlichkeit mit Text + Icon)
- Startseite: Dringend, Demnächst, Geschäfte mit Zählern, Online-Status, Sync-Hinweis
- Listen je Geschäft, Abhaken mit Anforderer/Käufer, Archiv
- Sync-Metadaten im Datenmodell (UUID, Version, Tombstones)
- PWA-Fundament (Manifest, Service Worker, Dexie-Grundlage)
- Tests (Backend API/Auth/Items, Frontend ItemCard)
- Dokumentation: README, INSTALLATION, SECURITY, ADR-001
