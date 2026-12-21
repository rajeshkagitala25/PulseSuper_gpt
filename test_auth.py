from unittest import TestCase, main
from unittest.mock import patch, Mock
from datetime import datetime
import credentials
from daily import window, IST

class AuthTests(TestCase):
    def test_schedule(self):
        for stamp, expected in [('2026-12-21 20:00',22), ('2026-12-22 09:00',22),
                                ('2026-12-22 15:40',23), ('2026-12-25 16:00',28),
                                ('2026-12-27 10:10',28)]:
            start,end = window(datetime.fromisoformat(stamp).replace(tzinfo=IST))
            self.assertEqual((start.day,start.hour,end.hour,end.minute),(expected,9,15,40))

    @patch('credentials.vault')
    @patch('credentials.prompt',return_value='test-only')
    def test_validate_first(self,prompt,vault):
        with self.assertRaises(ValueError):
            credentials.setup(Mock(side_effect=ValueError))
        vault.return_value.set_password.assert_not_called()
        credentials.setup(Mock())
        vault.return_value.set_password.assert_called_once_with(credentials.SERVICE, credentials.ACCOUNT,'test-only')
        credentials.forget()
        vault.return_value.delete_password.assert_called_once()

    @patch.dict('os.environ',{},clear=True)
    @patch('credentials.sys.platform','darwin')
    @patch('credentials.vault')
    def test_daily(self,vault):
        vault.return_value.get_password.return_value='stored'
        self.assertEqual(credentials.retrieve(True),'stored')
        vault.return_value.get_password.return_value=None
        with self.assertRaises(SystemExit):
            credentials.retrieve(True)

if __name__=='__main__':
    main()
