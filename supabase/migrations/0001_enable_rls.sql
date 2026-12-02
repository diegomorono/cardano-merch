-- Pseudo-code Logical Map:
-- 1. Enable Row-Level Security (RLS) on the 'loyalty_escrow' table.
-- 2. This prevents anonymous/authenticated public access while allowing owner-level access via Drizzle backend.

ALTER TABLE "loyalty_escrow" ENABLE ROW LEVEL SECURITY;
