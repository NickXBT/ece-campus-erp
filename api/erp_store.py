from pathlib import Path
import json, os, time
from contextlib import contextmanager

NODES = frozenset("""activated_students hod_credentials faculty_credentials teachers
hod_students pending_students student_approvals password_requests certificates
certificates_meta assignments assignment_files assignment_submissions timetable
deleted_assignment_ids deleted_student_ids deleted_teacher_ids status""".split())

from threading import Lock
_pool = None
_init_lock = Lock()

def get_pool():
    global _pool
    with _init_lock:
        if _pool is None:
            from psycopg_pool import ConnectionPool
            _pool = ConnectionPool(os.environ['ERP_DATABASE_URL'], min_size=0, max_size=3,
                timeout=6, max_idle=60, max_lifetime=600, max_waiting=16,
                kwargs=dict(sslrootcert=str(Path(__file__).with_name('supabase.crt')), sslmode='verify-full', connect_timeout=5, prepare_threshold=None),
                check=ConnectionPool.check_connection, open=True)
        return _pool

@contextmanager
def transaction():
    with get_pool().connection() as conn, conn.cursor() as cur:
        cur.execute("SET LOCAL statement_timeout='15s'")
        yield cur

def credentials():
    with transaction() as cur:
        cur.execute("""
          select (select jsonb_object_agg(source_key,payload) from erp.hod_credentials),
                 (select jsonb_object_agg(source_key,payload) from erp.faculty_credentials),
                 (select jsonb_object_agg(source_key,payload) from erp.activated_students)
        """)
        return cur.fetchone()

def requests():
    with transaction() as cur:
        cur.execute("""select payload - 'requested_password' - 'requested_password_hash'
                       from erp.password_requests order by changed_at desc""")
        return [row[0] for row in cur]

def submit(item):
    with transaction() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(hashtext('erp.activated_students'))")
        cur.execute("""SELECT 1 FROM erp.activated_students WHERE source_key=%s
                       AND prn=%s AND lower(payload->>'email')=lower(%s)""",
                    (str(item["student_id"]),item["prn_no"],item["student_email"]))
        if not cur.fetchone():
            return False
        cur.execute("insert into erp.password_requests(source_key,payload) values (%s,%s::jsonb)",
                    (str(item["id"]),json.dumps(item)))
        return True

def decide(key,approve):
    import re
    with transaction() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(hashtext('erp.activated_students'))")
        cur.execute("select payload from erp.password_requests where source_key=%s for update",(key,))
        row=cur.fetchone()
        if not row or row[0].get("status")!="PENDING":
            return False
        record=row[0]
        if approve:
            pw=record.get("requested_password_hash") or ""
            if not re.fullmatch(r"pbkdf2_sha256[$]260000[$][a-f0-9]{32}[$][a-f0-9]{64}",pw):
                return False
            cur.execute("""update erp.activated_students
                set payload=(payload-'password')||%s::jsonb,changed_at=now()
                where source_key=%s and payload->>'id'=source_key
                  and lower(payload->>'prn_no')=lower(%s)
                  and lower(payload->>'email')=lower(%s)""",
                (json.dumps(dict(password_hash=pw,must_change_credentials=False,sessions_invalid_before=int(time.time())+1)),
                 str(record["student_id"]),record["prn_no"],record["student_email"]))
            if cur.rowcount!=1:
                return False
        cur.execute("""update erp.password_requests set
            payload=(payload-'requested_password'-'requested_password_hash')||
             jsonb_build_object('status',%s::text,%s::text,now()),changed_at=now()
            where source_key=%s""",("APPROVED" if approve else "REJECTED",
                                    "approved_at" if approve else "rejected_at",key))
        if cur.rowcount!=1:
            raise RuntimeError("Decision not persisted")
        return True

def records(value):
    if isinstance(value,list):
        return {str(i):v for i,v in enumerate(value) if v is not None}
    if isinstance(value,dict):
        return value
    raise ValueError("Unexpected node shape")

def audit(path):
    data=json.loads(Path(path).read_text(encoding="utf-8-sig"))
    if not isinstance(data,dict) or not {"activated_students","teachers","certificates"}<=data.keys():
        raise ValueError("Full Firebase export required")
    missing=len(set(data)-NODES)
    print("Unmapped collections",missing)
    with transaction() as cur:
        cur.execute("set transaction isolation level repeatable read, read only")
        cur.execute("select name,shape,source_length from erp.nodes")
        shapes={k:(t,n) for k,t,n in cur}
        for node in sorted(NODES):
            value=data.get(node,{})
            source=records(value)
            cur.execute("select source_key,payload from erp."+node)
            dest=dict(cur.fetchall())
            shape=("array",len(value)) if isinstance(value,list) else ("object",None)
            bad_shape=node in data and shapes.get(node)!=shape
            changed=sum(json.dumps(source[k],sort_keys=True)!=json.dumps(dest[k],sort_keys=True)
                        for k in source.keys()&dest.keys())
            diff=(len(source.keys()-dest.keys()),len(dest.keys()-source.keys()),changed,int(bad_shape))
            print(node,"missing,extra,changed,shape",diff)
            missing+=sum(diff)
    return int(bool(missing))

if __name__=="__main__":
    import sys
    raise SystemExit(audit(sys.argv[1]))

