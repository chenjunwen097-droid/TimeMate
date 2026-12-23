import unittest
from unittest.mock import patch

from tests import _bootstrap  # noqa: F401

from starlette.testclient import TestClient

from app.accounts import uid
from app.db import db, run
from app.main import app

base = '/api/v1/'


class NightBTests(unittest.TestCase):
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

    def get(self, path, token, status=200):
        r = self.client.get(base + path, headers={'Authorization': 'Bearer ' + token})
        self.assertEqual(r.status_code, status, r.text)
        return r.json()

    def signup(self):
        email = uid() + '@demo.com'
        code = self.post('auth/register', data={'email': email, 'password': 'password123'})['dev_code']
        return self.post('auth/verify', data={'email': email, 'code': code})['access_token']

    def send_chat(self, token, text, key):
        return self.post('messages', token,
                         {'content': text, 'message_type': 'text'}, key=key)

    def mamai(self, token, text, key, **extra):
        return self.post('mamai/messages', token,
                         {'content': text, 'client_request_id': key, **extra})

    def test_new_topic_context_does_not_leak_old_topic(self):
        contexts = []

        def fake_companion(text, selected, context, usage):
            contexts.append(context)
            return '好的，我听着。'

        with patch('app.guard.companion', fake_companion):
            self.mamai(self.a, '旧话题的秘密烦恼', 'nb-1', conversation_id='topic-old')
            self.mamai(self.a, '旧话题继续', 'nb-2', conversation_id='topic-old')
            self.mamai(self.a, '新话题第一句', 'nb-3', conversation_id='topic-new')
        old_history = [c for _, c in contexts[1]['history']]
        new_history = [c for _, c in contexts[2]['history']]
        self.assertIn('旧话题的秘密烦恼', old_history)
        self.assertEqual(new_history, [])

    def test_anchor_message_id_reaches_context(self):
        msg = self.send_chat(self.b, '你昨天为什么没回我', 'nb-anchor-1')
        contexts = []

        def fake_companion(text, selected, context, usage):
            contexts.append(context)
            return '我们慢慢聊。'

        with patch('app.guard.companion', fake_companion):
            self.mamai(self.a, '我不知道怎么回', 'nb-4',
                       conversation_id='topic-anchor',
                       anchor_message_id=msg['id'])
        self.assertEqual(contexts[0]['selected_context'], '你昨天为什么没回我')
        self.assertEqual(contexts[0]['selected_speaker'], 'partner')

    def test_delete_for_me_persists_and_partner_unaffected(self):
        msg = self.send_chat(self.b, '这条我不想再看到', 'nb-del-1')
        self.post(f"messages/{msg['id']}/delete", self.a)
        # idempotent
        self.post(f"messages/{msg['id']}/delete", self.a)
        self.assertNotIn(msg['id'], [m['id'] for m in self.get('messages', self.a)])
        self.assertIn(msg['id'], [m['id'] for m in self.get('messages', self.b)])

    def test_delete_unknown_message_404(self):
        self.post('messages/nope/delete', self.a, status=404)


if __name__ == '__main__':
    unittest.main()
