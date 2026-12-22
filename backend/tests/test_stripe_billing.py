"""Subscription allowances and idempotent Stripe entitlement updates."""
import hashlib
import hmac
import json
import time
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
import stripe
from fastapi import HTTPException

from editear import quota, store
from editear.billing import BillingService, event_path


@pytest.fixture
def billing_store(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "DATA", tmp_path)
    monkeypatch.setenv("EDIT_EAR_BILLING_ENABLED", "1")
    monkeypatch.setenv("STRIPE_API_KEY", "sk_test_fixture")
    monkeypatch.setenv("STRIPE_CREATOR_PRICE_ID", "price_fixture")
    monkeypatch.setenv("STRIPE_STUDIO_PRICE_ID", "price_studio_fixture")
    monkeypatch.setenv("STRIPE_PORTAL_CONFIGURATION_ID", "bpc_fixture")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", "whsec_fixture")
    return store.LocalStore()


def reserve(store, uid, estimated_ms, processed_ms):
    row = {
        "quotaReservation": {
            "day": "2026-12-21",
            "minutes": estimated_ms / 60000,
            "active": True,
        }
    }

    def run(tx):
        allocation = quota.reserve_billing(tx, uid, estimated_ms)
        quota.apply_billing_reservation(tx, row, allocation)

    store.transact(run)
    row["quotaReservation"]["billing"]["processedMs"] = processed_ms
    return row


def test_free_and_paid_allowance_reservations_and_renewal(billing_store):
    db = billing_store
    uid = "billing-user"
    assert quota.billing_summary(db, uid)["remainingMinutes"] == 30
    row = reserve(db, uid, quota.FREE_MS, 60_000)
    assert quota.billing_summary(db, uid)["remainingMinutes"] == 0
    with pytest.raises(HTTPException) as denied:
        reserve(db, uid, 1, 0)
    assert denied.value.detail["code"] == "subscription_limit"
    cached = reserve(db, uid, 0, 0)
    db.transact(lambda tx: quota.settle(tx, uid, cached))
    db.transact(lambda tx: quota.settle(tx, uid, row))
    db.transact(lambda tx: quota.settle(tx, uid, row))
    assert quota.billing_summary(db, uid)["remainingMinutes"] == 29
    now = int(time.time())
    state = {
        "subscriptionId": "sub_fixture",
        "status": "active",
        "paid": True,
        "periodStart": now - 60,
        "periodEnd": now + 60,
        "cancelAtPeriodEnd": True,
    }
    db.set(quota.billing_path(uid), state)
    assert quota.billing_summary(db, uid)["remainingMinutes"] == 600
    assert quota.billing_summary(db, uid)["cancelAtPeriodEnd"] is True
    pending = reserve(db, uid, 120_000, 60_000)
    # A renewal creates a separate bucket. The in-flight task still settles its original reservation.
    db.set(
        quota.billing_path(uid),
        {**state, "periodStart": now - 1, "periodEnd": now + 120},
    )
    db.transact(lambda tx: quota.settle(tx, uid, pending))
    assert quota.billing_summary(db, uid)["remainingMinutes"] == 600
    db.set(quota.billing_path(uid), {**state, "status": "canceled"})
    assert quota.billing_summary(db, uid)["remainingMinutes"] == 29
    db.set(quota.billing_path(uid), {**state, "paid": False})
    assert quota.billing_summary(db, uid)["plan"] == "free"
    assert quota.billing_summary(db, "another-user")["remainingMinutes"] == 30


