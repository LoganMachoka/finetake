#!/usr/bin/env bash
# One-time: generate the initial migration, append the "exactly one SUPER_ADMIN" DB constraint, apply it.
set -euo pipefail
if ls prisma/migrations/*_init >/dev/null 2>&1; then echo "Initial migration already exists."; exit 0; fi
npx prisma migrate dev --name init --create-only
f=$(ls -d prisma/migrations/*_init)/migration.sql
cat >> "$f" <<'SQL'

-- Exactly one SUPER_ADMIN may ever exist (enforced by the database, not just app code).
CREATE UNIQUE INDEX "one_super_admin" ON "User" ((1)) WHERE "role" = 'SUPER_ADMIN';

-- Defence in depth: the financial ledger is append-only.
CREATE OR REPLACE FUNCTION ledger_immutable() RETURNS trigger AS $$
BEGIN RAISE EXCEPTION 'LedgerEntry is append-only'; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER ledger_no_update BEFORE UPDATE OR DELETE ON "LedgerEntry" FOR EACH ROW EXECUTE FUNCTION ledger_immutable();
SQL
npx prisma migrate deploy
