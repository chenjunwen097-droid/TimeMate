import unittest

from tests import _bootstrap  # noqa: F401

from starlette.testclient import TestClient

from app.accounts import uid
from app.db import db, run
from app.main import app

base = '/api/v1/'


class PaginationTests(unittest.TestCase):
    def setUp(self):
        run('delete from limits')
        db.commit()
        self.client = TestClient(app)
        self.a, self.b = self.signup(), self.signup()
        invite = self.post('couples/invite', self.a)
        self.post('couples/join', self.b, invite)

    def post(self, path, token='', data=None, status=200, key=None):
        headers = {'Authorization': 'Bearer ' + token}
        if key:
            headers['Idempotency-Key'] = key
        r = self.client.post(base + path, json=data or {}, headers=headers)
        self.assertEqual(r.status_code, status, r.text)
        return r.json()

    def get(self, path, token):
        r = self.client.get(base + path, headers={'Authorization': 'Bearer ' + token})
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def signup(self):
        email = uid() + '@demo.com'
        code = self.post('auth/register', data={'email': email, 'password': 'password123'})['dev_code']
        return self.post('auth/verify', data={'email': email, 'code': code})['access_token']

    def test_before_cursor_pages_without_overlap(self):
        ids = []
        for i in range(5):
            row = self.post('messages', self.a,
                            {'content': f'm{i}', 'message_type': 'text'},
                            key=f'page-{i}-{uid()}')
            ids.append(row['id'])
        page1 = self.get('messages?limit=2', self.b)
        self.assertEqual([m['content'] for m in page1], ['m4', 'm3'])
        page2 = self.get(f"messages?limit=2&before={page1[-1]['id']}", self.b)
        self.assertEqual([m['content'] for m in page2], ['m2', 'm1'])
        page3 = self.get(f"messages?limit=2&before={page2[-1]['id']}", self.b)
        self.assertEqual([m['content'] for m in page3], ['m0'])


if __name__ == '__main__':
    unittest.main()
