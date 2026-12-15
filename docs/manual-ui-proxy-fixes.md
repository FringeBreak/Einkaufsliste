# Manuell prüfen: UI-Überlagerung + Proxy

1. **Markt-Seite** (z. B. Aldi Süd): Zurück-Pfeil und Marktname in **einer** Zeile; ⋯-Menü öffnen — Einträge liegen über der Liste, Layout bleibt sauber.
2. **Katalog:** Zeile mit Metadaten (z. B. Sonstiges · Aldi) — Buttons „Bearbeiten“ und „+ Hinzufügen“ stehen daneben/darunter, **ohne** Text zu überdecken.
3. **Proxy:** App unter eigenem Host (z. B. `http://localhost:4000` oder Proxy-Hostname) laden; Login und Listen laden (relative `/api`). Optional `ALLOWED_ORIGINS` / `COOKIE_SECURE` laut `docs/reverse-proxy.md`.
