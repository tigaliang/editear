import hashlib
import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from editear import api, store


@pytest.mark.parametrize("metadata", ["local", "firestore"])
def test_public_waitlist_records_eligibility_once(metadata, monkeypatch, tmp_path):
    if metadata == "firestore":
        if not os.getenv("FIRESTORE_EMULATOR_HOST"):
            pytest.skip("Firestore emulator is not running")
        monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "demo-editear")
        db = store.FirestoreStore()
    else:
        monkeypatch.setattr(store, "DATA", tmp_path)
        db = store.LocalStore()
    monkeypatch.setattr(api, "store", db)
    monkeypatch.setattr(api, "MODE", "local")
    monkeypatch.setattr(api, "API_ORIGINS", ["http://localhost:3000"])
    client = TestClient(api.app)
    email = f"waitlist-{uuid4().hex}+early@example.com"
    path = f"desktopWaitlist/{hashlib.sha256(email.encode()).hexdigest()}"

    try:
        response = client.post("/v1/desktop-waitlist", json={"email": email, "locale": "zh"})
        assert response.status_code == 200
        assert response.json() == {"status": "joined"}
        record = db.get(path)
        assert record["email"] == email
        assert record["locale"] == "zh"
        assert record["createdAt"]
        assert record["consentVersion"] == "desktop-waitlist-v1"
        assert record["launchOfferEligible"] is True

        duplicate = client.post(
            "/v1/desktop-waitlist", json={"email": f" {email.upper()} ", "locale": "en"}
        )
        assert duplicate.json() == response.json()
        assert db.get(path) == record
        assert client.get("/v1/desktop-waitlist").status_code == 405

        for invalid in ["invalid", "broken@example", "a..b@example.com", "a@-example.com"]:
            response = client.post("/v1/desktop-waitlist", json={"email": invalid, "locale": "en"})
            assert response.status_code == 422
        response = client.post("/v1/desktop-waitlist", json={"email": email, "locale": "fr"})
        assert response.status_code == 422
        response = client.post(
            "/v1/desktop-waitlist",
            json={"email": email, "locale": "en"},
            headers={"origin": "https://unknown.example"},
        )
        assert response.status_code == 403
    finally:
        db.transact(lambda transaction: transaction.delete(path))
