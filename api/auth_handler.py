import json
import hmac
import hashlib
import secrets
import time
import jwt
import os

_ENV_SECRET = os.environ.get("SESSION_SECRET", "").strip()
# Ephemeral per-process fallback only for local non-Vercel dev; never a hardcoded static string.
_LOCAL_DEV_SECRET = secrets.token_hex(32) if os.environ.get("VERCEL") != "1" else ""
SECRET_KEY = _ENV_SECRET or _LOCAL_DEV_SECRET
# In-memory rate limiting: max 5 failed attempts in 5 minutes per identifier/IP
_FAILED_ATTEMPTS = {}

def validate_password_strength(password: str):
    """Enforce minimum password complexity (8+ chars, at least 1 letter and 1 digit)."""
    pw = (password or "").strip()
    if len(pw) < 8:
        return False, "Password must be at least 8 characters long."
    if not any(c.isalpha() for c in pw) or not any(c.isdigit() for c in pw):
        return False, "Password must contain at least one letter and one number."
    return True, ""

def hash_password(password: str) -> str:
    """Hash password using PBKDF2-HMAC-SHA256 with 260,000 iterations and 16-byte random salt."""
    salt = secrets.token_hex(16)
    iterations = 260000
    derived = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt.encode('utf-8'), iterations)
    return "pbkdf2_sha256$" + str(iterations) + "$" + salt + "$" + derived.hex()

def verify_password(password: str, stored_hash: str) -> bool:
    """Verify password strictly against PBKDF2-HMAC-SHA256 stored hashes (no plaintext fallback)."""
    if not stored_hash or not password:
        return False
    clean_stored = str(stored_hash).strip()
    clean_pass = str(password).strip()
    if not clean_stored.startswith("pbkdf2_sha256$"):
        return False
    parts = clean_stored.split("$")
    if len(parts) != 4:
        return False
    try:
        iterations = int(parts[1])
        salt = parts[2]
        expected_hex = parts[3]
        derived = hashlib.pbkdf2_hmac('sha256', clean_pass.encode('utf-8'), salt.encode('utf-8'), iterations)
        return hmac.compare_digest(derived.hex(), expected_hex)
    except Exception:
        return False

ISSUER = "ece-campus-erp"
AUDIENCE = "campus-erp-api"

def generate_session_token(user_id, role: str, prn_no="", division_name="", name="", roll_no=""):
    if len(SECRET_KEY.encode()) < 32:
        raise RuntimeError("A strong SESSION_SECRET is required.")
    now = int(time.time())
    return jwt.encode(dict(iss=ISSUER, aud=AUDIENCE, sub=str(user_id), uid=str(user_id),
                           role=role, prn_no=prn_no, division_name=division_name,
                           jti=secrets.token_hex(16), iat=now, nbf=now, exp=now+8*3600),
                      SECRET_KEY, algorithm="HS256")

def verify_session_token(token):
    if not token or len(token)>4096 or len(SECRET_KEY.encode())<32:
        return None
    try:
        claims=jwt.decode(token, SECRET_KEY, algorithms=["HS256"], issuer=ISSUER,
                          audience=AUDIENCE, options={"strict_aud":True,"require":[
                              "iss","aud","sub","uid","role","jti","iat","nbf","exp"]})
        if claims["sub"]!=claims["uid"] or claims["exp"]-claims["iat"]>8*3600:
            return None
        return claims if _session_current(claims) else None
    except Exception:
        return None

def check_rate_limit(key: str) -> bool:
    now = time.time()
    history = _FAILED_ATTEMPTS.get(key, [])
    history = [t for t in history if now - t < 300]
    _FAILED_ATTEMPTS[key] = history
    return len(history) < 5

def record_failed_attempt(key: str):
    now = time.time()
    if key not in _FAILED_ATTEMPTS:
        _FAILED_ATTEMPTS[key] = []
    _FAILED_ATTEMPTS[key].append(now)

def clear_failed_attempts(key: str):
    if key in _FAILED_ATTEMPTS:
        del _FAILED_ATTEMPTS[key]


def get_live_credentials():
    from erp_store import credentials
    try:
        hod, faculty, students = credentials()
        if all(isinstance(d, dict) and d for d in (hod, faculty, students)):
            return hod, faculty, students, True, ""
    except Exception:
        pass
    return None, None, None, False, "Authentication service unavailable."


def _active(row):
    return (isinstance(row, dict) and row.get("is_activated", True) is True
            and str(row.get("status", "ACTIVE")).upper() in ("APPROVED", "ACTIVE"))


