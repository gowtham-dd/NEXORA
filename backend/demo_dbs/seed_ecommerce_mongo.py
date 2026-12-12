"""Seed the demo e-commerce MongoDB. No foreign keys, cust_ref naming, nested shipment data, integer status codes.

    python demo_dbs/seed_ecommerce_mongo.py mongodb://admin:admin@localhost:27017/shop?authSource=admin

It also creates the read-only user NEXORA should connect with:
    mongodb://nexora_reader:reader-pass@localhost:27017/shop?authSource=shop

Demo caller: customer CUST1001 has phone +919876500001.
"""

import random
import sys
from datetime import datetime, timedelta

from faker import Faker
from pymongo import MongoClient


def seed(url: str, customers: int = 300) -> None:
    fake = Faker("en_IN")
    Faker.seed(11)
    random.seed(11)
    client = MongoClient(url)
    db = client.get_default_database()
    for name in ("customers", "orders", "products", "payments", "shipments"):
        db.drop_collection(name)

    db.customers.insert_many([
        {"_id": f"CUST{1000 + i}", "name": fake.name(),
         "phone": "+919876500001" if i == 1 else f"+91{random.randint(7000000000, 9999999999)}",
         "email": fake.email(), "city": fake.city(), "joined": datetime(2025, 1, 1) + timedelta(days=random.randint(0, 600))}
        for i in range(1, customers + 1)
    ])
    catalogue = ["boAt Airdopes 141", "Noise ColorFit Pro", "Mi Power Bank 20000", "JBL Go 3", "Realme Buds Air",
                 "Fire-Boltt Ninja", "Portronics Toad 23", "Ambrane Charger 20W", "Zebronics Keyboard", "Logitech M235"]
    db.products.insert_many([
        {"sku": f"SKU{2000 + i}", "title": t, "price": random.randint(5, 60) * 100, "in_stock": random.random() > 0.2}
        for i, t in enumerate(catalogue, start=1)
    ])
    orders, payments, shipments = [], [], []
    now = datetime(2026, 12, 11)
    for k in range(1, customers * 4 + 1):
        oid = f"ORD{1000 + k}"
        cust = "CUST1001" if k <= 3 else f"CUST{1000 + random.randint(1, customers)}"
        status = random.choices([1, 2, 3, 4, 9], weights=[10, 15, 30, 40, 5])[0]
        placed = now - timedelta(days=random.randint(0, 90), hours=random.randint(0, 23))
        items = [{"sku": f"SKU{2000 + random.randint(1, 10)}", "qty": random.randint(1, 2)} for _ in range(random.randint(1, 3))]
        orders.append({"order_id": oid, "cust_ref": cust, "items": items, "status": status,
                       "total": random.randint(5, 80) * 100, "placed_at": placed})
        payments.append({"order": oid, "amount": orders[-1]["total"], "method": random.choice(["UPI", "Card", "COD"]),
                         "state": "refunded" if status == 9 else random.choice(["captured", "captured", "pending"])})
        if status in (3, 4):
            shipments.append({"order_ref": oid, "carrier": random.choice(["BlueDart", "Delhivery", "Ekart"]),
                              "awb_no": f"AWB{random.randint(10**9, 10**10 - 1)}",
                              "eta": placed + timedelta(days=random.randint(2, 6)), "last_scan": fake.city()})
    db.orders.insert_many(orders)
    db.payments.insert_many(payments)
    db.shipments.insert_many(shipments)

    try:
        if "nexora_reader" not in [u["user"] for u in db.command("usersInfo")["users"]]:
            db.command("createRole", "nexoraRead", roles=[], privileges=[
                {"resource": {"db": db.name, "collection": ""}, "actions": ["listCollections", "listIndexes"]},
                *[{"resource": {"db": db.name, "collection": c}, "actions": ["find"]}
                  for c in ("customers", "orders", "products", "payments", "shipments")],
            ])
            db.command("createUser", "nexora_reader", pwd="reader-pass", roles=["nexoraRead"])
    except Exception as e:  # noqa: BLE001  MongoDB Atlas only allows creating users in its web UI
        print(f"Could not create the read-only user from code ({type(e).__name__}). On MongoDB Atlas, add it in "
              f"Database Access: user 'nexora_reader', built-in role 'read' on database '{db.name}' only.")
    print(f"Seeded e-commerce database '{db.name}'")


if __name__ == "__main__":
    seed(sys.argv[1] if len(sys.argv) > 1 else "mongodb://admin:admin@localhost:27017/shop?authSource=admin")
