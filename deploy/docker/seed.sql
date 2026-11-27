-- Sample data for trying the db_* tools.
-- Also creates a SELECT-only role, which is what you should connect the MCP server with in production.

CREATE TABLE customers (
  id          serial PRIMARY KEY,
  name        text        NOT NULL,
  email       text        NOT NULL UNIQUE,
  region      text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  id           serial PRIMARY KEY,
  customer_id  int            NOT NULL REFERENCES customers(id),
  status       text           NOT NULL CHECK (status IN ('pending', 'paid', 'shipped', 'cancelled')),
  total        numeric(12, 2) NOT NULL,
  ordered_at   timestamptz    NOT NULL DEFAULT now()
);

INSERT INTO customers (name, email, region) VALUES
  ('Kim Minji',   'minji@example.com',  'Seoul'),
  ('Lee Junho',   'junho@example.com',  'Busan'),
  ('Park Seoyeon','seoyeon@example.com','Seoul'),
  ('Choi Dohyun', 'dohyun@example.com', 'Incheon');

INSERT INTO orders (customer_id, status, total, ordered_at) VALUES
  (1, 'paid',      125000, now() - interval '10 days'),
  (1, 'shipped',    48000, now() - interval '3 days'),
  (2, 'pending',    99000, now() - interval '1 day'),
  (3, 'paid',      310000, now() - interval '7 days'),
  (3, 'cancelled',  15000, now() - interval '20 days'),
  (4, 'shipped',    72000, now() - interval '2 days');

-- Read-only role for the MCP server
CREATE ROLE mcp_reader LOGIN PASSWORD 'mcp_reader';
GRANT CONNECT ON DATABASE launchpad TO mcp_reader;
GRANT USAGE ON SCHEMA public TO mcp_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO mcp_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO mcp_reader;
