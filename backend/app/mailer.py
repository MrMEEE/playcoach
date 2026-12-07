"""Outgoing email: FQDN HELO, proper headers, opportunistic STARTTLS and
greylisting-aware retries, sent from a background thread."""

from __future__ import annotations

import os
import smtplib
import ssl
import threading
import time
from email.message import EmailMessage
from email.utils import formatdate, make_msgid

SMTP_HOST = os.environ.get("SMTP_HOST", "")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "25"))
SMTP_FROM = os.environ.get("SMTP_FROM", "PlayCoach <noreply@mrmeee.dk>")
# Many relays reject a non-FQDN HELO (e.g. a bare pod hostname)
SMTP_HELO = os.environ.get("SMTP_HELO", "playcoach.mrmeee.dk")

# greylisting-aware retry schedule (seconds between attempts)
RETRY_DELAYS = (0, 90, 300, 600, 1800)

enabled = bool(SMTP_HOST)


def _domain() -> str:
    addr = SMTP_FROM.split("<")[-1].rstrip(">")
    return addr.split("@")[-1] or "mrmeee.dk"


def _build(to: str, subject: str, body: str) -> EmailMessage:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = SMTP_FROM
    msg["To"] = to
    msg["Date"] = formatdate(localtime=True)
    msg["Message-ID"] = make_msgid(domain=_domain())
    msg.set_content(body)
    return msg


def _attempt(msg: EmailMessage) -> None:
    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, local_hostname=SMTP_HELO, timeout=20) as smtp:
        if smtp.has_extn("starttls"):
            ctx = ssl.create_default_context()
            # internal relay: accept its self-signed certificate
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
            smtp.starttls(context=ctx)
            smtp.ehlo(SMTP_HELO)
        smtp.send_message(msg)


def send_email(to: str, subject: str, body: str) -> None:
    """Queue an email; retries greylisting (4xx) in the background."""
    if not enabled:
        print(f"email to {to} skipped (SMTP_HOST not set): {subject}")
        return
    msg = _build(to, subject, body)

    def run() -> None:
        for i, delay in enumerate(RETRY_DELAYS):
            if delay:
                time.sleep(delay)
            try:
                _attempt(msg)
                print(f"email to {to} sent (attempt {i + 1})")
                return
            except smtplib.SMTPResponseException as exc:
                transient = 400 <= exc.smtp_code < 500
                print(f"email to {to} attempt {i + 1}: {exc.smtp_code} {exc.smtp_error!r}")
                if not transient:
                    return
            except smtplib.SMTPRecipientsRefused as exc:
                codes = {r: c for r, (c, _) in exc.recipients.items()}
                print(f"email to {to} attempt {i + 1}: recipients refused {codes}")
                if not any(400 <= c < 500 for c, _ in exc.recipients.values()):
                    return
            except Exception as exc:
                print(f"email to {to} attempt {i + 1}: {exc}")
        print(f"email to {to} gave up after {len(RETRY_DELAYS)} attempts")

    threading.Thread(target=run, daemon=True).start()
