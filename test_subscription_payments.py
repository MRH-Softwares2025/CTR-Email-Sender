import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

import db
import server


class PaymentPersistenceTests(unittest.TestCase):
    def test_mpesa_checkout_id_resolves_to_original_payment(self):
        with tempfile.TemporaryDirectory() as directory:
            connection = sqlite3.connect(Path(directory) / "payments.db")
            connection.row_factory = sqlite3.Row
            with mock.patch.object(db, "DB_PATH", Path(directory) / "payments.db"), mock.patch.object(
                db, "get_connection", return_value=connection
            ):
                db.initialize_db()
                db.add_payment_attempt(
                    checkout_request_id="local-checkout",
                    phone_number="254712345678",
                    status="Pending",
                    plan_id=1,
                    amount=10,
                    gmail_email="user@example.com",
                )
                db.set_mpesa_checkout_request_id("local-checkout", "daraja-checkout")

                payment = db.get_payment_by_mpesa_checkout_request_id("daraja-checkout")
            connection.close()

        self.assertEqual(payment["checkout_request_id"], "local-checkout")
        self.assertEqual(payment["status"], "Pending")
        self.assertEqual(payment["amount"], 10)


class SubscriptionPaymentRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(server.app)

    def test_client_cannot_confirm_payment_as_successful(self):
        with mock.patch.object(server, "get_payment_by_mpesa_checkout_request_id") as get_payment:
            response = self.client.post(
                "/api/subscription/confirm",
                json={"checkout_request_id": "local-checkout", "status": "success"},
            )

        self.assertFalse(response.json()["success"])
        get_payment.assert_not_called()

    def test_stk_response_checkout_id_is_mapped_before_returning(self):
        with (
            mock.patch.object(server, "get_plan", return_value={"id": 1, "name": "Daily", "price": 10}),
            mock.patch.object(server, "get_settings", return_value={}),
            mock.patch.object(server, "get_current_user", return_value="user@example.com"),
            mock.patch.object(server, "add_payment_attempt") as add_payment,
            mock.patch.object(server, "initiate_mpesa_stk_push", return_value={
                "ResponseCode": "0",
                "CheckoutRequestID": "daraja-checkout",
            }),
            mock.patch.object(server, "set_mpesa_checkout_request_id") as set_checkout_id,
            mock.patch.object(server, "add_log"),
        ):
            response = self.client.post(
                "/api/subscription/pay",
                json={"phone_number": "0712345678", "plan_id": 1},
            )

        self.assertTrue(response.json()["success"])
        local_checkout_id = response.json()["checkout_request_id"]
        self.assertNotEqual(local_checkout_id, "daraja-checkout")
        add_payment.assert_called_once()
        set_checkout_id.assert_called_once_with(local_checkout_id, "daraja-checkout")

    def test_success_callback_activates_the_mapped_payment_only_once(self):
        payment = {
            "checkout_request_id": "local-checkout",
            "status": "Pending",
            "plan_id": 1,
            "amount": 10,
            "gmail_email": "user@example.com",
        }
        notification_manager = mock.Mock()
        callback_payload = {
            "Body": {
                "stkCallback": {
                    "CheckoutRequestID": "daraja-checkout",
                    "ResultCode": 0,
                    "ResultDesc": "Success",
                }
            }
        }
        with (
            mock.patch.object(server, "get_payment_by_mpesa_checkout_request_id", return_value=payment),
            mock.patch.object(server, "get_plan", return_value={"id": 1, "name": "Daily", "price": 10}),
            mock.patch.object(
                server,
                "activate_subscription_for_payment",
                return_value={"success": True, "message": "activated"},
            ) as activate,
            mock.patch.object(server, "get_notification_manager", return_value=notification_manager),
        ):
            first_response = self.client.post("/api/subscription/callback", json=callback_payload)
            payment["status"] = "Success"
            second_response = self.client.post("/api/subscription/callback", json=callback_payload)

        self.assertTrue(first_response.json()["success"])
        self.assertTrue(second_response.json()["success"])
        activate.assert_called_once_with(
            checkout_request_id="local-checkout",
            gmail_email="user@example.com",
            plan={"id": 1, "name": "Daily", "price": 10},
            amount=10,
        )


if __name__ == "__main__":
    unittest.main()
