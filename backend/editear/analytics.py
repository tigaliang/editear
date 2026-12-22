"""Consent-aware, retryable GA4 billing events. Billing never depends on analytics."""
import logging
import os
import re
from datetime import UTC, datetime

import requests

from .settings import MODE
from .store import now, user_path

log = logging.getLogger(__name__)


def configured():
    return MODE == "cloud" and bool(os.getenv("GA_MEASUREMENT_ID") and os.getenv("GA_API_SECRET"))


def prepare_paid_invoice(tx, uid, plan, invoice):
    """Read the consent and invoice dedup record before billing transaction writes."""
    if not configured() or not invoice:
        return None
    invoice_id = invoice.get("id") or ""
    amount = invoice.get("amount_paid")
    if not re.fullmatch(r"in_[A-Za-z0-9]+", invoice_id) or invoice.get("currency") != "usd" or not isinstance(amount, int) or amount <= 0:
        return None
    path = f"{user_path(uid)}/analyticsEvents/{invoice_id}"
    user = tx.get(user_path(uid)) or {}
    analytics = user.get("analytics") or {}
    if user.get("deleting") or analytics.get("consent") != "granted" or not analytics.get("clientId") or plan not in {"creator", "studio"} or tx.get(path):
        return None
    return path, {"id": invoice_id, "plan": plan, "amount": amount, "reason": invoice.get("billing_reason", "subscription"), "clientId": analytics["clientId"], "createdAt": now(), "status": "pending", "attempts": 0}


def record_delivery(store, uid, document, event, **changes):
    def save(tx):
        user = tx.get(user_path(uid)) or {}
        latest = tx.get(document)
        if user and not user.get("deleting") and latest and latest.get("status") == "pending":
            tx.set(document, {**event, **changes})
    store.transact(save)


def flush_analytics(store):
    if not configured():
        return
    for user in store.list("users"):
        uid = user["id"]
        path = f"{user_path(uid)}/analyticsEvents"
        consent = user.get("analytics") or {}
        if user.get("deleting"):
            continue
        for event in store.list(path):
            if event.get("status") != "pending":
                continue
            document = f"{path}/{event['id']}"
            current = store.get(user_path(uid)) or {}
            permission = current.get("analytics") or {}
            if current.get("deleting") or permission.get("consent") != "granted" or permission.get("clientId") != event["clientId"] or consent.get("consent") != "granted":
                record_delivery(store, uid, document, event, status="discarded", clientId=None)
                continue
            attempts = event.get("attempts", 0) + 1
            if attempts > 5:
                record_delivery(store, uid, document, event, status="failed", clientId=None)
                log.warning("analytics invoice delivery exhausted retries")
                continue
            value = event["amount"] / 100
            try:
                response = requests.post("https://www.google-analytics.com/mp/collect", params={"measurement_id": os.environ["GA_MEASUREMENT_ID"], "api_secret": os.environ["GA_API_SECRET"]}, json={
                    "client_id": event["clientId"], "consent": {"ad_user_data": "DENIED", "ad_personalization": "DENIED"},
                    "timestamp_micros": int(datetime.fromisoformat(event["createdAt"]).astimezone(UTC).timestamp() * 1_000_000),
                    "events": [{"name": "purchase", "params": {
                        "transaction_id": event["id"], "currency": "USD", "value": value, "billing_reason": event["reason"],
                        "items": [{"item_id": event["plan"], "item_name": event["plan"].capitalize(), "quantity": 1, "price": value}],
                    }}],
                }, timeout=8)
                response.raise_for_status()
                record_delivery(store, uid, document, event, status="sent", attempts=attempts, clientId=None)
            except requests.RequestException:
                record_delivery(store, uid, document, event, attempts=attempts)
                log.warning("analytics invoice delivery will be retried")
