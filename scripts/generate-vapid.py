#!/usr/bin/env python3
"""Generate VAPID keys (works without openssl; uses cryptography).

Usage:
  python3 scripts/generate-vapid.py

Prints values for .env: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY
"""

from __future__ import annotations

import base64
import sys


def main() -> int:
    try:
        from cryptography.hazmat.primitives.asymmetric import ec
        from cryptography.hazmat.primitives import serialization
    except ImportError:
        print("Bitte im API-Container oder mit: pip install cryptography", file=sys.stderr)
        return 1

    key = ec.generate_private_key(ec.SECP256R1())
    private_pem = key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode()

    public_numbers = key.public_key().public_numbers()
    x = public_numbers.x.to_bytes(32, "big")
    y = public_numbers.y.to_bytes(32, "big")
    uncompressed = b"\x04" + x + y
    public_b64 = base64.urlsafe_b64encode(uncompressed).decode().rstrip("=")

    print("# In .env eintragen (eine Zeile Private Key als PEM mit \\n oder Datei nutzen):")
    print(f"VAPID_PUBLIC_KEY={public_b64}")
    print("VAPID_PRIVATE_KEY=<<siehe PEM unten>>")
    print("VAPID_SUBJECT=mailto:admin@localhost")
    print()
    print(private_pem)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
