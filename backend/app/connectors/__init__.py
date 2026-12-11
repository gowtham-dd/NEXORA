from app.connectors.base import Connector, ConnectorError
from app.connectors.mongo import MongoConnector
from app.connectors.sql import SqlConnector


def detect_db_type(url: str) -> str:
    if url.startswith("mongodb"):
        return "mongo"
    if url.startswith("sqlite"):
        return "sqlite"
    if url.startswith(("postgres://", "postgresql")):
        return "postgres"
    raise ConnectorError("Unsupported database URL. Use postgresql://, mongodb:// or mongodb+srv://")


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


__all__ = ["Connector", "ConnectorError", "make_connector", "connector_for_tenant", "detect_db_type"]
