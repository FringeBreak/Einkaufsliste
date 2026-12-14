# ADR-001: Architekturentscheidungen Einkaufsliste

**Status:** Angenommen  
**Datum:** 2026-11-13  
**Kontext:** Familien-Einkaufslisten-PWA, lokal per Docker Compose, Standard-Port **4000**

## Entscheidungen

### Frontend
**React + TypeScript + Vite**, Mobile-First, Designsystem ohne schwere Enterprise-UI.

- TanStack Query für Serverzustand
- React Hook Form + Zod für Formulare
- i18n von Anfang an (V1 nur Deutsch)
- PWA/Service Worker/Dexie: Fundament in Phase 1, volle Offline-Sync in Phase 3

**Begründung:** Entspricht dem Auftrag, gut wartbar, klare Trennung von UI und API.

### Backend
**FastAPI + Python + Pydantic + SQLAlchemy + Alembic** als modularer Monolith.

**Begründung:** Vom Auftrag bevorzugt; starke Validierung; Migrationen; kein Stackwechsel ohne zwingenden Grund.

### Datenbank
**PostgreSQL** in Docker, persistentes Volume, nur interne Netzwerkfreigabe, Schema nur über Alembic.

### Offline-Strategie
**Offline-First-Zielbild:** IndexedDB (Dexie) + Service Worker + Sync-Queue.

- Phase 1: Online-Kern mit Sync-Metadaten (UUID, Version, Tombstones) im Modell
- Phase 3: volle bidirektionale Sync und Konflikte (LWW nach `updated_at`) — siehe `adr-001-phase3-sync.md`

### Authentisierung
Lokale **Profile + PIN** (Argon2id-Hash), Rollen Benutzer / Administrator / Gast.

- Profilwahl → PIN (Gast ohne PIN)
- Session-Token (HttpOnly-Cookie oder Bearer), konfigurierbare Dauer
- Rate-Limit und Sperre nach Fehlversuchen
- Sichere Ersteinrichtung ohne festes Dauer-Admin-Passwort
- Admin-Bereich zusätzlich Admin-PIN (Phase 2 UI; Modell/Seed in Phase 1 vorbereiten)

### Containerstruktur
Drei Dienste, kein Microservice-Split:

| Container | Rolle |
|-----------|--------|
| `einkauf-web` | Nginx: Frontend + Reverse-Proxy `/api` → Backend, Host-Port **4000** |
| `einkauf-api` | FastAPI (intern) |
| `einkauf-db` | PostgreSQL (nicht nach außen) |

**Netzwerk:** Standard ist Docker-**Bridge** (`docker-compose.yml`). Optional `docker-compose.host.yml` als Fallback, wenn Bridge-Containerkommunikation fehlschlägt.

Volumes: DB, Medien/Fotos, Backups. Secrets: Heimnetz-Defaults in Compose; optional `.env` (Vorlage `.env.example`).

## Phasen (Kurz)
- Phase 1: Online-Kern, Auth, Sync-Metadaten, PWA-Fundament
- Phase 2: Einkaufsmodus + Admin
- Phase 3: Bidirektionale Offline-Sync (LWW)
- Phase 4: Smart Capture (Barcode + Sprache, Web APIs im Browser)
- Phase 5: Web Push (VAPID) + automatische PostgreSQL-Backups
- Später: Theme-Pep, optional Caddy/HTTPS für zuverlässiges Push im LAN

## Nicht in Phase 1
Vollständiger Einkaufsmodus/Admin-UI, Offline-Sync, Barcode/Sprache, Push, automatische Backups (Phasen 2–5).
