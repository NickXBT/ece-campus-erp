"""Supabase Postgres adapter for ERP. Only the Python API may call it."""
import base64
import json
import re
import time
from urllib.parse import parse_qs, unquote, urlsplit

import auth_handler
from erp_store import transaction

STAFF = {"TEACHER", "HOD"}
STUDENT = "STUDENT"
SHARED = {"teachers", "timetable", "assignments", "assignment_files",
          "assignment_submissions", "certificates", "certificates_meta",
          "deleted_assignment_ids", "deleted_teacher_ids", "activated_students"}
STAFF_ONLY = {"student_approvals", "pending_students", "hod_students", "deleted_student_ids"}
DASHBOARD = (SHARED | STAFF_ONLY) - {"certificates", "assignment_files", "hod_students", "student_approvals"}
PRIVATE = {"password_hash", "password", "requested_password", "requested_password_hash",
           "hod_pin", "hod_pin_hash", "token", "secret", "new_password"}
PROFILE = set("name roll_no email batch_id division_id batch_name division_name semester_id department_id".split())
CERT_FIELDS = set("title event_name category certificate_date file_name file_size file_url description num_days".split())
DECISION = set("status rejection_reason approved_num_days subject_credits credited_lectures_count num_days".split())


class RequestError(Exception):
    def __init__(self, status, detail):
        super().__init__(detail)
        self.status = status


def require(ok, status=403, detail="Access denied"):
    if not ok:
        raise RequestError(status, detail)


def redacted(value):
    if isinstance(value, dict):
        return {k: redacted(v) for k, v in value.items() if k.lower() not in PRIVATE}
    if isinstance(value, list):
        return [redacted(v) for v in value]
    return value


def key_of(value):
    require(isinstance(value, (int, str)) and re.fullmatch(r"[a-zA-Z0-9_:@-]{1,180}", str(value)), 400, "Invalid record key")
    return str(value)


def check_session(session):
    require(session, 401, "Sign in required")
    require(session.get("role") in STAFF | {STUDENT})
    if session["role"] == STUDENT:
        require(session.get("prn_no") and session.get("uid"))


def visible(assignment, profile):
    division = str(assignment.get("division") or "ALL").upper()
    own = str(profile.get("division_name", "")).upper()
    batch = str(assignment.get("batch") or "ALL").upper()
    return division in {"ALL", own, own.split("-")[-1]} and batch in {"ALL", str(profile.get("batch_name", "")).upper()}


def current(cur, session):
    check_session(session)
    if session["role"] != STUDENT:
        return None
    cur.execute("""SELECT payload-'password_hash'-'password' FROM erp.activated_students
                   WHERE prn=%s AND payload->>'user_id'=%s""",
                (session["prn_no"], str(session["uid"])))
    row = cur.fetchone()
    require(row and row[0].get("is_activated") is True and row[0].get("status") in {"APPROVED","ACTIVE"})
    return row[0]


def read(session, nodes, key=None, *, dashboard=False):
    check_session(session)
    allowed = SHARED if session["role"] == STUDENT else SHARED | STAFF_ONLY
    nodes = set(nodes) & allowed
    if key is None:
        nodes -= {"certificates", "assignment_files"}
    result = {node: {} for node in nodes}
    with transaction() as cur:
        profile = current(cur, session)
        queries, args = [], []
        for node in sorted(nodes):
            # Identifiers come only from the constant allowlist above.
            fields = "payload"
            if node in {"activated_students", "pending_students", "hod_students", "teachers"}:
                fields = "payload-'password_hash'-'password'-'hod_pin'-'hod_pin_hash'-'sessions_invalid_before'"
            if key is None and node in ("assignments", "assignment_submissions"):
                fields = """(payload-'file_url'-'file_data') || jsonb_build_object('has_file',
                    coalesce(length(payload->>'file_url'),0)>0 OR coalesce(length(payload->>'file_data'),0)>0)"""
            if node == "certificates_meta":
                fields = "payload-'file_url'-'file_data'"
            filters = []
            if key is not None:
                filters.append("source_key=%s")
                args.append(key)
            if profile and node in {"activated_students", "certificates", "certificates_meta", "assignment_submissions"}:
                filters.append("prn=%s")
                args.append(profile["prn_no"])
            if profile and node == "assignment_files":
                # Include the parent in this same snapshot for division checks.
                fields = "jsonb_build_array(payload,(SELECT a.payload-'file_url' FROM erp.assignments a WHERE a.source_key=src.source_key))"
            query = f"SELECT '{node}',source_key,{fields} FROM erp.{node} src"
            queries.append(query + (" WHERE " + " AND ".join(filters) if filters else ""))
        if queries:
            cur.execute(" UNION ALL ".join(queries) + " ORDER BY 1,2", tuple(args))
            for node, k, item in cur:
                if profile and node == "assignments" and not visible(item, profile):
                    continue
                if profile and node == "assignment_files":
                    item, parent = item
                    if not parent or not visible(parent, profile):
                        continue
                result[node][k] = redacted(item)
    if key is not None:
        return {name: rows.get(key) for name, rows in result.items()}
    for name in ("timetable", "deleted_student_ids"):
        if name in result:
            rows = result[name]
            result[name] = [rows[k] for k in sorted(rows, key=int)]
    if dashboard:
        db = {n: list(result.get(n, {}).values()) for n in ("teachers", "assignments", "assignment_submissions")}
        db["students"] = list(result.get("activated_students", {}).values()) + list(result.get("pending_students", {}).values())
        db["certificates"] = list(result.get("certificates_meta", {}).values())
        db["timetable"] = result.get("timetable", [])
        db["deleted_student_ids"] = result.get("deleted_student_ids", [])
        for name in ("deleted_teacher_ids", "deleted_assignment_ids"):
            db[name] = list(result.get(name, {}))
        return db
    return result


