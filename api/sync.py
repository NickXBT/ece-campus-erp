from http.server import BaseHTTPRequestHandler
import json
import os
import sys
import time


_CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if _CURRENT_DIR not in sys.path:
    sys.path.insert(0, _CURRENT_DIR)

import erp_store
try:
    import auth_handler
except ImportError:
    from api import auth_handler

true = True
false = False
null = None

import records

ALLOWED_ORIGINS = {
    "https://ece-campus-erp-8qn9.vercel.app",
    "http://localhost:3000",
    "http://127.0.0.1:5000",
}
_extra_origin = os.environ.get("ALLOWED_ORIGIN", "").strip()
if _extra_origin:
    ALLOWED_ORIGINS.add(_extra_origin)

MAX_BODY_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_MIME_TYPES = {"application/pdf", "image/png", "image/jpeg"}

def _sanitize_filename(fname: str) -> str:
    import re
    base = os.path.basename((fname or "document.pdf").replace("\\", "/"))
    cleaned = re.sub(r'[^a-zA-Z0-9._-]', '_', base).strip("._")
    return cleaned or "document.pdf"

class handler(BaseHTTPRequestHandler):
    def _get_allowed_origin(self):
        origin = (self.headers.get("Origin") or "").strip()
        if origin in ALLOWED_ORIGINS:
            return origin
        return "https://ece-campus-erp-8qn9.vercel.app"

    def _set_headers(self, status=200):
        self.send_response(status)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.send_header("Access-Control-Allow-Origin", self._get_allowed_origin())
        self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()

    def _send_json(self, status: int, data: dict):
        self._set_headers(status)
        self.wfile.write(json.dumps(data).encode("utf-8"))

    def _authenticate_request(self):
        auth_header = self.headers.get("Authorization", "")
        token = auth_header[7:].strip() if auth_header.startswith("Bearer ") else ""
        if not token:
            return None
        return auth_handler.verify_session_token(token)

    do_PUT = do_PATCH = do_DELETE = records.serve

    def do_OPTIONS(self):
        self._set_headers(200)

    def do_GET(self):
        try:
            req_path = self.path.split("?")[0]
            if req_path == "/api/records" or req_path.startswith("/api/records/"):
                return records.serve(self)
            if req_path == "/api/ready":
                ready=False
                try:
                    if os.environ.get("ERP_DATABASE_URL") and os.environ.get("SESSION_SECRET"):
                        with erp_store.transaction() as cur:
                            cur.execute("""SELECT EXISTS (SELECT 1 FROM erp.activated_students)
                              AND NOT EXISTS (SELECT 1 FROM erp.activated_students
                                WHERE coalesce(payload->>'password_hash','') NOT LIKE 'pbkdf2_sha256$%')
                              AND EXISTS (SELECT 1 FROM erp.hod_credentials WHERE source_key='hod_pin_hash')
                              AND EXISTS (SELECT 1 FROM erp.timetable)
                              AND EXISTS (SELECT 1 FROM erp.faculty_credentials)""")
                            ready=cur.fetchone()[0]
                except Exception:
                    pass
                return self._send_json(200 if ready else 503, {"ready":ready})
            if req_path == "/api/auth/me":
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Not authenticated"})
                    return
                self._send_json(200, {
                    "success": True,
                    "uid": session_data.get("uid"),
                    "role": session_data.get("role"),
                    "prn_no": session_data.get("prn_no", ""),
                    "division_name": session_data.get("division_name", "")
                })
                return

            # Assignment Endpoints (GET) - Authentication Required
            if req_path == "/api/assignments":
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Authentication required"})
                    return

                asgns = list(records.read(session_data, ["assignments"])["assignments"].values())
                self._send_json(200, {"success": True, "assignments": asgns})
                return

            if req_path == "/api/assignments/submissions":
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Authentication required"})
                    return

                subs = list(records.read(session_data, ["assignment_submissions"])["assignment_submissions"].values())
                asgn_id = ""
                if "?" in self.path:
                    qs = self.path.split("?")[1]
                    for param in qs.split("&"):
                        if param.startswith("assignment_id="):
                            asgn_id = param.split("=", 1)[1]
                if asgn_id:
                    subs = [s for s in subs if str(s.get("assignment_id")) == str(asgn_id)]

                if session_data.get("role") == "STUDENT":
                    student_prn = (session_data.get("prn_no") or "").upper().strip()
                    student_id = str(session_data.get("uid") or "")
                    subs = [
                        s for s in subs
                        if (student_prn and (s.get("student_prn") or "").upper().strip() == student_prn)
                        or str(s.get("student_id")) == student_id
                    ]

                self._send_json(200, {"success": True, "submissions": subs})
                return

            if req_path == "/api/assignments/file":
                import base64
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Authentication required"})
                    return

                item_id = ""
                file_type = "assignment"
                if "?" in self.path:
                    qs = self.path.split("?")[1]
                    for param in qs.split("&"):
                        if param.startswith("id="):
                            item_id = param.split("=", 1)[1]
                        elif param.startswith("type="):
                            file_type = param.split("=", 1)[1]

                node = "assignment_submissions" if file_type=="submission" else "assignments"
                target_item = records.read(session_data,[node],records.key_of(item_id))[node]
                db = {node:[target_item] if target_item else []}
                if file_type == "submission":
                    target_item = next((s for s in db.get("assignment_submissions", []) if str(s.get("id")) == str(item_id)), None)
                    if target_item and session_data.get("role") == "STUDENT":
                        student_prn = (session_data.get("prn_no") or "").upper().strip()
                        student_id = str(session_data.get("uid") or "")
                        if not ((student_prn and (target_item.get("student_prn") or "").upper().strip() == student_prn) or str(target_item.get("student_id")) == student_id):
                            self._send_json(403, {"success": False, "message": "Access denied"})
                            return
                else:
                    target_item = next((a for a in db.get("assignments", []) if str(a.get("id")) == str(item_id)), None)
                    if target_item and session_data.get("role") == "STUDENT":
                        std_div = (session_data.get("division_name") or "SE(ECE)-A").upper()
                        adiv = (target_item.get("division") or "ALL").upper()
                        if not (adiv == "ALL" or adiv in std_div or std_div in adiv):
                            self._send_json(403, {"success": False, "message": "Access denied"})
                            return

                if not target_item or not target_item.get("file_url"):
                    self._send_json(404, {"success": False, "message": "File not found"})
                    return

                furl = target_item.get("file_url", "")
                fname = _sanitize_filename(target_item.get("file_name", "document.pdf"))
                if furl.startswith("data:"):
                    header, encoded = furl.split(",", 1)
                    mime = "application/octet-stream"
                    if ";" in header:
                        mime = header.split(";")[0].replace("data:", "").strip().lower()
                    if mime not in ALLOWED_MIME_TYPES:
                        self._send_json(415, {"success": False, "message": "Unsupported file media type"})
                        return
                    try:
                        file_bytes = base64.b64decode(encoded)
                        self.send_response(200)
                        self.send_header("Cache-Control", "private, no-store")
                        self.send_header("Content-Type", mime)
                        self.send_header("Content-Disposition", f'attachment; filename="{fname}"')
                        self.send_header("Content-Length", str(len(file_bytes)))
                        self.send_header("X-Content-Type-Options", "nosniff")
                        self.send_header("Access-Control-Allow-Origin", self._get_allowed_origin())
                        self.send_header("Vary", "Origin")
                        self.end_headers()
                        self.wfile.write(file_bytes)
                        return
                    except Exception:
                        self._send_json(400, {"success": False, "message": "Invalid file encoding"})
                        return
                self._send_json(404, {"success": False, "message":"Unsupported file location"})
                return
            if req_path == "/api/hod/password-requests":
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Unauthorized"})
                    return
                if session_data.get("role") != "HOD":
                    self._send_json(403, {"success": False, "message": "Forbidden"})
                    return
                requests_data = erp_store.requests()
                self._send_json(200, {"success": True, "requests": requests_data})
                return

            # GET /api/sync - Require valid authenticated session
            session_data = self._authenticate_request()
            if not session_data:
                self._send_json(401, {"success": False, "message": "Authentication required"})
                return

            records.require(req_path == "/api/sync",404,"Unknown endpoint")
            records.sync(self,session_data)
        except records.RequestError as exc:
            self._send_json(exc.status, {"success":False,"message":str(exc)})
        except Exception:
            try:
                self._send_json(500, {"success": False, "message": "Internal server error"})
            except Exception:
                pass

    def do_POST(self):
        try:
            try:
                content_length = int(self.headers.get("Content-Length", 0))
            except Exception:
                content_length = 0
            if content_length < 0 or content_length > MAX_BODY_BYTES:
                self._send_json(413, {"success": False, "message": "Request payload exceeds 10 MB limit"})
                return

            try:
                payload = json.loads(self.rfile.read(content_length)) if content_length else {}
                records.require(isinstance(payload, dict), 400, "Expected a JSON object")
            except (ValueError, UnicodeError):
                self._send_json(400, {"success":False,"message":"Malformed payload"})
                return

            req_path = self.path.split("?")[0]

            # Assignment Endpoints (POST) - Faculty / HOD Only
            if req_path == "/api/assignments":
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Authentication required"})
                    return
                if session_data.get("role") not in ("HOD", "TEACHER"):
                    self._send_json(403, {"success": False, "message": "Forbidden: Faculty or HOD role required"})
                    return

                title = (payload.get("title") or "").strip()
                subject = (payload.get("subject") or "").strip()
                if not title or not subject:
                    self._send_json(400, {"success": False, "message": "Title and Subject are required"})
                    return

                furl = payload.get("file_url", "")
                if furl and furl.startswith("data:"):
                    header = furl.split(",", 1)[0]
                    mime = header.split(";")[0].replace("data:", "").strip().lower() if ";" in header else ""
                    if mime not in ALLOWED_MIME_TYPES:
                        self._send_json(415, {"success": False, "message": "Only PDF, PNG, or JPEG files are allowed"})
                        return

                asgn_id = payload.get("id") or ("asgn_" + str(int(time.time() * 1000)))
                new_asgn = {
                    "id": asgn_id,
                    "title": title,
                    "subject": subject,
                    "division": payload.get("division", "ALL"),
                    "batch": payload.get("batch", "ALL"),
                    "issue_date": payload.get("issue_date", time.strftime("%Y-%m-%d")),
                    "due_date": payload.get("due_date", ""),
                    "total_marks": int(payload.get("total_marks", 25) or 25),
                    "instructions": payload.get("instructions", ""),
                    "file_url": furl,
                    "file_name": _sanitize_filename(payload.get("file_name", "")) if payload.get("file_name") else "",
                    "file_size": int(payload.get("file_size", 0) or 0),
                    "file_type": payload.get("file_type", ""),
                    "created_by_name": session_data.get("name") or "Faculty Member",
                    "created_by_role": session_data.get("role") or "TEACHER",
                    "created_at": int(time.time() * 1000)
                }

                records.assignment(session_data, new_asgn)
                self._send_json(200, {"success": True, "message": "Assignment created & published successfully!", "assignment": new_asgn})
                return

            if req_path == "/api/assignments/submit":
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Authentication required"})
                    return
                if session_data.get("role") != "STUDENT":
                    self._send_json(403, {"success": False, "message": "Forbidden: Student role required"})
                    return

                asgn_id = payload.get("assignment_id")
                if not asgn_id:
                    self._send_json(400, {"success": False, "message": "Assignment ID required"})
                    return

                furl = payload.get("file_url", "")
                if furl and furl.startswith("data:"):
                    header = furl.split(",", 1)[0]
                    mime = header.split(";")[0].replace("data:", "").strip().lower() if ";" in header else ""
                    if mime not in ALLOWED_MIME_TYPES:
                        self._send_json(415, {"success": False, "message": "Only PDF, PNG, or JPEG files are allowed"})
                        return

                # Derive identity strictly from verified server session token
                student_prn = (session_data.get("prn_no") or "").strip().upper()
                student_id = session_data.get("uid")
                student_name = session_data.get("name") or "Student"
                student_roll = session_data.get("roll_no") or "N/A"
                division_name = session_data.get("division_name") or "SE(ECE)-A"
                sub_id = f"sub_{asgn_id}_{student_prn or student_id}"

                aid = records.key_of(asgn_id)
                asgn = records.read(session_data, ["assignments"], aid)["assignments"]
                records.require(asgn, 404, "Assignment not found")
                is_late = False
                if asgn and asgn.get("due_date"):
                    try:
                        due_str = asgn["due_date"]
                        if "T" not in due_str:
                            due_str += "T23:59:59"
                        is_late = time.time() > time.mktime(time.strptime(due_str[:19], "%Y-%m-%dT%H:%M:%S"))
                    except Exception:
                        pass

                new_sub = {
                    "id": sub_id,
                    "assignment_id": str(asgn_id),
                    "student_id": student_id,
                    "student_name": student_name,
                    "student_prn": student_prn,
                    "student_roll": student_roll,
                    "division_name": division_name,
                    "batch_name": payload.get("batch_name") or "A1",
                    "submitted_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "is_late": is_late,
                    "remarks": (payload.get("remarks") or "").strip(),
                    "file_url": furl,
                    "file_name": _sanitize_filename(payload.get("file_name", "")) if payload.get("file_name") else "",
                    "file_size": int(payload.get("file_size", 0) or 0),
                    "file_type": payload.get("file_type", ""),
                    "status": "SUBMITTED_LATE" if is_late else "SUBMITTED"
                }

                records.assignment(session_data, new_sub)
                self._send_json(200, {"success": True, "message": "Assignment solution submitted successfully!", "submission": new_sub})
                return

            if req_path in ("/api/assignments/delete", "/api/assignments/remove"):
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Authentication required"})
                    return
                if session_data.get("role") not in ("HOD", "TEACHER"):
                    self._send_json(403, {"success": False, "message": "Forbidden: Faculty or HOD role required"})
                    return

                asgn_id = payload.get("id") or payload.get("assignment_id")
                if not asgn_id:
                    self._send_json(400, {"success": False, "message": "Assignment ID is required for deletion"})
                    return

                asgn_id_str = str(asgn_id)
                records.assignment(session_data, remove=asgn_id_str)
                self._send_json(200, {"success": True, "message": "Assignment, question paper document, and all student submissions permanently deleted."})
                return

            # Server-Side HOD Security PIN Verification
            if req_path == "/api/hod/verify-pin":
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Authentication required"})
                    return
                if session_data.get("role") not in ("HOD", "TEACHER"):
                    self._send_json(403, {"success": False, "message": "Forbidden: HOD or Faculty role required"})
                    return
                pin = (payload.get("pin") or "").strip()
                if auth_handler.verify_hod_pin(pin):
                    self._send_json(200, {"success": True, "message": "PIN verified"})
                else:
                    self._send_json(403, {"success": False, "message": "Incorrect HOD Security PIN"})
                return

            # 1. Server-Side Authentication
            if req_path == "/api/auth/login":
                forwarded_for = self.headers.get("x-forwarded-for", "127.0.0.1")
                client_ip = forwarded_for.split(",")[0].strip() if forwarded_for else "127.0.0.1"
                auth_res = auth_handler.authenticate(
                    email_or_id=payload.get("email"),
                    password=payload.get("password"),
                    portal=payload.get("portal"),
                    client_ip=client_ip
                )
                status_code = 200 if auth_res.get("success") else 401
                if auth_res.get("error") == "RATE_LIMIT_EXCEEDED":
                    status_code = 429
                self._send_json(status_code, auth_res)
                return

            # 2. Server-Side Logout
            if req_path == "/api/auth/logout":
                self._send_json(200, {"success": True, "message": "Logged out"})
                return

            # 3. Server-Side Password Reset Request Handling (Verified + Hashed)
            if req_path == "/api/auth/request-password-reset":
                req_email = (payload.get("email") or payload.get("student_email") or "").strip().lower()
                req_prn = (payload.get("prn_no") or payload.get("prn") or "").strip().upper()
                new_pass = (payload.get("new_password") or payload.get("requested_password") or "").strip()

                if not req_email or not req_prn:
                    self._send_json(400, {"success": False, "message": "Registered email and PRN are required."})
                    return

                is_strong, msg = auth_handler.validate_password_strength(new_pass)
                if not is_strong:
                    self._send_json(400, {"success": False, "message": msg})
                    return

                _, _, act_students, is_live, _ = auth_handler.get_live_credentials()
                matched_student = None
                if is_live and isinstance(act_students, dict):
                    for st in act_students.values():
                        if not isinstance(st, dict):
                            continue
                        if (st.get("email") or "").strip().lower() == req_email and (st.get("prn_no") or "").strip().upper() == req_prn:
                            matched_student = st
                            break

                if not matched_student:
                    self._send_json(404, {"success": False, "message": "No matching student record found for the provided PRN and email."})
                    return

                req_id = int(time.time() * 1000)
                hashed_pw = auth_handler.hash_password(new_pass)
                new_req = {
                    "id": req_id,
                    "student_id": matched_student.get("id") or matched_student.get("user_id"),
                    "student_name": matched_student.get("name") or "Student",
                    "roll_no": matched_student.get("roll_no") or "N/A",
                    "prn_no": req_prn,
                    "division_name": matched_student.get("division_name") or "SE(ECE)-A",
                    "batch_name": matched_student.get("batch_name") or "A1",
                    "student_email": req_email,
                    "requested_password_hash": hashed_pw,
                    "status": "PENDING",
                    "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                }
                if not erp_store.submit(new_req):
                    self._send_json(409, {"success": False, "message": "Student details changed. Check your PRN and email."})
                    return
                self._send_json(200, {"success": True, "message": "Password reset request submitted successfully to HOD!"})
                return

            if req_path.startswith("/api/hod/password-requests/") and req_path.endswith("/approve"):
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Unauthorized"})
                    return
                if session_data.get("role") != "HOD":
                    self._send_json(403, {"success": False, "message": "Forbidden"})
                    return
                parts = req_path.split("/")
                req_id = parts[4]
                if not erp_store.decide(req_id, True):
                    self._send_json(409, {"success":False, "message":"Request requires review or was already processed."})
                    return
                self._send_json(200, {"success": True, "message": "Password reset request approved & password updated!"})
                return

            if req_path.startswith("/api/hod/password-requests/") and req_path.endswith("/reject"):
                session_data = self._authenticate_request()
                if not session_data:
                    self._send_json(401, {"success": False, "message": "Unauthorized"})
                    return
                if session_data.get("role") != "HOD":
                    self._send_json(403, {"success": False, "message": "Forbidden"})
                    return
                parts = req_path.split("/")
                req_id = parts[4]
                if not erp_store.decide(req_id, False):
                    self._send_json(409, {"success":False, "message":"Request requires review or was already processed."})
                    return
                self._send_json(200, {"success": True, "message": "Password reset request rejected."})
                return

            self._send_json(405, {"success":False,"message":"Use a record-specific endpoint."})
        except records.RequestError as exc:
            self._send_json(exc.status, {"success":False,"message":str(exc)})
        except Exception:
            try:
                self._send_json(500, {"success": False, "message": "Internal server error"})
            except Exception:
                pass