def _faculty(row):
    # Retain pre-migration exclusions for disabled duplicate and misclassified accounts.
    return (_active(row) and row.get("role") == "TEACHER"
            and str(row.get("teacher_id_code", "")).upper() not in {"T555", "130"}
            and all(str(row.get(field)) not in {"3807", "130"} for field in ("id", "user_id")))


def _student(row):
    return (_active(row) and row.get("is_activated") is True
            and row.get("status") in ("APPROVED", "ACTIVE")
            and row.get("prn_no") and (row.get("user_id") or row.get("id")))


def _session_current(claims):
    from erp_store import transaction
    role, uid, issued = claims["role"], claims["uid"], claims["iat"]
    with transaction() as cur:
        if role == "HOD" and uid == "1001":
            cur.execute("SELECT jsonb_object_agg(source_key,payload) FROM erp.hod_credentials "
                        "WHERE source_key IN ('sessions_invalid_before','status','is_activated','email')")
            account = cur.fetchone()[0]
            if not _active(account) or not account.get("email"):
                return False
        elif role in ("TEACHER", "STUDENT"):
            table = "faculty_credentials" if role == "TEACHER" else "activated_students"
            cur.execute("SELECT payload - 'password_hash' - 'password' FROM erp." + table +
                        " WHERE coalesce(payload->>'user_id',payload->>'id')=%s LIMIT 2", (uid,))
            rows = cur.fetchall()
            if len(rows) != 1:
                return False
            account = rows[0][0]
            if role == "TEACHER":
                if not _faculty(account):
                    return False
            elif not (_student(account) and account["prn_no"] == claims["prn_no"]
                      and account.get("division_name") == claims["division_name"]):
                return False
        else:
            return False
    return issued >= int(account.get("sessions_invalid_before", 0))


def sanitize_user(user):
    return {k:v for k,v in user.items() if k not in ("password","password_hash","hod_pin","hod_pin_hash")}


