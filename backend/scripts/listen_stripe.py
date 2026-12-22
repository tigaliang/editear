"""Forward Sandbox webhooks locally and store the listener's signing secret."""
import os
import re
import subprocess
from pathlib import Path

from dotenv import dotenv_values, set_key

EVENTS = (
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
    "invoice.paid",
    "invoice.payment_failed",
)


def main():
    env_file = Path(__file__).resolve().parents[1] / ".env"
    key = dotenv_values(env_file).get("STRIPE_API_KEY") or ""
    if not key.startswith(("sk_test_", "rk_test_")):
        raise SystemExit("Set a Stripe Sandbox API key in backend/.env first.")
    cmd = [
        "stripe",
        "listen",
        "--color",
        "off",
        "--skip-update",
        "--events",
        ",".join(EVENTS),
        "--forward-to",
        "http://127.0.0.1:8000/v1/billing/webhook",
    ]
    with subprocess.Popen(
        cmd,
        env={**os.environ, "STRIPE_API_KEY": key},
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    ) as child:
        try:
            for line in child.stdout:
                match = re.search(r"whsec_[A-Za-z0-9_]+", line)
                if match:
                    set_key(
                        str(env_file),
                        "STRIPE_WEBHOOK_SECRET",
                        match.group(),
                        quote_mode="auto",
                    )
                    os.chmod(env_file, 0o600)
                    print(
                        "Stripe Sandbox listener ready. Start or restart the local API.",
                        flush=True,
                    )
                else:
                    print(
                        re.sub(
                            r"(?:[sr]k_test_|whsec_)[A-Za-z0-9_]+", "[redacted]", line
                        ).strip(),
                        flush=True,
                    )
        except KeyboardInterrupt:
            pass
        finally:
            if child.poll() is None:
                child.terminate()
            child.wait()
        return child.returncode


if __name__ == "__main__":
    raise SystemExit(main())
