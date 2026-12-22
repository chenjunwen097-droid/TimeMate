import unittest

from tests import _bootstrap  # noqa: F401

from starlette.testclient import TestClient

from app.accounts import now, uid
from app.db import db, one, run
from app.main import app

base = '/api/v1/'


class NightAHonestyTests(unittest.TestCase):
    def setUp(self):
        run('delete from limits')
        db.commit()
        self.client = TestClient(app)
        self.a = self.signup()
        self.b = self.signup()

    def post(self, path, token='', data=None, status=200):
        r = self.client.post(base + path, json=data or {},
                             headers={'Authorization': 'Bearer ' + token})
        self.assertEqual(r.status_code, status, r.text)
        return r.json()

    def get(self, path, token, status=200):
        r = self.client.get(base + path, headers={'Authorization': 'Bearer ' + token})
        self.assertEqual(r.status_code, status, r.text)
        return r.json()

    def signup(self):
        email = uid() + '@demo.com'
        code = self.post('auth/register', data={'email': email, 'password': 'password123'})['dev_code']
        return self.post('auth/verify', data={'email': email, 'code': code})

    # ① common-memory removal persists server-side, per user
    def test_memory_removal_persists_and_is_per_user(self):
        a, b = self.a['access_token'], self.b['access_token']
        self.assertEqual(self.get('me/memory-removals', a), [])
        self.post('me/memory-removals', a, {'memory_key': 'favorite_message:m1'})
        self.post('me/memory-removals', a, {'memory_key': 'capsule:c1'})
        # idempotent re-remove
        self.post('me/memory-removals', a, {'memory_key': 'favorite_message:m1'})
        keys = {r['memory_key'] for r in self.get('me/memory-removals', a)}
        self.assertEqual(keys, {'favorite_message:m1', 'capsule:c1'})
        self.assertEqual(self.get('me/memory-removals', b), [])
        self.post('me/memory-removals', a, {'memory_key': 'bogus:x'}, status=422)
        self.post('me/memory-removals', a, {'memory_key': 'fav:m1'}, status=422)

    # ② auto-extracted private memories are visible and deletable by owner
    def test_auto_memory_visible_with_source_and_deletable(self):
        a = self.a['access_token']
        me = self.get('me', a)['user']
        auto_id = uid()
        run('insert into user_private_memories values(?,?,?,?,0.5,?)',
            auto_id, me['id'], 'communication_preference',
            '我希望沟通时先听我说完。', now() + 86400)
        db.commit()
        manual = self.post('me/preferences', a,
                           {'category': 'soothing_style', 'summary': '手动偏好。'})
        items = {i['id']: i for i in self.get('me/preferences', a)}
        self.assertEqual(items[auto_id]['source'], 'auto')
        self.assertEqual(items[manual['id']]['source'], 'manual')
        # auto rows still cannot be edited into manual ones
        self.post(f'me/preferences/{auto_id}', a,
                  {'category': 'soothing_style', 'summary': '篡改'}, status=404)
        # but the owner can delete them; another account cannot
        self.post(f'me/preferences/{auto_id}/delete', self.b['access_token'], status=404)
        self.post(f'me/preferences/{auto_id}/delete', a)
        self.assertNotIn(auto_id, {i['id'] for i in self.get('me/preferences', a)})

    def test_clear_preferences_also_clears_auto_memories(self):
        a = self.a['access_token']
        me = self.get('me', a)['user']
        run('insert into user_private_memories values(?,?,?,?,0.5,?)',
            uid(), me['id'], 'communication_preference', '我喜欢沟通时慢慢说。', now() + 86400)
        db.commit()
        self.post('me/preferences', a, {'category': 'soothing_style', 'summary': '手动。'})
        cleared = self.post('me/preferences/clear', a)
        self.assertEqual(cleared['cleared'], 2)
        self.assertEqual(self.get('me/preferences', a), [])

    # ③ logout detaches this device's push registration server-side
    def test_logout_detaches_push_device(self):
        a = self.a
        self.post('push/devices', a['access_token'],
                  {'registration_id': 'rid-night-a', 'platform': 'android'})
        me = self.get('me', a['access_token'])['user']
        self.assertIsNotNone(one('select 1 from push_devices where registration_id=? and user_id=?',
                                 'rid-night-a', me['id']))
        self.post('auth/logout', data={'refresh_token': a['refresh_token'],
                                       'registration_id': 'rid-night-a'})
        self.assertIsNone(one('select 1 from push_devices where registration_id=?',
                              'rid-night-a'))

    def test_logout_without_registration_id_still_works(self):
        self.post('auth/logout', data={'refresh_token': self.b['refresh_token']})


if __name__ == '__main__':
    unittest.main()
