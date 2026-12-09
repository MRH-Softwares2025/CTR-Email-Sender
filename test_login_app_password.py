import unittest

from fastapi.testclient import TestClient

import server
from db import clear_settings


class LoginAppPasswordTests(unittest.TestCase):
    def setUp(self):
        clear_settings()
        self.client = TestClient(server.app)

    def test_login_requires_gmail_app_password_when_missing(self):
        response = self.client.post(
            "/api/login",
            data={
                "gmail_email": "user@example.com",
                "password": "simple-pass",
            },
        )

        self.assertEqual(response.status_code, 400)
        payload = response.json()
        self.assertIn("Gmail app password", payload["message"])


if __name__ == "__main__":
    unittest.main()
