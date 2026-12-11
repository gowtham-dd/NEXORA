-- Read-only user for the hotel demo database. Runs once when the container is first created.
-- Tables are created later by seed_hotel.py, so default privileges cover them.
CREATE ROLE nexora_reader LOGIN PASSWORD 'reader-pass';
GRANT CONNECT ON DATABASE hotel TO nexora_reader;
GRANT USAGE ON SCHEMA public TO nexora_reader;
ALTER DEFAULT PRIVILEGES FOR ROLE admin IN SCHEMA public GRANT SELECT ON TABLES TO nexora_reader;
ALTER ROLE nexora_reader SET default_transaction_read_only = on;
ALTER ROLE nexora_reader SET statement_timeout = '3s';
ALTER ROLE nexora_reader CONNECTION LIMIT 5;
