"""Synthetic, offline checks. Run beside the patched api/ directory."""
from io import BytesIO
from pathlib import Path
import sys
from unittest import TestCase, main
from unittest.mock import patch, MagicMock

sys.path.insert(0,str(Path(__file__).resolve().parent/"api"))
import records as r

P={"id":1,"user_id":101,"name":"Synthetic","roll_no":"1","status":"APPROVED","is_activated":True,
   "prn_no":"PRN1","division_name":"SE(ECE)-A","batch_name":"A1"}
S={"uid":"101","role":"STUDENT","prn_no":"PRN1"}
T={"uid":"105","role":"TEACHER"}
H={"uid":"1011","role":"HOD"}


class Tests(TestCase):
    def setUp(self):
        trx=patch.object(r,"transaction")
        self.addCleanup(trx.stop)
        self.cur=trx.start().return_value.__enter__.return_value
        self.cur.fetchone.return_value=(dict(P),)

    def test_edit_prn(self):
        data = dict(expected_prn="PRN1", prn_no=" new-23 ")
        for role in (S,T):
            with self.assertRaises(r.RequestError) as err:
                r.change(role,"activated_students","1","PATCH",data)
            self.assertEqual(err.exception.status,403)
        for bad,status in [({"prn_no":" "},400),({"expected_prn":"OLD"},409),({},409)]:
            with self.assertRaises(r.RequestError) as err:
                r.change(H,"activated_students","1","PATCH",dict(data,**bad))
            self.assertEqual(err.exception.status,status)
        self.cur.fetchone.side_effect=[(dict(P,password_hash="private"),),None]
        saved=r.change(H,"activated_students","1","PATCH",data)
        self.assertEqual(saved["prn_no"],"NEW-23")
        self.assertNotIn("password_hash",saved)
        self.assertEqual(saved["user_id"],P["user_id"])

    def test_scoped(self):
        self.cur.__iter__.return_value=[
            ("activated_students","1",dict(P,password_hash="secret")),
            ("assignments","x",dict(division="A",batch="A1")),
            ("assignments","y",dict(division="B",batch="B1"))]
        db=r.read(S,r.DASHBOARD,dashboard=True)
        self.assertEqual(db["students"],[P])
        self.assertEqual(len(db["assignments"]),1)
        query,args=self.cur.execute.call_args.args
        self.assertNotIn("erp.pending_students",query)
        self.assertNotIn("erp.hod_credentials",query)
        self.assertEqual(args,("PRN1",)*3)
        self.assertIn("has_file",query)

    def test_single_scope(self):
        self.assertIsNone(r.read(S,["certificates"],"7")["certificates"])
        query,args=self.cur.execute.call_args.args
        self.assertIn("prn=%s",query)
        self.assertEqual(args,("7","PRN1"))

    def test_guest(self):
        for user in [None,{"role":"OTHER"},{"role":"STUDENT","uid":"1"}]:
            with self.assertRaises(r.RequestError):
                r.read(user,r.DASHBOARD)
        self.assertEqual(r.read(H,["hod_credentials","certificates","password_requests"]),{})

    def test_deactivated(self):
        self.cur.fetchone.return_value=None
        with self.assertRaises(r.RequestError):
            r.read(S,["teachers"])

    def test_foreign_cert(self):
        self.cur.fetchone.side_effect=[(P,),({"prn_no":"PRN2","status":"PENDING"},)]
        with self.assertRaises(r.RequestError):
            r.change(S,"certificates","7","DELETE",{})

    def test_student_cannot_grant_credits(self):
        self.cur.fetchone.side_effect=[(P,),None]
        with patch.object(r,"put") as put:
            result=r.change(S,"certificates","7","PUT",{"prn_no":"PRN2","status":"APPROVED","subject_credits":[2]})
            self.assertEqual(put.call_count,2)
        self.assertEqual(result["prn_no"],"PRN1")
        self.assertEqual(result["status"],"PENDING")
        self.assertNotIn("subject_credits",result)

    def test_student_cannot_approve(self):
        for role in [T,S]:
            with self.assertRaises(r.RequestError):
                r.change(role,"student_approvals","p","PUT",{"status":"APPROVED"})

    def test_approval(self):
        pending=dict(P,password_hash="pbkdf2_sha256$test",email="a@example.invalid")
        self.cur.fetchone.side_effect=[(pending,),None,(172,323)]
        with patch.object(r,"put") as put:
            result=r.change(H,"student_approvals","key","PUT",{"status":"APPROVED"})
            self.assertEqual(put.call_count,4)
        self.assertEqual(result["id"],172)
        self.assertNotIn("password_hash",result)

    def test_registration(self):
        row=r.registration(dict(P,email="demo@example.invalid",password="Sample1234",role="HOD"))
        self.assertNotIn("role",row)
        self.assertFalse(row["is_activated"])
        self.assertTrue(row["password_hash"].startswith("pbkdf2_sha256$"))
        self.assertNotIn("password",row)

    def test_etag(self):
        handler=MagicMock(headers={},wfile=BytesIO())
        with patch.object(r,"read",return_value={}):
            r.sync(handler,S)
            tag=handler.send_header.call_args_list[0].args[1]
            handler.headers={"If-None-Match":tag}
            handler.wfile=BytesIO()
            r.sync(handler,S)
            handler.send_response.assert_called_with(304)
            self.assertEqual(handler.wfile.getvalue(),b"")

    def test_assignment(self):
        self.cur.fetchone.side_effect=[(P,),({"division":"B"},)]
        with self.assertRaises(r.RequestError):
            r.assignment(S,{"assignment_id":"test","id":"s"})
        with self.assertRaises(r.RequestError):
            r.change(S,"timetable",None,"PUT",[])

    def test_file(self):
        r.check_file("data:application/pdf;base64,JVBERi0=")
        with self.assertRaises(r.RequestError):
            r.check_file("data:application/pdf;base64,YQ==")


if __name__=="__main__":
    main()

