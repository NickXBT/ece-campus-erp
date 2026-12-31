"""Local fixtures only. No Postgres, real accounts or remote network are needed."""
import hashlib
import unittest
from collections import Counter
from unittest.mock import MagicMock
import upgrade


class UpgradeTests(unittest.TestCase):
    def setUp(self):
        self.rows = [
            ("hod_credentials", "hod_pin", "1234"),
            ("hod_credentials", "password_hash", "Example-Pass1"),
            ("activated_students", "1", {"id": 1, "password_hash": "Example-Pass1"}),
            ("password_requests", "42", {"status": "REJECTED", "requested_password": "discard"}),
        ]

    def test_dry_run(self):
        counts, updates = upgrade.inspect_rows(self.rows, False)
        self.assertEqual(counts, {"upgrade": 3, "retired": 1})
        self.assertEqual(updates, [])
        self.assertIn("requested_password", self.rows[-1][-1])

    def test_upgrade_and_repeat(self):
        _, updates = upgrade.inspect_rows(self.rows, True)
        new_rows = [(table, new, payload) for table, _, new, payload in updates]
        self.assertEqual(new_rows[0][1], "hod_pin_hash")
        self.assertEqual(new_rows[-1][2], {"status": "REJECTED"})
        first = new_rows[1][2]
        second = new_rows[2][2]["password_hash"]
        self.assertNotEqual(first, second)
        scheme, runs, salt, digest = second.split("$")
        self.assertEqual((scheme, runs), ("pbkdf2_sha256", "260000"))
        self.assertEqual(hashlib.pbkdf2_hmac("sha256", b"Example-Pass1", salt.encode(), int(runs)).hex(), digest)
        self.assertEqual(upgrade.inspect_rows(new_rows, True), ({"preserved": 3}, []))

    def test_malformed_or_unrecognized(self):
        for value in [None, 123, "", " hi ", "pbkdf2_sha256$bad", "$2b$incomplete", "a"*64]:
            with self.assertRaises(upgrade.ReviewRequired):
                upgrade.convert(value, False, Counter())

    def test_no_downgrade(self):
        valid = "pbkdf2_sha256$500000$salt$" + "a" * 64
        self.assertEqual(upgrade.convert(valid, True, Counter()), valid)

    def test_conflicting_hod_pin(self):
        self.rows.append(("hod_credentials", "hod_pin_hash", "pbkdf2_sha256$260000$salt$"+"a"*64))
        with self.assertRaises(upgrade.ReviewRequired):
            upgrade.inspect_rows(self.rows, False)

    def test_pending_request(self):
        obj = {"status": "PENDING", "requested_password": "Example-Pass1"}
        _, migrated = upgrade.transform("password_requests", "1", obj, True, Counter())
        self.assertNotIn("requested_password", migrated)
        self.assertRegex(migrated["requested_password_hash"], upgrade.HASH)
        self.assertEqual(migrated["status"], "PENDING")

    def test_incomplete_visibility_stops_before_updates(self):
        cursor = MagicMock()
        cursor.fetchone.return_value = (0,)
        with self.assertRaises(upgrade.ReviewRequired):
            upgrade.run(cursor, True)
        self.assertFalse(any(c.args[0].startswith("UPDATE") for c in cursor.execute.call_args_list))

    def test_read_only_transaction(self):
        cursor = MagicMock()
        cursor.fetchone.side_effect = [(count,) for count in (156, 10, 2, 1, 4, 19)]
        cursor.fetchall.side_effect = [[(key, data) for t, key, data in self.rows if t == table]
                                       for table in upgrade.TABLES]
        upgrade.run(cursor, False)
        sql = [c.args[0] for c in cursor.execute.call_args_list]
        self.assertIn("READ ONLY", sql[0])
        self.assertFalse(any(cmd.startswith(("UPDATE", "LOCK")) for cmd in sql))


if __name__ == "__main__":
    unittest.main()
