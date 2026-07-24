def resolve_smtp_credentials(settings=None, env=None):
    """Return SMTP credentials using environment values as the primary override.

    This keeps the reset-password flow aligned with the currently deployed Gmail
    credentials instead of a stale saved setting in the local database.
    """
    settings = settings or {}
    env = env or {}

    smtp_email = str(env.get("GMAIL_EMAIL") or settings.get("gmail_email") or "").strip()
    smtp_password = str(env.get("GMAIL_APP_PASSWORD") or settings.get("app_password") or "").strip()
    return smtp_email, smtp_password
