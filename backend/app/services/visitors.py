"""Anonymous visitor identities: a salted hash of the IP address, never the address itself."""

import hashlib
import ipaddress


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
