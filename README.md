# ECE Campus ERP

This branch contains the self-contained Vercel release for Supabase Postgres. Legacy Firebase clients, account rosters, database dumps and operator credentials are excluded from this branch snapshot.

## Runtime

Use the existing private ERP schema. Configure ERP_DATABASE_URL with a server-only connection to the Supabase transaction pooler and SESSION_SECRET with a random secret of at least 32 bytes. Never expose either variable in client code. The public Supabase CA in api/supabase.crt supports verified TLS. The API uses the private erp_app role, connection pooling and eight-hour signed JWTs with live account checks. Active browser tabs revalidate data every 2.5 seconds using ETags.

## Verification

Install requirements.txt in an isolated Python environment. Run python -m unittest discover and node test_client.cjs . from the project root. Check /api/ready for database availability and /api/auth/me for a 401 when signed out. Check role-specific workflows in a protected environment before future promotions. The one-time upgrade.py targets the original import only and must never run during server startup.
