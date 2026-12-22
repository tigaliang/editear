from datetime import UTC, datetime, timedelta
from unittest.mock import Mock

import pytest
from fastapi import HTTPException
from firebase_admin import auth

from editear import account, analytics, api, store
from editear.billing import BillingService
from editear.quota import billing_path


@pytest.fixture
def personal_store(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "DATA", tmp_path)
    monkeypatch.setenv("EDIT_EAR_BILLING_ENABLED", "0")
    return store.LocalStore(), store.LocalObjects()


def test_acceptance_version_and_analytics_consent(personal_store):
    db, _ = personal_store
    uid = "account-privacy"
    assert not account.account_status(db, uid)["termsAccepted"]
    with pytest.raises(HTTPException) as error:
        account.accept_terms(db, uid, "old-version")
    assert error.value.detail["code"] == "terms_version_changed"
    account.save_analytics_consent(db, uid, "granted", "123.456")
    assert account.accept_terms(db, uid, account.TERMS_VERSION)["termsAccepted"]
    row = db.get(store.user_path(uid))
    assert row["analytics"]["clientId"] == "123.456"
    assert row["termsAcceptedAt"]
    account.save_analytics_consent(db, uid, "denied", None)
    assert db.get(store.user_path(uid))["analytics"]["clientId"] is None


def test_account_export_cleanup_and_retry_preserve_other_users(personal_store, monkeypatch):
    db, objects = personal_store
    uid, other = "account-to-delete", "other-owner"
    account.accept_terms(db, uid, account.TERMS_VERSION)
    account.accept_terms(db, other, account.TERMS_VERSION)
    ep = "e" * 32
    version = "v" * 32
    db.set(store.episode_path(uid, ep), {"id": ep, "name": "Private episode", "createdAt": store.now()})
    db.set(store.version_path(uid, ep, version), {"id": version, "fileName": "audio.wav", "uploadStatus": "ready", "mediaStatus": "available", "expiresAt": store.now(), "createdAt": store.now()})
    db.set(store.episode_path(other, ep), {"id": ep, "name": "Other episode", "createdAt": store.now()})
    objects.put_json(f"{uid}/private.json", {"private": True})
    objects.put_json(f"{other}/private.json", {"other": True})
    exported = account.export_records(db, objects, uid, "example@example.invalid")
    assert exported["episodes"][0]["name"] == "Private episode"
    assert "Other episode" not in str(exported)
    monkeypatch.setattr(BillingService, "close_account", Mock(side_effect=[RuntimeError("temporary Stripe error"), None]))
    delete_auth = Mock()
    monkeypatch.setattr(auth, "delete_user", delete_auth)
    account.begin_delete(db, uid)
    assert account.account_status(db, uid)["deleting"]
    assert not account.finish_account_deletion(db, objects, uid)
    assert not delete_auth.called
    assert account.finish_account_deletion(db, objects, uid)
    assert delete_auth.call_args.args == (uid,)
    assert not db.list(f"{store.user_path(uid)}/episodes")
    assert not objects.exists(f"{uid}/private.json")
    assert db.get(store.episode_path(other, ep))["name"] == "Other episode"
    assert objects.exists(f"{other}/private.json")
    # Catch a late worker artifact without retaining the account data.
    objects.put_json(f"{uid}/late.json", {"late": True})
    row = db.get(store.user_path(uid))
    db.set(store.user_path(uid), {**row, "deleteRecheckAt": (datetime.now(UTC) - timedelta(seconds=10)).isoformat()})
    account.recover_account_deletion(db, objects, db.get(store.user_path(uid)))
    assert db.get(store.user_path(uid)) is None
    assert not objects.exists(f"{uid}/late.json")


def test_terms_gate_and_deleted_account(personal_store, monkeypatch):
    db, _ = personal_store
    uid = "consent-owner"
    monkeypatch.setattr(api, "store", db)
    monkeypatch.setattr(api, "verified_identity", lambda *args: {"uid": uid})
    with pytest.raises(HTTPException) as err:
        api.current_user(None, "Bearer test")
    assert err.value.detail["code"] == "terms_required"
    account.accept_terms(db, uid, account.TERMS_VERSION)
    assert api.current_user(None, "Bearer test") == uid
    account.begin_delete(db, uid)
    with pytest.raises(HTTPException) as err:
        api.current_user(None, "Bearer test")
    assert err.value.detail["code"] == "account_deleting"


def test_purchase_analytics_deduplicates_and_respects_consent(personal_store, monkeypatch):
    db, _ = personal_store
    uid = "GA-user"
    monkeypatch.setattr(analytics, "configured", lambda: True)
    monkeypatch.setenv("GA_MEASUREMENT_ID", "G-TEST")
    monkeypatch.setenv("GA_API_SECRET", "test-secret")
    invoice = {"id": "in_sample123", "amount_paid": 1900, "currency": "usd", "billing_reason": "subscription_create"}
    assert db.transact(lambda tx: analytics.prepare_paid_invoice(tx, uid, "creator", invoice)) is None
    account.save_analytics_consent(db, uid, "granted", "123.456")
    def queue(tx):
        event = analytics.prepare_paid_invoice(tx, uid, "creator", invoice)
        if event:
            tx.set(*event)
        return event
    event = db.transact(queue)
    assert event and db.transact(queue) is None
    response = Mock(); response.raise_for_status.return_value = None
    send = Mock(return_value=response)
    monkeypatch.setattr(analytics.requests, "post", send)
    account.save_analytics_consent(db, uid, "denied", None)
    analytics.flush_analytics(db)
    send.assert_not_called()
    assert db.get(event[0])["status"] == "discarded"
    invoice["id"] = "in_sample456"
    account.save_analytics_consent(db, uid, "granted", "123.456")
    sent = db.transact(queue)
    analytics.flush_analytics(db)
    analytics.flush_analytics(db)
    assert send.call_count == 1
    data = send.call_args.kwargs["json"]
    assert data["events"][0]["params"]["transaction_id"] == "in_sample456"
    assert data["events"][0]["params"]["value"] == 19
    assert db.get(sent[0])["status"] == "sent"
