# ADR-001 Addendum: Offline-Sync (Phase 3)

**Status:** Angenommen  
**Datum:** 2026-11-15  
**Bezieht sich auf:** ADR-001 Offline-Strategie

## Entscheidung

Bidirektionale Sync mit **Last-Write-Wins (LWW)** anhand von `client_updated_at` vs. Server-`updated_at`.

- Client: IndexedDB (Dexie) ist offline Source of Truth; Sync-Queue puffert Mutationen.
- Server: `GET /api/sync/pull`, `POST /api/sync/push`; Idempotenz über `client_mutation_id` (`sync_mutation_logs`).
- Konflikte: neuere `updated_at` gewinnt; Verlierer-Mutation wird verworfen, Client übernimmt Server-Entity.
- Profile (PIN/Rolle): nur Pull; Push auf Profile wird abgelehnt.
- Auth unverändert: Session-Cookie / Bearer; Sync-Endpunkte erfordern Login.

## Begründung

Einfache, nachvollziehbare Konflikte für Familien-Einkaufslisten; passt zu vorhandenen UUID/Version/Tombstone-Feldern ohne Feld-Merge-Komplexität.
