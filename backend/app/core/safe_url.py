"""Guards against SSRF when fetching remote URLs (product images, etc.)."""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse


def is_safe_public_http_url(url: str, *, allow_http: bool = True) -> bool:
    """Return True only for http(s) URLs that resolve to public addresses.

    Blocks file://, localhost, link-local, private, and malformed URLs.
    """
    if not url or not isinstance(url, str):
        return False
    raw = url.strip()
    if len(raw) > 2000:
        return False
    try:
        parsed = urlparse(raw)
    except Exception:
        return False
    scheme = (parsed.scheme or "").lower()
    if scheme == "https":
        pass
    elif scheme == "http" and allow_http:
        pass
    else:
        return False
    host = (parsed.hostname or "").strip().lower()
    if not host or host in {"localhost", "metadata.google.internal"}:
        return False
    if host.endswith(".local") or host.endswith(".internal"):
        return False
    # Literal IPs
    try:
        ip = ipaddress.ip_address(host)
        return _ip_is_public(ip)
    except ValueError:
        pass
    # Resolve DNS — reject if any answer is non-public
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return False
    if not infos:
        return False
    for info in infos:
        sockaddr = info[4]
        try:
            ip = ipaddress.ip_address(sockaddr[0])
        except ValueError:
            return False
        if not _ip_is_public(ip):
            return False
    return True


def _ip_is_public(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )
