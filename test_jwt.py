from unittest import TestCase
from unittest.mock import patch
import auth_handler as a
import jwt

class JWTTests(TestCase):
    @patch.object(a,'_session_current',return_value=True)
    def test_claims(self,check):
        token=a.generate_session_token(1,'STUDENT','P1','A')
        claims=a.verify_session_token(token)
        self.assertEqual(claims['sub'],'1')
        for fields in [dict(aud='other'),dict(iss='other'),dict(exp=1),dict(sub='2')]:
            altered=jwt.encode({**claims,**fields},a.SECRET_KEY,algorithm='HS256')
            self.assertIsNone(a.verify_session_token(altered))
        self.assertIsNone(a.verify_session_token('legacy.format'))