def fetch(cur, node, key):
    require(node in SHARED | STAFF_ONLY)
    cur.execute(f"SELECT payload FROM erp.{node} WHERE source_key=%s FOR UPDATE", (key,))
    row = cur.fetchone()
    return row[0] if row else None


def put(cur, node, key, item):
    require(node in SHARED | STAFF_ONLY)
    if item is None:
        cur.execute(f"DELETE FROM erp.{node} WHERE source_key=%s", (key,))
        return
    cur.execute(f"""INSERT INTO erp.{node} AS t (source_key,payload)
                    VALUES(%s,%s::jsonb) ON CONFLICT(source_key) DO UPDATE
                    SET payload=excluded.payload,changed_at=now()
                    WHERE t.payload IS DISTINCT FROM excluded.payload""",
                (key, json.dumps(item, allow_nan=False)))


def lock(cur, group):
    cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", ("erp." + group,))


def check_file(value):
    if not value:
        return
    require(isinstance(value, str), 400, "Invalid file")
    prefix, _, content = value.partition(",")
    mime = re.fullmatch(r"data:(application/pdf|image/png|image/jpeg);base64", prefix)
    require(mime, 415, "Only PDF, PNG and JPEG files are supported")
    try:
        data = base64.b64decode(content, validate=True)
    except ValueError:
        raise RequestError(400, "Invalid file encoding") from None
    signature = {"application/pdf": b"%PDF-", "image/png": b"\x89PNG\r\n\x1a\n", "image/jpeg": b"\xff\xd8\xff"}
    require(data.startswith(signature[mime[1]]), 415, "Invalid file format")


def certificate(cur, session, profile, key, method, data):
    old = fetch(cur, "certificates", key)
    if profile:
        if old is not None:
            require(old.get("prn_no") == profile["prn_no"] and old.get("status") in {"PENDING", "REJECTED"})
        require(method in {"DELETE", "PUT", "PATCH"})
    else:
        require(old is not None, 404, "Certificate not found")
    if method == "DELETE":
        require(old is not None, 404, "Certificate not found")
        put(cur, "certificates_meta", key, None)
        put(cur, "certificates", key, None)
        return None
    if profile:
        require(old is not None or method=="PUT",404,"Certificate not found")
        change = {k: v for k,v in data.items() if k in CERT_FIELDS}
        if change.get("file_url"):
            check_file(change["file_url"])
        elif old:
            change.pop("file_url", None)
        value = {k:v for k,v in (old or {}).items() if k in CERT_FIELDS or k == "file_data"}
        value.update(change)
        value.update(id=int(key) if key.isdigit() and len(key)<16 else key, student_id=profile["id"],
                     student_name=profile["name"], student_email=profile.get("email", ""),
                     prn_no=profile["prn_no"], roll_no=profile.get("roll_no"),
                     division_name=profile.get("division_name"), batch_name=profile.get("batch_name"),
                     division_id=profile.get("division_id"), batch_id=profile.get("batch_id"),
                     status="PENDING", created_at=(old or {}).get("created_at") or timestamp())
    else:
        require(method == "PATCH" and data.get("status") in {"APPROVED", "REJECTED"})
        value = {**old, **{k:v for k,v in data.items() if k in DECISION}}
        if value["status"]=="REJECTED":
            for field in ("approved_by","approved_at","approved_num_days","subject_credits","credited_lectures_count"):
                value.pop(field,None)
        else:
            for field in ("rejection_reason","rejected_by","rejected_at"):
                value.pop(field,None)
        action = value["status"].lower()
        value[action+"_by"] = session["uid"]
        value[action+"_at"] = timestamp()
    cur.execute("INSERT INTO erp.certificate_refs(id) VALUES(%s) ON CONFLICT DO NOTHING", (key,))
    metadata = {k:v for k,v in value.items() if k not in {"file_url", "file_data"}}
    metadata["has_file"] = bool(value.get("file_url") or value.get("file_data"))
    put(cur, "certificates", key, value)
    put(cur, "certificates_meta", key, metadata)
    return redacted(metadata)


