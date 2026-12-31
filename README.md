# ECE Campus ERP

**Department of Electronics & Computer Engineering**<br>
Nutan Maharashtra Institute of Engineering & Technology (NMIET)

[Open the portal](https://ece-campus-erp-8qn9.vercel.app/) · [Mobile screens](#mobile-access) · [Developer guide](#developer-guide)

Students in Divisions A and B can submit activity certificates and track attendance credit. Faculty can review each submission against the class timetable and select the lectures it covers.

![Desktop sign-in with the HOD and faculty portal selected and the password hint masked](docs/screenshots/sign-in.png)

## Choose your sign-in section

| Who you are | Where to start | What you can do |
| --- | --- | --- |
| Student | Select **Division A** or **Division B** to match your registration. | View your timetable, upload certificates and check approval status. |
| Faculty member | Select **HOD & Faculty Portal**. | Review certificates, select eligible lectures and check attendance reports. |
| Head of Department | Select **HOD & Faculty Portal** with your HOD account. | Manage student and faculty records, review reports and handle password requests. |

## Mobile access

New students can register with their PRN, roll number, division and lab batch. If you forget your password, choose **Forgot Password?** on the sign-in page. The portal sends your request to the HOD for review.

| Student registration | Password change request |
| :---: | :---: |
| <img src="docs/screenshots/register.png" width="280" alt="Student registration with division and lab batch selection"> | <img src="docs/screenshots/forgot.png" width="280" alt="Password change request for HOD approval"> |

## Developer guide

Vercel serves the HTML, CSS and JavaScript frontend and routes API requests to a Python backend. The backend connects to Supabase Postgres through a private database role. Active tabs check for updates every 2.5 seconds and use ETags to avoid downloading unchanged records.

| Component | Source |
| --- | --- |
| Pages and styling | [Role-specific views](static/js/views/) · [Stylesheets](static/css/) |
| Browser requests | [API client](static/js/api.js) |
| Python API | [Request handler](api/sync.py) · [Record permissions](api/records.py) |
| Authentication | [Password verification and eight-hour JWT sessions](api/auth_handler.py) |
| Database | [Connection pooling and queries](api/erp_store.py) |

### Configure the backend

Use an existing private `erp` schema. Set both variables in the server environment and keep their values out of browser code and Git.

| Variable | Required value |
| --- | --- |
| `ERP_DATABASE_URL` | Supabase transaction pooler connection string for the private `erp_app` role |
| `SESSION_SECRET` | A random signing secret of at least 32 bytes |

Keep [the Supabase CA certificate](api/supabase.crt) in the deployment for TLS verification. The API checks the current account when validating a session.

### Verify a release

From the repository root, activate a Python virtual environment and run the following commands with Python and Node.js installed.

```sh
python -m pip install -r requirements.txt
python -m unittest discover
node test_client.cjs .
```

Before deployment, test each role in a protected environment. After deployment, check that [database readiness](https://ece-campus-erp-8qn9.vercel.app/api/ready) returns `{"ready": true}` and that a signed-out request to `/api/auth/me` returns HTTP `401`.

> **Migration note**<br>
> The original import used `upgrade.py` once. Never run it during application startup or routine deployments.