def authenticate(email_or_id: str, password: str, portal: str, client_ip: str = "127.0.0.1") -> dict:
    email = (email_or_id or "").strip().lower()
    password = (password or "").strip()
    portal = (portal or "DIV_A").upper()

    rate_key = f"{client_ip}_{email}"
    if not check_rate_limit(rate_key):
        return {
            "success": False,
            "error": "RATE_LIMIT_EXCEEDED",
            "message": "Too many failed attempts. Please wait 5 minutes before trying again."
        }

    if not email or not password:
        return {
            "success": False,
            "error": "MISSING_FIELDS",
            "message": "Please enter both your identifier and password."
        }

    hod_creds, fac_creds, act_students, is_live, err_detail = get_live_credentials()
    if not is_live:
        record_failed_attempt(rate_key)
        return {
            "success": False,
            "error": "SERVICE_UNAVAILABLE",
            "message": f"Authentication service is temporarily unavailable: {err_detail}" if err_detail else "Authentication service is temporarily unavailable while database security credentials are being configured. Please check back shortly."
        }

    # 1. HOD Account Login
    is_hod_id = _active(hod_creds) and email in {
        "hod101", "hod", (hod_creds.get("email") or "").strip().lower()
    }
    if is_hod_id:
        if portal != "HOD":
            record_failed_attempt(rate_key)
            return {
                "success": False,
                "error": "PORTAL_RESTRICTION",
                "message": 'Access Denied: HOD and Faculty accounts can only log in through the "HOD & Faculty Portal" option.'
            }

        hod_pass = hod_creds.get("password_hash") if isinstance(hod_creds, dict) else None
        if not hod_pass or not verify_password(password, hod_pass):
            record_failed_attempt(rate_key)
            return {
                "success": False,
                "error": "INVALID_PASSWORD",
                "message": "Invalid credentials or legacy password reset required."
            }

        clear_failed_attempts(rate_key)
        user = {
            "id": 1001,
            "name": hod_creds.get("name") or "Head of Department",
            "email": hod_creds.get("email") or "",
            "role": "HOD",
            "status": "APPROVED",
            "is_activated": True
        }
        profile = {
            "id": 1001,
            "user_id": 1001,
            "name": user["name"],
            "email": user["email"],
            "designation": "Head of Department (ECE)",
            "department_id": 1,
            "role": "HOD"
        }
        token = generate_session_token(user["id"], user["role"])
        return {
            "success": True,
            "token": token,
            "user": sanitize_user(user),
            "profile": profile,
            "redirect": "#/hod/dashboard"
        }

    # 2. Faculty Account Login
    matches = [row for row in fac_creds.values()
               if _faculty(row) and (row.get("user_id") or row.get("id"))
               and email in {str(row.get(k) or "").strip().lower()
                             for k in ("email", "teacher_id_code")}]
    matched_teacher = matches[0] if len(matches) == 1 else None
    if matched_teacher:
        if portal != "HOD":
            record_failed_attempt(rate_key)
            return {
                "success": False,
                "error": "PORTAL_RESTRICTION",
                "message": 'Access Denied: HOD and Faculty accounts can only log in through the "HOD & Faculty Portal" option.'
            }

        teacher_pass = matched_teacher.get("password_hash")
        if not teacher_pass or not verify_password(password, teacher_pass):
            record_failed_attempt(rate_key)
            return {
                "success": False,
                "error": "INVALID_PASSWORD",
                "message": "Invalid credentials or legacy password reset required."
            }

        clear_failed_attempts(rate_key)
        user = {
            "id": matched_teacher.get("user_id") or matched_teacher.get("id", 1002),
            "name": matched_teacher.get("name", "Faculty Member"),
            "email": matched_teacher.get("email", ""),
            "role": "TEACHER",
            "status": "APPROVED",
            "is_activated": True
        }
        profile = {
            "id": matched_teacher.get("id") or user["id"],
            "user_id": user["id"],
            "name": user["name"],
            "email": user["email"],
            "designation": matched_teacher.get("designation", "Faculty Member"),
            "teacher_id_code": matched_teacher.get("teacher_id_code", ""),
            "role": user["role"]
        }
        token = generate_session_token(user["id"], user["role"])
        return {
            "success": True,
            "token": token,
            "user": sanitize_user(user),
            "profile": profile,
            "redirect": "#/hod/dashboard"
        }

    # 3. Student Account Login
    if portal == "HOD":
        record_failed_attempt(rate_key)
        return {
            "success": False,
            "error": "PORTAL_RESTRICTION",
            "message": "Access Denied: The HOD & Faculty section is strictly reserved for faculty and administration. Students must select Division A or Division B."
        }

    division = {"DIV_A":"SE(ECE)-A", "DIV_B":"SE(ECE)-B"}.get(portal)
    matches = [s for s in act_students.values()
               if division and _student(s) and s.get("division_name") == division
               and email in {str(s.get(k) or "").strip().lower() for k in ("prn_no","email")}]
    matched_student = matches[0] if len(matches) == 1 else None
    if not matched_student:
        record_failed_attempt(rate_key)
        return {
            "success": False,
            "error": "ACCOUNT_NOT_FOUND",
            "message": "Account not found. Please enter your PRN Number or registered Email."
        }

    st_pass = matched_student.get("password_hash")
    if not st_pass:
        record_failed_attempt(rate_key)
        return {
            "success": False,
            "error": "INVALID_PASSWORD",
            "message": "Invalid credentials or password reset required."
        }

    if not verify_password(password, st_pass):
        record_failed_attempt(rate_key)
        return {
            "success": False,
            "error": "INVALID_PASSWORD",
            "message": "Invalid credentials or legacy password reset required."
        }

    clear_failed_attempts(rate_key)
    user = {
        "id": matched_student.get("user_id") or matched_student.get("id"),
        "name": matched_student.get("name", "Student"),
        "email": matched_student.get("email", ""),
        "prn_no": matched_student.get("prn_no", ""),
        "roll_no": matched_student.get("roll_no", ""),
        "division_name": matched_student.get("division_name", "SE(ECE)-A"),
        "batch_name": matched_student.get("batch_name", "A1"),
        "role": "STUDENT",
        "status": matched_student.get("status", "APPROVED"),
        "is_activated": matched_student.get("is_activated", True)
    }
    profile = {
        "id": matched_student.get("id") or user["id"],
        "user_id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "prn_no": user["prn_no"],
        "roll_no": user["roll_no"],
        "division_name": user["division_name"],
        "batch_name": user["batch_name"],
        "role": "STUDENT"
    }
    token = generate_session_token(
        user["id"],
        "STUDENT",
        prn_no=user["prn_no"],
        division_name=user["division_name"],
        name=user["name"],
        roll_no=str(user["roll_no"]),
    )
    return {
        "success": True,
        "token": token,
        "user": sanitize_user(user),
        "profile": profile,
        "redirect": "#/student/dashboard"
    }


def verify_hod_pin(pin):
    hod, _, _, live, _ = get_live_credentials()
    return bool(live and _active(hod) and verify_password(pin, hod.get("hod_pin_hash")))
