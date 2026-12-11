"""Seed the demo hotel database (PostgreSQL or SQLite). Deliberately messy: mixed naming, an
undeclared foreign key, integer status codes, a tbl_ prefix.

    python demo_dbs/seed_hotel.py                       # SQLite file demo_dbs/hotel.db
    python demo_dbs/seed_hotel.py postgresql+psycopg://admin:admin@localhost:5433/hotel

Demo caller: guest 1 has phone +919876500001 (use it as caller_number in /chat).
"""

import random
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

from faker import Faker
from sqlalchemy import create_engine, text

DDL = [
    "DROP TABLE IF EXISTS invoices",
    "DROP TABLE IF EXISTS reservations",
    "DROP TABLE IF EXISTS tbl_svc",
    "DROP TABLE IF EXISTS room_inventory",
    "DROP TABLE IF EXISTS guest_profiles",
    """CREATE TABLE guest_profiles (
        id INTEGER PRIMARY KEY, full_name VARCHAR(120), phone VARCHAR(20), email VARCHAR(120),
        city VARCHAR(60), created_at TIMESTAMP)""",
    """CREATE TABLE room_inventory (
        id INTEGER PRIMARY KEY, room_no INTEGER, room_type VARCHAR(30), nightly_rate NUMERIC(10,2),
        status INTEGER, floor INTEGER)""",
    """CREATE TABLE reservations (
        id INTEGER PRIMARY KEY, reservation_code VARCHAR(20), guest_id INTEGER REFERENCES guest_profiles(id),
        room_id INTEGER, check_in DATE, check_out DATE, status INTEGER, adults INTEGER, created_at TIMESTAMP)""",
    """CREATE TABLE invoices (
        id INTEGER PRIMARY KEY, invoice_no VARCHAR(20), reservation_ref INTEGER, amount NUMERIC(10,2),
        paid_status VARCHAR(20), issued_on DATE)""",
    """CREATE TABLE tbl_svc (
        id INTEGER PRIMARY KEY, name VARCHAR(80), category VARCHAR(30), price NUMERIC(10,2))""",
]


def seed(url: str, guests: int = 300) -> None:
    fake = Faker("en_IN")
    Faker.seed(7)
    random.seed(7)
    engine = create_engine(url)
    with engine.begin() as c:
        for stmt in DDL:
            c.execute(text(stmt))
        for i in range(1, guests + 1):
            phone = "+919876500001" if i == 1 else f"+91{random.randint(7000000000, 9999999999)}"
            c.execute(text("INSERT INTO guest_profiles VALUES (:i,:n,:p,:e,:c,:t)"), {
                "i": i, "n": fake.name(), "p": phone, "e": fake.email(), "c": fake.city(),
                "t": datetime(2025, 1, 1) + timedelta(days=random.randint(0, 600)),
            })
        types = [("Standard", 3200), ("Deluxe", 4800), ("Sea View", 6900), ("Suite", 11500)]
        for r in range(1, 61):
            rt, rate = random.choice(types)
            c.execute(text("INSERT INTO room_inventory VALUES (:i,:no,:t,:r,:s,:f)"), {
                "i": r, "no": 100 * (1 + (r - 1) // 15) + (r - 1) % 15 + 1, "t": rt, "r": rate,
                "s": random.choices([1, 2, 3], weights=[45, 45, 10])[0], "f": 1 + (r - 1) // 15,
            })
        today = date(2026, 12, 11)
        for k in range(1, guests * 2 + 1):
            ci = today + timedelta(days=random.randint(-120, 60))
            c.execute(text("INSERT INTO reservations VALUES (:i,:code,:g,:room,:ci,:co,:s,:a,:t)"), {
                "i": k, "code": f"RSV-{3000 + k}", "g": 1 if k <= 3 else random.randint(1, guests),
                "room": random.randint(1, 60), "ci": ci, "co": ci + timedelta(days=random.randint(1, 5)),
                "s": 1 if ci > today else random.choice([2, 3, 3, 3, 4]), "a": random.randint(1, 3),
                "t": datetime.combine(ci - timedelta(days=random.randint(3, 40)), datetime.min.time()),
            })
            if random.random() < 0.85:
                c.execute(text("INSERT INTO invoices VALUES (:i,:no,:r,:a,:p,:d)"), {
                    "i": k, "no": f"INV{70000 + k}", "r": k, "a": random.randint(3, 40) * 1000,
                    "p": random.choice(["paid", "paid", "pending", "refunded"]), "d": ci,
                })
        for j, (n, cat, p) in enumerate([
            ("Airport pickup", "transport", 1500), ("Airport drop", "transport", 1500), ("Couple spa", "spa", 4500),
            ("Ayurvedic massage", "spa", 3000), ("Breakfast buffet", "dining", 650), ("Candle-light dinner", "dining", 5200),
            ("City tour", "transport", 2500), ("Late checkout", "stay", 1200),
        ], start=1):
            c.execute(text("INSERT INTO tbl_svc VALUES (:i,:n,:c,:p)"), {"i": j, "n": n, "c": cat, "p": p})
    print(f"Seeded hotel database at {url}")


if __name__ == "__main__":
    default = "sqlite:///" + str(Path(__file__).with_name("hotel.db")).replace("\\", "/")
    seed(sys.argv[1] if len(sys.argv) > 1 else default)
