"""Synthetic regression tests, run from the prepared checkout."""
import sys
from pathlib import Path
from unittest import TestCase, main
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parent / "api"))
import auth_handler as auth
import erp_store


class AuthenticationTests(TestCase):
    @classmethod
    def setUpClass(cls):
        cls.digest = auth.hash_password("Example-9")

    def setUp(self):
        self.hod = dict(email="hod@example.invalid", password_hash=self.digest, hod_pin_hash=self.digest)
        self.student = dict(id=130, user_id=302, name="Demo", prn_no="TEST1", is_activated=True,
                            status="ACTIVE", division_name="SE(ECE)-A", password_hash=self.digest)
        self.teacher = dict(id=3, user_id=73, name="Faculty", role="TEACHER", email="t@example.invalid",
                            designation="Head of Department", teacher_id_code="T123", password_hash=self.digest)
        self.rows = (self.hod, {"T123": self.teacher}, {"130": self.student})
        self.creds = self.start_patch(erp_store, "credentials", return_value=self.rows)
        self.cur = self.start_patch(erp_store,"transaction").return_value.__enter__.return_value
        self.start_patch(auth, "_FAILED_ATTEMPTS", {})
        self.start_patch(auth, "SECRET_KEY", "synthetic-key-for-test-usage-only-123456")

    def start_patch(self, obj, attr, *args, **kwargs):
        p = patch.object(obj, attr, *args, **kwargs)
        self.addCleanup(p.stop)
        return p.start()

    def test_division_and_profile_not_overridden(self):
        self.assertFalse(auth.authenticate("TEST1","Example-9","DIV_B")["success"])
        self.assertFalse(auth.authenticate("TEST1","Example-9","OTHER")["success"])
        reply = auth.authenticate("TEST1","Example-9","DIV_A")
        self.assertEqual(reply["profile"]["division_name"], "SE(ECE)-A")
        self.assertEqual(reply["profile"]["prn_no"],"TEST1")
        self.assertNotIn("password_hash",reply["user"])

    def test_no_stale_access(self):
        self.assertTrue(auth.authenticate("TEST1","Example-9","DIV_A")["success"])
        self.student.update(is_activated=False,must_change_credentials=True)
        self.assertFalse(auth.authenticate("TEST1","Example-9","DIV_A")["success"])
        self.assertEqual(self.creds.call_count,2)

    def test_exact_hod(self):
        self.assertFalse(auth.authenticate("xhod@example.invalid","Example-9","HOD")["success"])
        self.assertFalse(auth.authenticate("teacher","Example-9","HOD")["success"])
        self.assertEqual(auth.authenticate("hod@example.invalid","Example-9","HOD")["user"]["role"],"HOD")

    def test_role_is_not_designation(self):
        self.assertEqual(auth.authenticate("T123","Example-9","HOD")["user"]["role"],"TEACHER")
        self.assertFalse(auth.authenticate("Fac","Example-9","HOD")["success"])

    def test_revocation(self):
        self.cur.fetchall.return_value = [(self.student,)]
        token = auth.authenticate("TEST1","Example-9","DIV_A")["token"]
        claims = auth.verify_session_token(token)
        self.student["sessions_invalid_before"] = claims["iat"] + 1
        self.assertIsNone(auth.verify_session_token(token))

    def test_hod_revoke(self):
        self.cur.fetchone.return_value = (self.hod,)
        token = auth.authenticate("hod101","Example-9","HOD")["token"]
        claims = auth.verify_session_token(token)
        self.hod["sessions_invalid_before"] = claims["iat"] + 1
        self.assertIsNone(auth.verify_session_token(token))

    def test_fail_closed(self):
        self.creds.side_effect = RuntimeError("example database failure")
        self.assertFalse(auth.authenticate("TEST1","Example-9","DIV_A")["success"])
        self.assertFalse(auth.verify_hod_pin("Example-9"))


if __name__ == "__main__":
    main()
