# Reverse Proxy (z. B. `einkauf.home`)

Die App braucht **keinen festen öffentlichen Host**. Port **4000** bleibt der interne/LAN-Port der Web-UI. Ein Reverse Proxy (Caddy, Traefik, Nginx Proxy Manager, …) kann einen eigenen Namen davor setzen.

## Warum das funktioniert

- Das Frontend ruft die API nur über **relative** Pfade auf (`/api/...`).
- Nginx in `einkauf-web` leitet `/api` intern weiter — kein eingebauter `http://IP:4000`-Zwang.
- Die Zima-Kachel kann weiter Port 4000 zeigen; im Browser darfst du trotzdem `https://einkauf.home` nutzen.

## Typischer Aufbau

```text
Browser → https://einkauf.home  →  Proxy  →  http://127.0.0.1:4000  (einkauf-web)
```

Beispiel **Caddy** (auf demselben Rechner wie Docker):

```caddyfile
einkauf.home {
  reverse_proxy 127.0.0.1:4000
}
```

## CORS / Cookies (nur wenn nötig)

Same-Origin über den Proxy (Browser spricht nur mit `einkauf.home`) → meist **kein** CORS-Eintrag nötig.

Falls du die API doch von einer anderen Origin aus ansprichst, in `.env` oder Compose-Umgebung:

```env
ALLOWED_ORIGINS=https://einkauf.home,http://localhost:4000
# oder dasselbe unter CORS_ORIGINS=
COOKIE_SECURE=true
```

`ALLOWED_ORIGINS` und `CORS_ORIGINS` sind austauschbar; wenn `ALLOWED_ORIGINS` gesetzt ist, gilt dieser Wert in der API.

## Was du nicht brauchst

- Keine feste Base-URL / Hostname-Pflichtfeld in der Compose
- Kein Umbau der App-URLs auf `http://192.168…:4000`