def timestamp():
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def hashed(value):
    require(isinstance(value,str) and len(value)<=256,400,"Invalid password")
    ok, reason = auth_handler.validate_password_strength(value)
    require(ok,400,reason)
    return auth_handler.hash_password(value.strip())


def confirmed(data, record):
    require(auth_handler.verify_password(data.get("current_password",""), record.get("password_hash","")),403,
            "Confirm your current password before changing sign-in information.")


def email_address(value):
    require(isinstance(value, str) and re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+",value) and len(value)<160,400,"Invalid email")
    return value.lower()


def registration(data):
    clean = {k:v for k,v in data.items() if k in PROFILE}
    clean["email"] = email_address(data.get("email"))
    clean["prn_no"] = key_of(data.get("prn_no")).upper()
    require(re.fullmatch("[A-Z0-9_-]{3,48}",clean["prn_no"]) and clean.get("name") and clean.get("roll_no"),400,"Missing registration fields")
    clean["password_hash"] = hashed(data.get("password"))
    now=int(time.time()*1000)
    clean.update(id=now,user_id=now,registered_at=timestamp(), status="PENDING_APPROVAL", is_activated=False, must_change_credentials=False)
    return clean


def edit_prn(cur, key, old, data):
    # Called under the same transaction lock as registration and approvals.
    require(set(data) == {"prn_no", "expected_prn"}, 400, "Include only the current and new PRN.")
    previous = old["prn_no"]
    require(previous == data["expected_prn"], 409, "This PRN changed. Refresh the roster and retry.")
    raw = data["prn_no"]
    require(isinstance(raw, str) and re.fullmatch(r"[A-Za-z0-9_-]{3,48}", raw.strip()),
            400, "Use 3–48 letters, numbers, hyphens or underscores.")
    new = raw.strip().upper()
    if previous == new:
        return redacted(old)
    lock(cur, "assignments")
    lock(cur, "certificates")
    cur.execute("""SELECT 1 FROM erp.activated_students WHERE upper(prn)=%s AND source_key<>%s
                   UNION ALL SELECT 1 FROM erp.pending_students WHERE upper(prn)=%s
                   UNION ALL SELECT 1 FROM erp.hod_students WHERE source_key=%s OR prn=%s
                   UNION ALL SELECT 1 FROM erp.certificates WHERE prn=%s
                   UNION ALL SELECT 1 FROM erp.certificates_meta WHERE prn=%s
                   UNION ALL SELECT 1 FROM erp.assignment_submissions WHERE prn=%s
                   UNION ALL SELECT 1 FROM erp.password_requests WHERE prn=%s LIMIT 1""",
                (new, key) + (new,) * 7)
    require(not cur.fetchone(), 409, "That PRN is already linked to another record.")
    cur.execute("INSERT INTO erp.student_refs(prn) VALUES(%s) ON CONFLICT DO NOTHING", (new,))
    # The prn columns are generated from JSON. Keep student IDs and file contents intact.
    for table in ("certificates", "certificates_meta", "password_requests"):
        cur.execute(f"""UPDATE erp.{table} SET
                     payload=payload || jsonb_build_object('prn_no',%s::text), changed_at=now()
                     WHERE prn=%s""", (new, previous))
    cur.execute("""SELECT source_key,payload FROM erp.assignment_submissions
                   WHERE prn=%s FOR UPDATE""", (previous,))
    for sub_key, item in cur.fetchall():
        item["student_prn"] = new
        if sub_key == f"sub_{item['assignment_id']}_{previous}":
            target = key_of(f"sub_{item['assignment_id']}_{new}")
            require(fetch(cur, "assignment_submissions", target) is None, 409, "Submission ID conflict.")
            put(cur, "assignment_submissions", sub_key, None)
            sub_key = item["id"] = target
        put(cur, "assignment_submissions", sub_key, item)
    old.update(prn_no=new, sessions_invalid_before=int(time.time())+1)
    if old.get("username") == previous:
        old["username"] = new
    put(cur, "activated_students", key, old)
    put(cur, "hod_students", previous, None)
    put(cur, "hod_students", new, redacted(old))
    return redacted(old)


def student(cur,node,key,method,data,session):
    lock(cur, "activated_students")
    if node == "activated_students":
        old = fetch(cur,node,key)
        require(old is not None,404,"Unknown student")
        own = session["role"] == STUDENT and old["prn_no"] == session["prn_no"]
        require(own or session["role"] == "HOD")
        if method == "DELETE":
            require(not own)
            put(cur,node,key,None)
            put(cur,"hod_students",old["prn_no"],None)
            cur.execute("SELECT coalesce(max(source_key::int),-1)+1 FROM erp.deleted_student_ids")
            index = cur.fetchone()[0]
            put(cur,"deleted_student_ids",str(index),key)
            cur.execute("UPDATE erp.nodes SET source_length=%s WHERE name='deleted_student_ids'",(index+1,))
            return None
        require(method=="PATCH")
        if "prn_no" in data or "expected_prn" in data:
            require(session["role"] == "HOD")
            return edit_prn(cur, key, old, data)
        if own and (data.get("new_password") or data.get("email",old.get("email")) != old.get("email")):
            confirmed(data,old)
        if data.get("new_password"):
            old.update(password_hash=hashed(data["new_password"]), sessions_invalid_before=int(time.time())+1)
        if data.get("email"):
            old["email"]=email_address(data["email"])
        if data.get("name"):
            old["name"]=data["name"]
        put(cur,node,key,old)
        put(cur,"hod_students",old["prn_no"],redacted(old))
        return redacted(old)
    if node == "pending_students" and method=="DELETE":
        require(session and session["role"]=="HOD")
        put(cur,node,key,None)
        return None
    require(method=="PUT")
    if node=="student_approvals":
        require(data.get("status")=="APPROVED")
        item=fetch(cur,"pending_students",key)
        require(item and str(item.get("password_hash","")).startswith("pbkdf2_sha256$"),409,"Pending registration unavailable or requires a password reset")
    else:
        item=registration(data)
        if node=="pending_students":
            require(key==re.sub("[^a-zA-Z0-9_]","_",item["email"].replace("@","_at_")),400,"Invalid registration key")
        else:
            require(key==item["prn_no"])
        cur.execute("""SELECT 1 FROM erp.pending_students WHERE prn=%s OR source_key=%s
                       OR lower(payload->>'email')=%s LIMIT 1""",(item["prn_no"],key,item["email"]))
        require(not cur.fetchone(),409,"Registration cannot be processed")
    prn=item["prn_no"]
    cur.execute("SELECT 1 FROM erp.activated_students WHERE prn=%s OR lower(payload->>'email')=%s LIMIT 1",(prn,item["email"]))
    require(not cur.fetchone(),409,"Registration cannot be processed")
    cur.execute("INSERT INTO erp.student_refs(prn) VALUES(%s) ON CONFLICT DO NOTHING",(prn,))
    if node=="pending_students":
        put(cur,node,key,item)
        return {"status":"PENDING_APPROVAL"}
    cur.execute("""SELECT greatest(coalesce((SELECT source_length FROM erp.nodes WHERE name='activated_students'),0),
                  coalesce(max(source_key::int),0)+1), coalesce(max((payload->>'user_id')::bigint),10000)+1
                  FROM erp.activated_students""")
    sid,uid=cur.fetchone()
    item.update(id=sid,user_id=uid,is_activated=True,status="APPROVED",approved_at=timestamp(),must_change_credentials=False)
    put(cur,"activated_students",str(sid),item)
    cur.execute("UPDATE erp.nodes SET source_length=%s WHERE name='activated_students'",(sid+1,))
    put(cur,"hod_students",prn,redacted(item))
    if node=="student_approvals":
        put(cur,"pending_students",key,None)
        put(cur,node,key,{"status":"APPROVED","approved_at":item["approved_at"]})
    return redacted(item)


def teacher(cur,session,key,method,data):
    lock(cur,"teachers")
    hod = session["role"]=="HOD"
    require(hod or (session["role"]=="TEACHER" and method=="PATCH" and key!="HOD101"))
    old=fetch(cur,"teachers",key)
    cur.execute("SELECT payload FROM erp.faculty_credentials WHERE source_key=%s FOR UPDATE",(key,))
    row=cur.fetchone()
    cred=row[0] if row else {}
    if not hod:
        require(str(cred.get("user_id"))==session["uid"])
    if method=="DELETE":
        require(hod and key!="HOD101" and old)
        put(cur,"teachers",key,None)
        put(cur,"deleted_teacher_ids",key,int(time.time()*1000))
        cur.execute("DELETE FROM erp.faculty_credentials WHERE source_key=%s",(key,))
        return None
    if method=="PUT":
        require(hod and not old and not cred and key!="HOD101",409,"Teacher already exists")
        require(key==data.get("teacher_id_code") and data.get("name"),400,"Invalid teacher details")
        uid=int(time.time()*1000)
        old=dict(id=uid,user_id=uid,teacher_id_code=key,department_id=1,designation=data.get("designation","Faculty"))
        cred=dict(password_hash=hashed(data.get("password")),role="TEACHER")
        put(cur,"deleted_teacher_ids",key,None)
    else:
        require(old and method=="PATCH",404,"Unknown teacher")
        if key=="HOD101":
            cur.execute("SELECT source_key,payload FROM erp.hod_credentials FOR UPDATE")
            special=dict(cur.fetchall())
        sensitive=data.get("new_password") or data.get("new_pin") or data.get("email",old.get("email"))!=old.get("email")
        if sensitive and (not hod or key=="HOD101"):
            confirmed(data,special if key=="HOD101" else cred)
    old=redacted(old)
    old.update(name=data.get("name") or old.get("name"),email=email_address(data.get("email") or old.get("email")))
    if data.get("new_password"):
        cred.update(password_hash=hashed(data["new_password"]), sessions_invalid_before=int(time.time())+1)
    if key=="HOD101":
        values={k:old[k] for k in ("email","name")}
        if data.get("new_password"):
            values.update(password_hash=cred["password_hash"],sessions_invalid_before=cred["sessions_invalid_before"])
        if data.get("new_pin"):
            require(re.fullmatch("[0-9]{4,12}",str(data["new_pin"])),400,"Invalid PIN")
            values["hod_pin_hash"]=auth_handler.hash_password(str(data["new_pin"]))
        for field,value in values.items():
            cur.execute("""INSERT INTO erp.hod_credentials(source_key,payload) VALUES(%s,%s::jsonb)
                         ON CONFLICT(source_key) DO UPDATE SET payload=excluded.payload,changed_at=now()""",(field,json.dumps(value)))
    else:
        require(cred.get("password_hash"),409,"Teacher credentials unavailable")
        cred.update(old)
        cur.execute("""INSERT INTO erp.faculty_credentials(source_key,payload) VALUES(%s,%s::jsonb)
                     ON CONFLICT(source_key) DO UPDATE SET payload=excluded.payload,changed_at=now()""",(key,json.dumps(cred)))
    put(cur,"teachers",key,old)
    return old


def assignment(session, item=None, *, remove=None):
    check_session(session)
    with transaction() as cur:
        lock(cur,"assignments")
        profile=current(cur,session)
        if remove is not None:
            require(profile is None)
            aid=key_of(remove)
            require(fetch(cur,"assignments",aid),404,"Assignment not found")
            put(cur,"assignments",aid,None)
            put(cur,"assignment_files",aid,None)
            cur.execute("DELETE FROM erp.assignment_submissions WHERE assignment_id=%s",(aid,))
            put(cur,"deleted_assignment_ids",aid,int(time.time()*1000))
            return
        check_file(item.get("file_url"))
        if profile:
            aid=key_of(item["assignment_id"])
            parent=fetch(cur,"assignments",aid)
            require(parent and visible(parent,profile),404,"Assignment not available")
            item.update(student_id=profile["id"],student_name=profile["name"],student_prn=profile["prn_no"],
                        batch_name=profile.get("batch_name"),division_name=profile.get("division_name"))
            cur.execute("DELETE FROM erp.assignment_submissions WHERE assignment_id=%s AND prn=%s",
                        (aid,profile["prn_no"]))
            put(cur,"assignment_submissions",key_of(item["id"]),item)
        else:
            aid=key_of(item["id"])
            require(not fetch(cur,"deleted_assignment_ids",aid),409,"Assignment already deleted")
            require(not fetch(cur,"assignments",aid),409,"Assignment already exists")
            cur.execute("INSERT INTO erp.assignment_refs(id) VALUES(%s) ON CONFLICT DO NOTHING",(aid,))
            item["created_by_id"]=session["uid"]
            put(cur,"assignments",aid,item)


def change(session,node,key,method,data):
    signup=node=="pending_students" and method=="PUT"
    if not signup:
        check_session(session)
    require(node in SHARED | STAFF_ONLY)
    if node=="timetable":
        require(session["role"] in STAFF and key is None and method=="PUT")
        require(isinstance(data,list) and len(data)<=2000 and all(isinstance(x,dict) for x in data),400,"Invalid timetable")
        with transaction() as cur:
            lock(cur,"timetable")
            cur.execute("DELETE FROM erp.timetable WHERE source_key::int >= %s",(len(data),))
            cur.execute("""INSERT INTO erp.timetable AS t (source_key,payload)
                           SELECT (ord-1)::text,value FROM jsonb_array_elements(%s::jsonb) WITH ORDINALITY a(value,ord)
                           ON CONFLICT(source_key) DO UPDATE SET payload=excluded.payload,changed_at=now()
                           WHERE t.payload IS DISTINCT FROM excluded.payload""",(json.dumps(data),))
            cur.execute("UPDATE erp.nodes SET source_length=%s WHERE name='timetable'",(len(data),))
        return redacted(data)
    require(key and isinstance(data,dict),400,"A record key and object are required")
    with transaction() as cur:
        if node=="certificates":
            lock(cur,"certificates")
            return certificate(cur,session,current(cur,session),key,method,data)
        if node=="teachers":
            return teacher(cur,session,key,method,data)
        if node=="activated_students" and session["role"]==STUDENT:
            current(cur,session)
        elif not signup:
            require(session["role"]=="HOD")
        require(node in {"student_approvals","activated_students","pending_students","hod_students"})
        return student(cur,node,key,method,data,session)


def serve(handler):
    try:
        path=urlsplit(handler.path)
        parts=path.path.rstrip("/").split("/")
        require(parts[1:3]==["api","records"] and 3<=len(parts)<=5,404,"Unknown endpoint")
        session=handler._authenticate_request()
        node=parts[3] if len(parts)>=4 else None
        key=key_of(unquote(parts[4])) if len(parts)==5 else None
        if handler.command=="GET":
            if node is None:
                names=parse_qs(path.query).get("nodes",[""])[0].split(",")
                result=read(session,names)
            else:
                records=read(session,[node],key)
                require(node in records)
                result=records[node]
        else:
            size=int(handler.headers.get("Content-Length","0"))
            require(0<=size<=10*1024*1024,413,"Request too large")
            body=json.loads(handler.rfile.read(size)) if size else {}
            result=change(session,node,key,handler.command,body)
        handler._send_json(200,result)
    except RequestError as err:
        handler._send_json(err.status,{"success":False,"message":str(err)})
    except (ValueError,TypeError,KeyError):
        handler._send_json(400,{"success":False,"message":"Invalid record"})
    except Exception:
        handler._send_json(503,{"success":False,"message":"Record service unavailable"})


def sync(handler,session):
    import hashlib
    data=read(session,DASHBOARD,dashboard=True)
    body=json.dumps({"status":"ok","db":data},sort_keys=True,separators=(",",":")).encode()
    tag='"'+hashlib.sha256(body).hexdigest()+'"'
    same=handler.headers.get("If-None-Match")==tag
    handler.send_response(304 if same else 200)
    handler.send_header("ETag",tag)
    handler.send_header("Cache-Control","private, no-store")
    handler.send_header("Vary","Authorization")
    handler.send_header("Content-Type","application/json")
    handler.send_header("X-Content-Type-Options","nosniff")
    handler.end_headers()
    if not same:
        handler.wfile.write(body)



