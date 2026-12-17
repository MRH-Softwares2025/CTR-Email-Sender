import smtplib
import unittest
from unittest import mock

from email_automation import EmailAutomationBot, EmailAutomationConfig


class EmailAutomationFailureStreakTests(unittest.TestCase):
    def create_bot(self):
        return EmailAutomationBot(
            EmailAutomationConfig(
                gmail_email="sender@example.com",
                app_password="test-app-password",
                start_hour=0,
                end_hour=24,
            )
        )

    def test_batch_stops_after_three_consecutive_failures(self):
        bot = self.create_bot()
        with (
            mock.patch(
                "email_automation.smtplib.SMTP",
                side_effect=smtplib.SMTPException("temporary test failure"),
            ),
            mock.patch("email_automation.time.sleep"),
        ):
            result = bot.send_batch(10)

        self.assertFalse(result["success"])
        self.assertTrue(result["credentials_prompt_required"])
        self.assertEqual(bot.failed_emails, 3)
        self.assertEqual(bot.consecutive_failed_emails, 3)
        self.assertFalse(bot.is_sending)

    def test_successful_send_resets_consecutive_failure_count(self):
        bot = self.create_bot()
        bot.consecutive_failed_emails = 2
        smtp = mock.MagicMock()
        smtp.__enter__.return_value = smtp

        with mock.patch("email_automation.smtplib.SMTP", return_value=smtp):
            result = bot.send_email()

        self.assertTrue(result["success"])
        self.assertEqual(bot.consecutive_failed_emails, 0)
        self.assertFalse(bot.credentials_prompt_required)

    def test_non_smtp_send_failure_counts_toward_prompt_threshold(self):
        bot = self.create_bot()
        with mock.patch.object(bot, "_create_email", side_effect=ValueError("test failure")):
            results = [bot.send_email() for _ in range(3)]

        self.assertTrue(all(not result["success"] for result in results))
        self.assertTrue(results[-1]["credentials_prompt_required"])
        self.assertEqual(bot.consecutive_failed_emails, 3)


if __name__ == "__main__":
    unittest.main()
