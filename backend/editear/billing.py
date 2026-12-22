"""Stripe-hosted subscription checkout and authoritative entitlement reconciliation."""
import os
import re
from uuid import uuid4

from fastapi import HTTPException
import stripe

from .quota import PAID_PLAN_PRICES, billing_enabled, billing_path, billing_summary
from .settings import MODE, API_ORIGINS
from .store import user_path

SUBSCRIPTION_STATES = {
    "active",
    "trialing",
    "incomplete",
    "past_due",
    "unpaid",
    "paused",
}
SUBSCRIPTION_EVENTS = {
    "customer.subscription.created",
    "customer.subscription.updated",
    "customer.subscription.deleted",
}
CHECKOUT_EVENTS = {
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
}
INVOICE_EVENTS = {"invoice.paid", "invoice.payment_failed"}


def error(status, code):
    raise HTTPException(status_code=status, detail={"code": code})


def stripe_dict(value):
    return value.to_dict() if isinstance(value, stripe.StripeObject) else value


def stripe_id(value):
    return value.get("id") if isinstance(value, dict) else value


def event_path(event_id):
    return f"stripeEvents/{event_id}"


class BillingService:
    def __init__(self, store, client=None):
        self.store = store
        self._client = client
        self.key = os.getenv("STRIPE_API_KEY", "")
        self.prices = {
            plan: os.getenv(f"STRIPE_{plan.upper()}_PRICE_ID", "")
            for plan in PAID_PLAN_PRICES
        }
        self.portal_config = os.getenv("STRIPE_PORTAL_CONFIGURATION_ID", "")
        self.webhook_secret = os.getenv("STRIPE_WEBHOOK_SECRET", "")
        self.origin = os.getenv(
            "EDIT_EAR_BILLING_ORIGIN", next(iter(API_ORIGINS), "")
        ).rstrip("/")

    @property
    def configured(self):
        return bool(
            billing_enabled()
            and self.key
            and all(self.prices.values())
            and len(set(self.prices.values())) == len(self.prices)
            and self.portal_config
            and self.webhook_secret
            and self.origin in API_ORIGINS
            and (MODE != "local" or self.testmode)
            and self.key.startswith(("sk_test_", "rk_test_", "sk_live_", "rk_live_"))
            and (
                os.getenv("EDIT_EAR_BILLING_EXPECT_LIVE") is None
                or (os.getenv("EDIT_EAR_BILLING_EXPECT_LIVE") == "1") != self.testmode
            )
        )

    @property
    def testmode(self):
        return self.key.startswith(("sk_test_", "rk_test_"))

    @property
    def client(self):
        if not self.configured:
            error(503, "billing_unconfigured")
        if self._client is None:
            self._client = stripe.StripeClient(self.key, max_network_retries=2)
        return self._client

    def status(self, uid):
        result = billing_summary(self.store, uid)
        return {**result, "configured": self.configured}

    def state(self, uid):
        return self.store.get(billing_path(uid)) or {}

    def ensure_customer(self, uid):
        path = billing_path(uid)

        def reserve(tx):
            if (tx.get(user_path(uid)) or {}).get("deleting"):
                error(409, "account_deleting")
            state = tx.get(path) or {}
            if not state.get("customerRequestId"):
                state["customerRequestId"] = uuid4().hex
                tx.set(path, state)
            return state

        state = self.store.transact(reserve)
        if state.get("customerId"):
            return state["customerId"]
        customer = self.client.v1.customers.create(
            {"metadata": {"editear_uid": uid}},
            options={
                "idempotency_key": f"editear-customer-{state['customerRequestId']}"
            },
        )

        def attach(tx):
            if (tx.get(user_path(uid)) or {}).get("deleting"):
                error(409, "account_deleting")
            current = tx.get(path) or {}
            if current.get("customerId") not in (None, customer["id"]):
                error(409, "billing_conflict")
            tx.set(path, {**current, "customerId": customer["id"]})

        self.store.transact(attach)
        return customer["id"]

    def close_account(self, uid):
        """Expire an outstanding checkout and delete its customer, canceling subscriptions."""
        state = self.state(uid)
        customer = state.get("customerId")
        request_id = state.get("customerRequestId")
        if not customer and request_id:
            created = self.client.v1.customers.create(
                {"metadata": {"editear_uid": uid}},
                options={"idempotency_key": f"editear-customer-{request_id}"},
            )
            customer = created["id"]
        if not customer:
            return
        checkout = state.get("checkout") or {}
        try:
            if checkout.get("key") and not checkout.get("closed"):
                session = self.checkout_session(uid, checkout)
                if session.get("status") == "open":
                    try:
                        self.client.v1.checkout.sessions.expire(session["id"])
                    except stripe.InvalidRequestError:
                        # A concurrent completion/expiration may race the cleanup.
                        if self.client.v1.checkout.sessions.retrieve(session["id"])["status"] == "open":
                            raise
        except stripe.InvalidRequestError as exc:
            if exc.code != "resource_missing":
                raise
        try:
            self.client.v1.customers.delete(customer)
        except stripe.InvalidRequestError as exc:
            if exc.code != "resource_missing":
                raise

    def validate_price(self, plan):
        price = stripe_dict(self.client.v1.prices.retrieve(self.prices[plan]))
        recurring = price.get("recurring") or {}
        if not (
            price.get("active")
            and price.get("currency") == "usd"
            and price.get("unit_amount") == PAID_PLAN_PRICES[plan]
            and recurring.get("interval") == "month"
            and recurring.get("interval_count") == 1
            and bool(price.get("livemode")) != self.testmode
        ):
            error(503, "billing_unconfigured")

    def checkout(self, uid, plan="creator"):
        self.validate_price(plan)
        customer = self.ensure_customer(uid)
        path = billing_path(uid)
        # Refresh the known subscription before allowing another Checkout Session.
        self.sync(uid)

        def reserve(tx):
            if (tx.get(user_path(uid)) or {}).get("deleting"):
                error(409, "account_deleting")
            state = tx.get(path) or {}
            if state.get("status") in SUBSCRIPTION_STATES:
                error(409, "subscription_exists")
            checkout = state.get("checkout") or {}
            if checkout.get("key") and not checkout.get("closed"):
                return checkout
            key = uuid4().hex
            metadata = {"editear_uid": uid, "editear_checkout": key}
            params = {
                "customer": customer,
                "mode": "subscription",
                "ui_mode": "hosted_page",
                "origin_context": "web",
                "integration_identifier": "hosted_web_0001",
                "managed_payments": {"enabled": False},
                "adaptive_pricing": {"enabled": False},
                "automatic_tax": {
                    "enabled": os.getenv("STRIPE_AUTOMATIC_TAX", "0") == "1"
                },
                "line_items": [{"price": self.prices[plan], "quantity": 1}],
                "client_reference_id": uid,
                "metadata": metadata,
                "subscription_data": {
                    "metadata": metadata,
                    "billing_mode": {"type": "flexible"},
                },
                "success_url": f"{self.origin}/workspace?billing=success",
                "cancel_url": f"{self.origin}/workspace?billing=cancel",
            }
            if os.getenv("STRIPE_REQUIRE_TERMS", "0") == "1":
                params["consent_collection"] = {"terms_of_service": "required"}
            checkout = {"key": key, "params": params, "closed": False}
            tx.set(path, {**state, "checkout": checkout})
            return checkout

        # Resolve a previous operation before replacing it. Stripe guarantees that an
        # expired Session cannot complete, so two plans cannot be purchased in parallel.
        for _ in range(3):
            checkout = self.store.transact(reserve)
            session = self.checkout_session(uid, checkout)
            if session.get("status") == "complete":
                self.sync(uid)
                error(409, "subscription_exists")
            if session.get("status") == "open":
                previous_price = checkout["params"]["line_items"][0]["price"]
                if (
                    previous_price == self.prices[plan]
                    and session.get("url")
                    and checkout["params"].get("adaptive_pricing", {}).get("enabled")
                    is False
                ):
                    if (self.store.get(user_path(uid)) or {}).get("deleting"):
                        error(409, "account_deleting")
                    return {"url": session["url"]}
                try:
                    session = stripe_dict(
                        self.client.v1.checkout.sessions.expire(session["id"])
                    )
                except stripe.InvalidRequestError:
                    session = stripe_dict(
                        self.client.v1.checkout.sessions.retrieve(session["id"])
                    )
                if session.get("status") == "complete":
                    self.sync(uid)
                    error(409, "subscription_exists")
                if session.get("status") != "expired":
                    error(409, "billing_conflict")
            elif session.get("status") != "expired":
                error(409, "billing_conflict")
            self.close_checkout(uid, checkout["key"])
        error(409, "billing_conflict")

    def close_checkout(self, uid, key, require_unattached=False):
        path = billing_path(uid)

        def close(tx):
            state = tx.get(path) or {}
            current = state.get("checkout") or {}
            if current.get("key") == key and (
                not require_unattached or not current.get("sessionId")
            ):
                tx.set(path, {**state, "checkout": {**current, "closed": True}})

        self.store.transact(close)

    def checkout_session(self, uid, checkout):
        if checkout.get("sessionId"):
            return stripe_dict(
                self.client.v1.checkout.sessions.retrieve(checkout["sessionId"])
            )
        path = billing_path(uid)
        try:
            session = stripe_dict(
                self.client.v1.checkout.sessions.create(
                    checkout["params"],
                    options={"idempotency_key": f"editear-checkout-{checkout['key']}"},
                )
            )
        except stripe.InvalidRequestError:
            self.close_checkout(uid, checkout["key"], require_unattached=True)
            raise

        def attach(tx):
            state = tx.get(path) or {}
            current = state.get("checkout") or {}
            if current.get("key") != checkout["key"]:
                error(409, "billing_conflict")
            if current.get("sessionId") not in (None, session["id"]):
                error(409, "billing_conflict")
            tx.set(path, {**state, "checkout": {**current, "sessionId": session["id"]}})

        self.store.transact(attach)
        return session

    def portal(self, uid, plan=None):
        state = self.state(uid)
        if not state.get("customerId"):
            error(409, "subscription_required")
        params = {
            "customer": state["customerId"],
            "configuration": self.portal_config,
            "return_url": f"{self.origin}/workspace?billing=1",
        }
        if plan:
            self.validate_price(plan)
            summary = self.sync(uid)
            state = self.state(uid)
            if (
                summary.get("plan") in PAID_PLAN_PRICES
                and summary["plan"] != plan
                and not summary["cancelAtPeriodEnd"]
                and state.get("subscriptionItemId")
            ):
                params["flow_data"] = {
                    "type": "subscription_update_confirm",
                    "subscription_update_confirm": {
                        "subscription": state["subscriptionId"],
                        "items": [
                            {
                                "id": state["subscriptionItemId"],
                                "price": self.prices[plan],
                                "quantity": 1,
                            }
                        ],
                    },
                    "after_completion": {
                        "type": "redirect",
                        "redirect": {"return_url": params["return_url"]},
                    },
                }
        session = self.client.v1.billing_portal.sessions.create(params)
        return {"url": session["url"]}

    def sync(self, uid):
        state = self.state(uid)
        checkout = state.get("checkout") or {}
        if checkout.get("sessionId") and not checkout.get("closed"):
            session = stripe_dict(
                self.client.v1.checkout.sessions.retrieve(checkout["sessionId"])
            )
            if session.get("status") == "complete" and session.get("subscription"):
                self.sync_subscription(
                    uid, stripe_id(session["subscription"]), session=session
                )
                return self.status(uid)
        if state.get("subscriptionId"):
            self.sync_subscription(uid, state["subscriptionId"])
        return self.status(uid)

    def sync_subscription(self, uid, subscription_id, event_id=None, session=None, paid_invoice=None):
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", uid):
            error(409, "billing_conflict")
        path = billing_path(uid)

        def begin(tx):
            if event_id and tx.get(event_path(event_id)):
                return None
            if (tx.get(user_path(uid)) or {}).get("deleting"):
                if event_id:
                    tx.set(event_path(event_id), {"ignored": True})
                return None
            state = tx.get(path) or {}
            if not state.get("customerId"):
                if event_id:
                    tx.set(event_path(event_id), {"uid": uid, "ignored": True})
                    return None
                error(409, "billing_conflict")
            sequence = state.get("syncSequence", 0) + 1
            tx.set(path, {**state, "syncSequence": sequence})
            return sequence

        sequence = self.store.transact(begin)
        if sequence is None:
            return
        subscription = stripe_dict(
            self.client.v1.subscriptions.retrieve(
                subscription_id, {"expand": ["latest_invoice"]}
            )
        )
        metadata = subscription.get("metadata") or {}
        customer = stripe_id(subscription.get("customer"))
        items = subscription["items"]["data"]
        plan = next(
            (
                name
                for name, price in self.prices.items()
                if len(items) == 1 and stripe_id(items[0]["price"]) == price
            ),
            None,
        )
        if (
            plan is None
            or items[0].get("quantity") != 1
            or metadata.get("editear_uid") != uid
            or bool(subscription.get("livemode")) == self.testmode
        ):
            error(409, "billing_conflict")
        item = items[0]
        start = item.get(
            "current_period_start", subscription.get("current_period_start")
        )
        end = item.get("current_period_end", subscription.get("current_period_end"))
        if not isinstance(start, int) or not isinstance(end, int) or end <= start:
            error(409, "billing_conflict")
        invoice = subscription.get("latest_invoice") or {}
        paid = bool(hasattr(invoice, "get") and invoice.get("status") == "paid")
        checkout_key = metadata.get("editear_checkout")
        if session is not None:
            if (
                stripe_id(session.get("customer")) != customer
                or stripe_id(session.get("subscription")) != subscription_id
                or session.get("client_reference_id") != uid
                or (session.get("metadata") or {}).get("editear_checkout")
                != checkout_key
            ):
                error(409, "billing_conflict")

        def apply(tx):
            previous_event = tx.get(event_path(event_id)) if event_id else None
            if (tx.get(user_path(uid)) or {}).get("deleting"):
                if event_id and not previous_event:
                    tx.set(event_path(event_id), {"ignored": True})
                return
            state = tx.get(path) or {}
            if previous_event:
                return
            if state.get("customerId") != customer:
                error(409, "billing_conflict")
            current = state.get("checkout") or {}
            known = state.get("subscriptionId") == subscription_id
            expected = bool(checkout_key and current.get("key") == checkout_key)
            # An old subscription event must never overwrite a newer subscription.
            if (not known and not expected) or (session is not None and not expected):
                if event_id:
                    tx.set(event_path(event_id), {"uid": uid, "ignored": True})
                return
            if sequence <= state.get("appliedSyncSequence", 0):
                from .analytics import prepare_paid_invoice
                analytics_event = prepare_paid_invoice(tx, uid, plan, paid_invoice)
                if analytics_event:
                    tx.set(*analytics_event)
                if event_id:
                    tx.set(event_path(event_id), {"uid": uid, "ignored": True})
                return
            if session is not None and current.get("sessionId") not in (
                None,
                session["id"],
            ):
                error(409, "billing_conflict")
            if expected:
                current = {**current, "closed": True}
                if session is not None:
                    current["sessionId"] = session["id"]
            status = subscription["status"]
            # A price change within a paid cycle shares the same quota ledger.
            same_period = known and state.get("periodEnd") == end
            previous_plan = state.get("plan", "creator")
            still_paid = (
                same_period
                and previous_plan == plan
                and state.get("paid")
                and bool(subscription.get("pending_update"))
            )
            update = {
                **state,
                "subscriptionId": subscription_id,
                "subscriptionItemId": item.get("id"),
                "status": status,
                "paid": paid or bool(still_paid),
                "plan": plan,
                "periodStart": state.get("periodStart", start)
                if same_period
                else start,
                "periodEnd": end,
                "cancelAtPeriodEnd": bool(
                    subscription.get("cancel_at_period_end")
                    or subscription.get("cancel_at")
                ),
                "checkout": current,
                "appliedSyncSequence": sequence,
            }
            from .analytics import prepare_paid_invoice
            analytics_event = prepare_paid_invoice(tx, uid, plan, paid_invoice)
            tx.set(path, update)
            if analytics_event:
                tx.set(*analytics_event)
            if event_id:
                tx.set(
                    event_path(event_id),
                    {"uid": uid, "subscriptionId": subscription_id},
                )

        self.store.transact(apply)

    def webhook(self, payload, signature):
        if not self.configured:
            error(503, "billing_unconfigured")
        try:
            event = stripe_dict(
                stripe.Webhook.construct_event(payload, signature, self.webhook_secret)
            )
        except (ValueError, stripe.SignatureVerificationError):
            error(400, "invalid_webhook")
        if bool(event["livemode"]) == self.testmode:
            error(400, "invalid_webhook")
        event_id, event_type = event["id"], event["type"]
        if self.store.get(event_path(event_id)):
            return {"received": True}
        obj = event["data"]["object"]
        if event_type in CHECKOUT_EVENTS:
            session = stripe_dict(self.client.v1.checkout.sessions.retrieve(obj["id"]))
            uid = (session.get("metadata") or {}).get("editear_uid")
            if uid and session.get("subscription"):
                self.sync_subscription(
                    uid, stripe_id(session["subscription"]), event_id, session
                )
        elif event_type in SUBSCRIPTION_EVENTS or event_type in INVOICE_EVENTS:
            if event_type in SUBSCRIPTION_EVENTS:
                sub_id = obj["id"]
                uid = (obj.get("metadata") or {}).get("editear_uid")
            else:
                details = (obj.get("parent") or {}).get("subscription_details") or {}
                sub_id = stripe_id(
                    details.get("subscription") or obj.get("subscription")
                )
                uid = (details.get("metadata") or {}).get("editear_uid")
            if sub_id and not uid:
                subscription = stripe_dict(
                    self.client.v1.subscriptions.retrieve(sub_id)
                )
                uid = (subscription.get("metadata") or {}).get("editear_uid")
            if sub_id and uid:
                self.sync_subscription(uid, sub_id, event_id, paid_invoice=obj if event_type == "invoice.paid" else None)
        return {"received": True}
