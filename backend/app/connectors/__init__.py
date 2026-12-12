import ipaddress
import socket

from app.config import get_settings
from app.connectors.base import Connector, ConnectorError
from app.connectors.mongo import MongoConnector
from app.connectors.sql import SqlConnector


def _hosts(url: str) -> list[str]:
    netloc = url.split("://", 1)[1].split("/", 1)[0].split("?", 1)[0]
    netloc = netloc.rsplit("@", 1)[-1]  # drop credentials
    out = []
    for part in netloc.split(","):  # mongodb://h1:27017,h2:27017
        host = part.strip()
        if host.startswith("["):  # [ipv6]:port
            host = host[1:].split("]", 1)[0]
        else:
            host = host.rsplit(":", 1)[0] if host.count(":") == 1 else host
        if host:
            out.append(host.lower())
    return out


def assert_url_allowed(url: str) -> None:
    """Stop customers pointing NEXORA at the server itself (SSRF): no local files, no private/internal hosts.

    Enforced when APP_ENV=production. Local development keeps SQLite files and localhost databases.
    """
    s = get_settings()
    if not s.is_production:
        return
    if url.startswith("sqlite"):
        raise ConnectorError("SQLite files are not accepted on the hosted service. Use PostgreSQL or MongoDB.")
    if url.startswith("mongodb+srv://"):
        return  # SRV names resolve through DNS SRV records (Atlas); hosts are public by design
    hosts = _hosts(url)
    if not hosts:
        raise ConnectorError("The database URL has no host")
    for host in hosts:
        if host in ("localhost",) or host.endswith((".local", ".internal", ".localhost")):
            raise ConnectorError("Private or internal database hosts are not allowed")
        try:
            infos = socket.getaddrinfo(host, None)
        except socket.gaierror as e:
            raise ConnectorError(f"Could not resolve database host {host}") from e
        for info in infos:
            ip = ipaddress.ip_address(info[4][0].split("%", 1)[0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
                raise ConnectorError("Private or internal database hosts are not allowed")


def detect_db_type(url: str) -> str:
    if url.startswith("mongodb"):
        kind = "mongo"
    elif url.startswith("sqlite"):
        kind = "sqlite"
    elif url.startswith(("postgres://", "postgresql")):
        kind = "postgres"
    else:
        raise ConnectorError("Unsupported database URL. Use postgresql://, mongodb:// or mongodb+srv://")
    assert_url_allowed(url)
    return kind


def scrub(message: str, url: str) -> str:
    """Remove the URL and its password from error text before it reaches the browser or logs."""
    out = message.replace(url, "<database url>")
    if "://" in url and "@" in url:
        creds = url.split("://", 1)[1].rsplit("@", 1)[0]
        if ":" in creds:
            pw = creds.split(":", 1)[1]
            if pw:
                out = out.replace(pw, "••••••")
    return out


def make_connector(url: str) -> Connector:
    kind = detect_db_type(url)
    return MongoConnector(url) if kind == "mongo" else SqlConnector(url)


def connector_for_tenant(db, tenant_id: str) -> Connector:
    """Open the tenant's stored connection. The only place stored URLs are decrypted."""
    from app.core.crypto import decrypt
    from app.models import DbConnection

    conn = db.query(DbConnection).filter_by(tenant_id=tenant_id, status="active").first()
    if conn is None:
        raise ConnectorError("No database connected yet")
    c = make_connector(decrypt(conn.encrypted_url))
    c.restrict_to(conn.read_scope)
    return c


__all__ = ["Connector", "ConnectorError", "make_connector", "connector_for_tenant", "detect_db_type", "assert_url_allowed", "scrub"]
