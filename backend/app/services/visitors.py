"""Anonymous visitor identities: a salted hash of the IP address, never the address itself."""

import hashlib
import hmac
import ipaddress
import secrets

_VID_HEX_LEN = 24
_SIG_HEX_LEN = 16


def _sign_vid(vid: str, secret: str) -> str:
    return hmac.new(secret.encode(), f"vid:{vid}".encode(), hashlib.sha256).hexdigest()[
        :_SIG_HEX_LEN
    ]


def issue_visitor_cookie(secret: str) -> tuple[str, str]:
    """Generate a random visitor ID and its HMAC-signed cookie token."""
    vid = secrets.token_hex(_VID_HEX_LEN // 2)
    return vid, f"{vid}.{_sign_vid(vid, secret)}"


def parse_visitor_cookie(raw: str | None, secret: str) -> str | None:
    """Validate a signed visitor cookie token and return the visitor ID, or None."""
    if not raw or "." not in raw:
        return None
    vid, sig = raw.split(".", 1)
    if len(vid) != _VID_HEX_LEN or not all(c in "0123456789abcdef" for c in vid):
        return None
    if not hmac.compare_digest(sig, _sign_vid(vid, secret)):
        return None
    return vid


def network(ip: str) -> str:
    """The address, or its /64 network for IPv6: one home usually holds a whole /64."""
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return ip
    if isinstance(address, ipaddress.IPv6Address):
        if address.ipv4_mapped:
            return str(address.ipv4_mapped)
        return str(ipaddress.IPv6Network(f"{address}/64", strict=False))
    return str(address)


def visitor(ip: str, secret: str, period: str) -> str:
    """Stable within `period` (a day or a week), unlinkable across periods."""
    return hashlib.sha256(f"{secret}:{period}:{network(ip)}".encode()).hexdigest()[:16]
