"""One-time private ECE credential upgrade, never imported by the HTTP handler.

Default: validate and count changes in a read-only transaction. --apply requires a
private ERP_DATABASE_URL, PGSSLROOTCERT and a verified, access-controlled backup.
Use only on the verified Firebase import where the legacy password_hash fields
are known to be plaintext. Stop application writes until the check completes.
This does not remove the original export or staging tables. Restrict their access.
"""
import argparse
from collections import Counter
import hashlib
import json
import os
import re
import secrets
import sys

TABLES = ("activated_students", "faculty_credentials", "hod_students",
          "pending_students", "hod_credentials", "password_requests")
HASH = re.compile(r"pbkdf2_sha256[$]([1-9][0-9]{0,7})[$][^$]{1,256}[$][0-9a-f]{64}")
UNKNOWN = re.compile(r"^(?:[$]|pbkdf|argon2|bcrypt|scrypt|sha[0-9]+[:$]|[a-f0-9]{32,}$)", re.I)


class ReviewRequired(Exception):
    pass


def convert(value, apply, counts, *, hash_only=False):
    if not isinstance(value, str) or not value or value != value.strip():
        raise ReviewRequired()
    match = HASH.fullmatch(value)
    if match:
        if int(match[1]) > 2_000_000:
            raise ReviewRequired()
        counts["preserved"] += 1
        return value
    if hash_only or UNKNOWN.match(value) or len(value) > 256:
        raise ReviewRequired()
    counts["upgrade"] += 1
    if not apply:
        return value
    # Match the desktop API's PBKDF2 representation exactly.
    salt = secrets.token_hex(16)
    derived = hashlib.pbkdf2_hmac("sha256", value.encode(), salt.encode(), 260000)
    return "pbkdf2_sha256$260000$" + salt + "$" + derived.hex()


def transform(table, key, payload, apply, counts):
    if table not in TABLES:
        raise ReviewRequired()
    if table == "hod_credentials":
        if key in ("hod_pin", "hod_pin_hash", "password_hash"):
            new = "hod_pin_hash" if key == "hod_pin" else key
            return new, convert(payload, apply, counts, hash_only=key == "hod_pin_hash")
        if key not in ("name", "email"):
            raise ReviewRequired()
        return key, payload
    if not isinstance(payload, dict):
        raise ReviewRequired()
    result = payload.copy()
    if table == "password_requests":
        if payload.get("status") in ("APPROVED", "REJECTED"):
            for name in ("requested_password", "requested_password_hash"):
                if name in result:
                    counts["retired"] += 1
                    del result[name]
        elif payload.get("status") == "PENDING":
            if "requested_password" in result and "requested_password_hash" in result:
                raise ReviewRequired()
            only = "requested_password_hash" in result
            field = "requested_password_hash" if only else "requested_password"
            result["requested_password_hash"] = convert(result.pop(field, None), apply, counts,
                                                          hash_only=only)
        else:
            raise ReviewRequired()
    else:
        if "password" in result:
            raise ReviewRequired()
        result["password_hash"] = convert(payload.get("password_hash"), apply, counts)
    return key, result


def inspect_rows(rows, apply):
    counts = Counter()
    updates = []
    hod_keys = set()
    for table, key, payload in rows:
        new_key, new_payload = transform(table, key, payload, apply, counts)
        if table == "hod_credentials":
            if new_key in hod_keys:
                raise ReviewRequired()
            hod_keys.add(new_key)
        if apply and (new_key != key or new_payload != payload):
            updates.append((table, key, new_key, new_payload))
    if not {"password_hash", "hod_pin_hash"} <= hod_keys:
        raise ReviewRequired()
    return counts, updates


def read_rows(cur):
    for table in TABLES:
        cur.execute("SELECT source_key, payload FROM erp." + table)
        for key, payload in cur.fetchall():
            yield table, key, payload


def verify_snapshot(cursor):
    # This utility targets the verified December 31 import, before reopening.
    # An incomplete role/RLS view must not look like a successful conversion.
    expected = (156, 10, 2, 1, 4, 19)
    for table, required in zip(TABLES, expected, strict=True):
        cursor.execute("SELECT count(*) FROM erp." + table)
        if cursor.fetchone()[0] != required:
            raise ReviewRequired()


def run(cur, apply):
    cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ" +
                (", READ ONLY" if not apply else ""))
    cur.execute("SET LOCAL lock_timeout='3s'")
    cur.execute("SET LOCAL statement_timeout='20s'")
    if apply:
        cur.execute("LOCK TABLE " + ", ".join("erp." + t for t in TABLES)
                    + " IN SHARE ROW EXCLUSIVE MODE")
    verify_snapshot(cur)
    counts, updates = inspect_rows(read_rows(cur), apply)
    for table, key, new_key, payload in updates:
        cur.execute("UPDATE erp." + table +
                    " SET source_key=%s,payload=%s::jsonb,changed_at=clock_timestamp()"
                    " WHERE source_key=%s", (new_key, json.dumps(payload), key))
        if cur.rowcount != 1:
            raise ReviewRequired()
    if apply:
        verify, _ = inspect_rows(read_rows(cur), False)
        if verify["upgrade"] or verify["retired"] or verify["preserved"] != counts["preserved"] + counts["upgrade"]:
            raise ReviewRequired()
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Commit all changes in one transaction")
    args = parser.parse_args()
    try:
        import psycopg
        with psycopg.connect(os.environ["ERP_DATABASE_URL"], sslmode="verify-full",
                             connect_timeout=5, prepare_threshold=None) as conn:
            with conn.cursor() as cur:
                counts = run(cur, args.apply)
    except ReviewRequired:
        print("Stopped. Unexpected credential format, missing rows or inconsistent result. Review privately.", file=sys.stderr)
        return 2
    except Exception:
        print("Database operation failed. Verify the private connection, TLS, privileges and transaction status.", file=sys.stderr)
        return 1
    print("Applied" if args.apply else "Dry run", dict(counts))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

