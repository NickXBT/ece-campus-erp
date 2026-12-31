# ECE Campus ERP

[Open the live portal](https://ece-campus-erp-8qn9.vercel.app/) · [Check database readiness](https://ece-campus-erp-8qn9.vercel.app/api/ready)

ECE Campus ERP helps students and faculty at NMIET manage attendance credits, certificate reviews and class timetables across Divisions A and B.

## Portal screenshots

![Desktop sign-in with the HOD and faculty portal selected and the password hint masked](docs/screenshots/sign-in.png)

| Student registration on mobile | Password change on mobile |
| :---: | :---: |
| <img src="docs/screenshots/register.png" width="280" alt="Student registration with division and lab batch selection"> | <img src="docs/screenshots/forgot.png" width="280" alt="Password change request for HOD approval"> |

## Project layout

| Directory | Purpose |
| --- | --- |
| [static](static/) | Browser views, styles and API client |
| [api](api/) | Python handlers for authentication, role checks and Supabase Postgres queries |

This branch contains the Vercel release. Legacy Firebase clients, account rosters, database dumps and operator credentials are excluded from this branch snapshot.

## Runtime

Use the existing private ERP schema. Configure ERP_DATABASE_URL with a server-only connection to the Supabase transaction pooler and SESSION_SECRET with a random secret of at least 32 bytes. Never expose either variable in client code. The public Supabase CA in api/supabase.crt supports verified TLS. The API uses the private erp_app role, connection pooling and eight-hour signed JWTs with live account checks. Active browser tabs revalidate data every 2.5 seconds using ETags.

## Verification

Install requirements.txt in an isolated Python environment. Run python -m unittest discover and node test_client.cjs . from the project root. Check /api/ready for database availability and /api/auth/me for a 401 when signed out. Check role-specific workflows in a protected environment before future promotions. The one-time upgrade.py targets the original import only and must never run during server startup.
