"""Generated read-only access scripts the tenant runs on their own database."""

import secrets


def access_script(db_type: str, database: str = "<db>", objects: list[str] | None = None) -> str:
    pwd = secrets.token_urlsafe(14)
    objs = objects or ["<table_1>", "<table_2>"]
    if db_type == "mongo":
        privs = ",\n".join(
            f'  {{ resource: {{ db: "{database}", collection: "{o}" }}, actions: ["find"] }}' for o in objs
        )
        return (
            f"// Run in mongosh as an admin. Review every line before running.\n"
            f"use {database}\n"
            f'db.createRole({{ role: "nexoraRead", roles: [], privileges: [\n'
            f'  {{ resource: {{ db: "{database}", collection: "" }}, actions: ["listCollections", "listIndexes"] }},\n'
            f"{privs}\n]}})\n"
            f'db.createUser({{ user: "nexora_reader", pwd: "{pwd}", roles: ["nexoraRead"] }})\n'
        )
    tables = ", ".join(objs)
    return (
        "-- Run as an admin on your database. Review every line before running.\n"
        f"CREATE ROLE nexora_reader LOGIN PASSWORD '{pwd}';\n"
        f"GRANT CONNECT ON DATABASE {database} TO nexora_reader;\n"
        "GRANT USAGE ON SCHEMA public TO nexora_reader;\n"
        f"GRANT SELECT ON {tables} TO nexora_reader;\n"
        "ALTER ROLE nexora_reader SET default_transaction_read_only = on;\n"
        "ALTER ROLE nexora_reader SET statement_timeout = '3s';\n"
        "ALTER ROLE nexora_reader CONNECTION LIMIT 5;\n"
    )
