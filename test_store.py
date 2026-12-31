import unittest
from unittest.mock import patch,MagicMock
from api import erp_store as store

class Tests(unittest.TestCase):
    def setUp(self):
        context=patch.object(store,"transaction")
        self.addCleanup(context.stop)
        self.cur=context.start().return_value.__enter__.return_value
        self.item=dict(status="PENDING",requested_password_hash="pbkdf2_sha256$260000$"+"0"*32+"$"+"0"*64,
                       student_id=7,prn_no="student",student_email="test@example.invalid")
        self.cur.fetchone.return_value=(self.item,)
        self.cur.rowcount=1
    def test_sparse_array(self):
        self.assertEqual(store.records([None,{},None,False]),{"1":{},"3":False})
    def test_replay(self):
        self.item["status"]="APPROVED"
        self.assertFalse(store.decide("1",True))
        self.assertEqual(self.cur.execute.call_count,1)
    def test_mismatch(self):
        self.cur.rowcount=0
        self.assertFalse(store.decide("1",True))
        self.assertEqual(self.cur.execute.call_count,2)
    def test_legacy(self):
        self.item["requested_password_hash"]="invalid"
        self.assertFalse(store.decide("1",True))
    def test_approve(self):
        self.assertTrue(store.decide("1",True))
        self.assertEqual(self.cur.execute.call_count,3)
    def test_reject(self):
        self.assertTrue(store.decide("1",False))
        self.assertEqual(self.cur.execute.call_count,2)
    def test_login(self):
        store.credentials()
        self.cur.execute.assert_called_once()
if __name__=="__main__":
    unittest.main()
