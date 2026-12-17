import unittest
from unittest import mock

from fastapi.testclient import TestClient

import server


class LoginAppPasswordTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(server.app)

    def test_login_rejects_password_gmail_does_not_verify(self):
        with mock.patch.object(
            server,
            "verify_gmail_app_password",
            return_value={"success": False, "message": "Authentication failed."},
        ) as verify, mock.patch.object(server, "create_user") as create_user:
            response = self.client.post(
                "/api/login",
                data={
                    "gmail_email": "user@example.com",
                    "password": "invalid-app-password",
                },
            )

        self.assertEqual(response.status_code, 401)
        payload = response.json()
        self.assertEqual(payload["message"], "Authentication failed.")
        verify.assert_called_once_with("user@example.com", "invalid-app-password")
        create_user.assert_not_called()

    def test_login_accepts_verified_password_and_updates_existing_hash(self):
        with (
            mock.patch.object(
                server,
                "verify_gmail_app_password",
                return_value={"success": True, "message": "SMTP credentials verified successfully."},
            ) as verify,
            mock.patch.object(server, "get_user", return_value={"password_hash": "old-hash"}),
            mock.patch.object(server, "update_user_password", return_value=True) as update_password,
            mock.patch.object(server, "get_settings", return_value=None),
            mock.patch.object(server, "save_settings") as save_settings,
            mock.patch.object(server, "is_subscription_active", return_value=False),
            mock.patch.object(server, "add_log"),
        ):
            response = self.client.post(
                "/api/login",
                data={
                    "gmail_email": "User@Example.com",
                    "password": "new pass code",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["success"])
        verify.assert_called_once_with("user@example.com", "newpasscode")
        update_password.assert_called_once()
        save_settings.assert_called_once()

    def test_login_creates_new_account_only_after_gmail_verification(self):
        with (
            mock.patch.object(
                server,
                "verify_gmail_app_password",
                return_value={"success": True, "message": "SMTP credentials verified successfully."},
            ) as verify,
            mock.patch.object(server, "get_user", return_value=None),
            mock.patch.object(server, "create_user", return_value=True) as create_user,
            mock.patch.object(server, "get_settings", return_value=None),
            mock.patch.object(server, "save_settings"),
            mock.patch.object(server, "is_subscription_active", return_value=False),
            mock.patch.object(server, "add_log"),
        ):
            response = self.client.post(
                "/api/login",
                data={
                    "gmail_email": "new-user@example.com",
                    "password": "valid-app-password",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["success"])
        verify.assert_called_once_with("new-user@example.com", "valid-app-password")
        create_user.assert_called_once()

if __name__ == "__main__":
    unittest.main()
