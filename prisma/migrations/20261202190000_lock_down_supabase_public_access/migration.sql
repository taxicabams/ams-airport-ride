-- Security audit 2026-12-02: Supabase exposes every table in the "public"
-- schema through its auto-generated REST API, reachable by the "anon" and
-- "authenticated" roles. "Booking" (customer names, phones, emails,
-- addresses) had Row Level Security OFF and full grants for both roles,
-- so anyone holding the project's anon key could read, change or delete
-- every booking. This app never uses that API — it connects through
-- Prisma as the "postgres" owner role, which bypasses RLS — so locking
-- these roles out entirely changes nothing for the website itself.

ALTER TABLE "Booking" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Review" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "Booking", "Review", "_prisma_migrations" FROM anon, authenticated;