def test_signed_subscription_events_are_idempotent_and_authoritative(billing_store):
    uid, key = "billing-user", "operation"
    now = int(time.time())
    db = billing_store
    db.set(
        quota.billing_path(uid),
        {"customerId": "cus_fixture", "checkout": {"key": key, "closed": False}},
    )
    payload = {
        "id": "sub_fixture",
        "livemode": False,
        "status": "active",
        "customer": "cus_fixture",
        "metadata": {"editear_uid": uid, "editear_checkout": key},
        "latest_invoice": {"status": "paid"},
        "items": {
            "data": [
                {
                    "price": {"id": "price_fixture"},
                    "quantity": 1,
                    "current_period_start": now - 100,
                    "current_period_end": now + 100,
                }
            ]
        },
        "cancel_at_period_end": False,
    }
    retrieve = Mock(
        side_effect=lambda *args: stripe.Subscription.construct_from(
            payload, "sk_test_fixture"
        )
    )
    client = SimpleNamespace(
        v1=SimpleNamespace(subscriptions=SimpleNamespace(retrieve=retrieve))
    )
    service = BillingService(db, client)

    def deliver(event_id, event_type="customer.subscription.updated", signature=None):
        obj = {"id": "sub_fixture", "metadata": payload["metadata"]}
        if event_type.startswith("invoice."):
            obj = {
                "id": "in_fixture",
                "parent": {
                    "subscription_details": {
                        "subscription": "sub_fixture",
                        "metadata": payload["metadata"],
                    }
                },
            }
        data = json.dumps(
            {
                "object": "event",
                "id": event_id,
                "type": event_type,
                "livemode": False,
                "data": {"object": obj},
            }
        )
        ts = int(time.time())
        digest = hmac.new(
            b"whsec_fixture", f"{ts}.{data}".encode(), hashlib.sha256
        ).hexdigest()
        return service.webhook(data.encode(), signature or f"t={ts},v1={digest}")

    with pytest.raises(HTTPException) as invalid:
        deliver("evt_bad", signature="invalid")
    assert invalid.value.status_code == 400
    # Delayed bank payments leave the account on Free until the invoice is paid.
    payload["latest_invoice"]["status"] = "open"
    deliver("evt_pending_initial")
    assert service.status(uid)["plan"] == "free"
    payload["latest_invoice"]["status"] = "paid"
    deliver("evt_start", "invoice.paid")
    assert service.status(uid)["remainingMinutes"] == 600
    deliver("evt_start", "invoice.paid")
    assert retrieve.call_count == 2
    assert db.get(event_path("evt_start"))["uid"] == uid
    # A failed pending upgrade retains the paid old tier.
    payload["latest_invoice"]["status"] = "open"
    payload["pending_update"] = {"expires_at": now + 30}
    deliver("evt_pending")
    assert service.status(uid)["plan"] == "creator"
    payload["latest_invoice"]["status"] = "paid"
    payload.pop("pending_update")
    used = reserve(db, uid, 120_000, 120_000)
    db.transact(lambda tx: quota.settle(tx, uid, used))
    item = payload["items"]["data"][0]
    item["price"]["id"] = "price_studio_fixture"
    item["current_period_start"] = now - 50
    deliver("evt_upgrade")
    assert service.status(uid)["remainingMinutes"] == 1998
    studio_usage = reserve(db, uid, 700 * 60_000, 700 * 60_000)
    db.transact(lambda tx: quota.settle(tx, uid, studio_usage))
    # A downgrade shares the existing cycle, even when usage exceeds the new ceiling.
    item["price"]["id"] = "price_fixture"
    deliver("evt_downgrade")
    assert service.status(uid)["remainingMinutes"] == 0
    assert service.status(uid)["usedMinutes"] == 702
    with pytest.raises(HTTPException) as denied:
        reserve(db, uid, 1, 0)
    assert denied.value.detail["code"] == "subscription_limit"
    cached = reserve(db, uid, 0, 0)
    db.transact(lambda tx: quota.settle(tx, uid, cached))
    item["price"]["id"] = "price_studio_fixture"
    deliver("evt_upgrade_again")
    assert service.status(uid)["remainingMinutes"] == 1298
    payload["cancel_at_period_end"] = True
    deliver("evt_period_end")
    assert service.status(uid)["cancelAtPeriodEnd"] is True
    assert service.status(uid)["plan"] == "studio"
    payload["status"] = "canceled"
    deliver("evt_cancel", "customer.subscription.deleted")
    assert service.status(uid)["plan"] == "free"
    # The source is the latest Stripe subscription, even when old event delivery is delayed.
    deliver("evt_delayed")
    assert service.status(uid)["plan"] == "free"
