"""A deliberately messy schema to measure relationship discovery: no foreign keys, odd names, decoys."""

import random
import sqlite3
from pathlib import Path

# (child_table, child_col, parent_table, parent_col, difficulty)
TRUE_LINKS = [
    ("orders", "customer_id", "customers", "id", "name"),
    ("orders", "cust_ref", "customers", "code", "abbreviated name + id format"),
    ("order_items", "order_no", "orders", "order_no", "name"),
    ("order_items", "prod", "products", "sku", "id format only"),
    ("payments", "invoiceNumber", "invoices", "invoice_number", "camelCase"),
    ("invoices", "order_no", "orders", "order_no", "name"),
    ("shipments", "trackingOrder", "orders", "order_no", "id format only"),
    ("reviews", "product_sku", "products", "sku", "name"),
    ("employees", "dept", "departments", "id", "abbreviation, plain numbers"),
    ("tickets", "assigned_to", "employees", "id", "no name hint, plain numbers"),
    ("employees", "manager_id", "employees", "id", "self reference"),
]


def build(path: Path) -> Path:
    random.seed(7)
    if path.exists():
        path.unlink()
    db = sqlite3.connect(path)
    c = db.cursor()
    c.executescript("""
    CREATE TABLE customers (id INTEGER PRIMARY KEY, code TEXT UNIQUE, full_name TEXT, phone TEXT, city TEXT);
    CREATE TABLE products (sku TEXT PRIMARY KEY, title TEXT, price REAL, stock INTEGER);
    CREATE TABLE orders (id INTEGER PRIMARY KEY, order_no TEXT UNIQUE, customer_id INTEGER, cust_ref TEXT,
                         status INTEGER, total REAL, qty INTEGER);
    CREATE TABLE order_items (id INTEGER PRIMARY KEY, order_no TEXT, prod TEXT, quantity INTEGER, line_price REAL);
    CREATE TABLE invoices (id INTEGER PRIMARY KEY, invoice_number TEXT UNIQUE, order_no TEXT, amount REAL);
    CREATE TABLE payments (id INTEGER PRIMARY KEY, invoiceNumber TEXT, method TEXT, paid REAL);
    CREATE TABLE shipments (id INTEGER PRIMARY KEY, trackingOrder TEXT, carrier TEXT, days INTEGER);
    CREATE TABLE reviews (id INTEGER PRIMARY KEY, product_sku TEXT, stars INTEGER, body TEXT);
    CREATE TABLE departments (id INTEGER PRIMARY KEY, title TEXT, floor INTEGER);
    CREATE TABLE employees (id INTEGER PRIMARY KEY, full_name TEXT, dept INTEGER, manager_id INTEGER, age INTEGER);
    CREATE TABLE tickets (id INTEGER PRIMARY KEY, subject TEXT, assigned_to INTEGER, priority INTEGER);
    """)
    n_cust, n_prod, n_ord = 400, 60, 1500
    c.executemany("INSERT INTO customers VALUES (?,?,?,?,?)",
                  [(i, f"CUST{i:05d}", f"Person {i}", f"+9198{random.randint(10**7, 10**8 - 1)}", random.choice(["Pune", "Goa", "Chennai"]))
                   for i in range(1, n_cust + 1)])
    c.executemany("INSERT INTO products VALUES (?,?,?,?)",
                  [(f"SKU{3000 + i}", f"Item {i}", random.randint(100, 5000) / 1, random.randint(0, 90)) for i in range(n_prod)])
    orders = []
    for i in range(1, n_ord + 1):
        cid = random.randint(1, n_cust)
        orders.append((i, f"ORD{10000 + i}", cid, f"CUST{cid:05d}", random.choice([1, 2, 3, 4]), random.randint(200, 9000), random.randint(1, 5)))
    c.executemany("INSERT INTO orders VALUES (?,?,?,?,?,?,?)", orders)
    c.executemany("INSERT INTO order_items (order_no, prod, quantity, line_price) VALUES (?,?,?,?)",
                  [(f"ORD{10000 + random.randint(1, n_ord)}", f"SKU{3000 + random.randint(0, n_prod - 1)}", random.randint(1, 4), random.randint(100, 3000))
                   for _ in range(3000)])
    c.executemany("INSERT INTO invoices (invoice_number, order_no, amount) VALUES (?,?,?)",
                  [(f"INV{50000 + i}", f"ORD{10000 + i}", random.randint(200, 9000)) for i in range(1, 1201)])
    c.executemany("INSERT INTO payments (invoiceNumber, method, paid) VALUES (?,?,?)",
                  [(f"INV{50000 + random.randint(1, 1200)}", random.choice(["UPI", "Card", "COD"]), random.randint(200, 9000)) for _ in range(1100)])
    c.executemany("INSERT INTO shipments (trackingOrder, carrier, days) VALUES (?,?,?)",
                  [(f"ORD{10000 + random.randint(1, n_ord)}", random.choice(["BlueDart", "Ekart"]), random.randint(1, 9)) for _ in range(900)])
    c.executemany("INSERT INTO reviews (product_sku, stars, body) VALUES (?,?,?)",
                  [(f"SKU{3000 + random.randint(0, n_prod - 1)}", random.randint(1, 5), "ok") for _ in range(500)])
    c.executemany("INSERT INTO departments VALUES (?,?,?)", [(i, f"Dept {i}", random.randint(1, 6)) for i in range(1, 13)])
    c.executemany("INSERT INTO employees VALUES (?,?,?,?,?)",
                  [(i, f"Emp {i}", random.randint(1, 12), (random.randint(1, 20) if i > 20 else None), random.randint(21, 60)) for i in range(1, 251)])
    c.executemany("INSERT INTO tickets (subject, assigned_to, priority) VALUES (?,?,?)",
                  [(f"Issue {i}", random.randint(1, 250), random.randint(1, 4)) for i in range(1, 801)])
    db.commit()
    db.close()
    return path


def score(found: list[dict]) -> dict:
    truth = {(a, b, c, d) for a, b, c, d, _ in TRUE_LINKS}
    got = {(r["from_object"], r["from_field"], r["to_object"], r["to_field"]): r for r in found if r["status"] != "rejected"}
    hits = truth & set(got)
    return {
        "found": len(hits), "total": len(truth),
        "accepted_correct": sum(1 for k in hits if got[k]["status"] == "accepted"),
        "wrong": sorted(k for k in got if k not in truth),
        "missed": sorted((k, diff) for (*k, diff) in [(a, b, c, d, e) for a, b, c, d, e in TRUE_LINKS] if tuple(k) not in got),
        "got": got,
    }
