import pytest

from app.discovery.masking import mask_value, pii_kind
from app.tools.spec import ToolSpec
from app.tools.validator import validate

DISCOVERY = {
    "objects": [
        {"name": "orders", "fields": [
            {"name": "order_id"}, {"name": "status"}, {"name": "cust_ref"}, {"name": "total"},
        ]},
        {"name": "customers", "fields": [
            {"name": "id"}, {"name": "name", "pii": "name"}, {"name": "phone", "pii": "phone"},
        ]},
    ]
}


def spec(sql: str, **kw) -> ToolSpec:
    base = dict(
        name="get_order", description="Look up an order for the caller.", db_type="postgres",
        params=[{"name": "order_id", "type": "string", "pattern": r"^ORD\d+$"}],
        sql=sql, returns=["order_id", "status"], max_rows=1, requires_verification=True,
    )
    base.update(kw)
    return ToolSpec.model_validate(base)


GOOD = "SELECT order_id, status FROM orders WHERE order_id = :order_id AND cust_ref = :verified_identity LIMIT 1"


def test_valid_spec_passes():
    assert validate(spec(GOOD), DISCOVERY) == []


@pytest.mark.parametrize("sql,expected", [
    ("DELETE FROM orders WHERE order_id = :order_id", "Only SELECT"),
    ("SELECT order_id, status FROM orders WHERE order_id = :order_id AND cust_ref = :verified_identity", "LIMIT"),
    ("SELECT * FROM orders WHERE order_id = :order_id AND cust_ref = :verified_identity LIMIT 1", "SELECT *"),
    ("SELECT order_id, status FROM orders WHERE order_id = :order_id AND cust_ref = :verified_identity LIMIT 50", "exceeds"),
    ("SELECT order_id, pg_sleep(5) AS status FROM orders WHERE order_id = :order_id AND cust_ref = :verified_identity LIMIT 1", "pg_sleep"),
    ("SELECT order_id, status FROM secrets WHERE order_id = :order_id AND cust_ref = :verified_identity LIMIT 1", "Unknown table"),
    ("SELECT order_id, status FROM orders WHERE order_id = :order_id LIMIT 1", "verified identity"),
    ("WITH x AS (DELETE FROM orders RETURNING order_id) SELECT order_id, status FROM orders WHERE order_id = :order_id AND cust_ref = :verified_identity LIMIT 1", "Delete"),
    ("SELECT order_id, status FROM orders WHERE order_id = :order_id AND cust_ref = :verified_identity LIMIT 1; DROP TABLE orders", "one SQL statement"),
])
def test_dangerous_sql_rejected(sql, expected):
    errors = validate(spec(sql), DISCOVERY)
    assert any(expected in e for e in errors), errors


def test_pii_cannot_be_returned_even_with_alias():
    s = spec(
        "SELECT o.order_id, c.phone AS status FROM orders o JOIN customers c ON c.id = o.cust_ref "
        "WHERE o.order_id = :order_id AND o.cust_ref = :verified_identity LIMIT 1"
    )
    assert any("personal data" in e for e in validate(s, DISCOVERY))


def test_identity_cannot_be_a_caller_param():
    s = spec(GOOD.replace(":order_id", ":verified_identity"), params=[{"name": "verified_identity"}])
    assert any("reserved" in e for e in validate(s, DISCOVERY))


def test_mongo_forbidden_operators():
    s = ToolSpec.model_validate(dict(
        name="get_order", description="Look up an order for the caller.", db_type="mongo",
        params=[{"name": "order_id"}], returns=["order_id"], max_rows=1, requires_verification=True,
        mongo={"collection": "orders", "pipeline": [
            {"$match": {"order_id": {"$param": "order_id"}, "cust_ref": {"$param": "verified_identity"}, "$where": "1"}},
            {"$project": {"order_id": 1}},
            {"$out": "stolen"},
        ]},
    ))
    errors = validate(s, DISCOVERY)
    assert any("$where" in e for e in errors) and any("$out" in e for e in errors)


def test_masking():
    assert pii_kind("phone", ["+919876500001"]) == "phone"
    assert pii_kind("contact_email", []) == "email"
    assert pii_kind("status", [1, 2]) is None
    assert mask_value("phone", "+919876543210") == "+91 98XXXXXX10"
    assert mask_value("email", "asha@example.com") == "a***@example.com"


def test_ids_and_unique_names_are_not_status_codes():
    """A 10-row products table: _id and title have 10 unique values; status repeats and is a real code."""
    from app.discovery.profile import profile_field

    ids = [f"6b1d928ce1eebd33af18c2{i:02x}" for i in range(10)]
    titles = [f"Product {i}" for i in range(10)]
    statuses = ["active", "active", "draft", "active", "retired", "draft", "active", "active", "draft", "active"]
    assert not profile_field("_id", "string", ids, "products")["enum"]
    assert not profile_field("title", "string", titles, "products")["enum"]
    assert not profile_field("category_id", "string", ["c1", "c2"] * 5, "products")["enum"]
    assert profile_field("status", "string", statuses, "products")["enum"]
