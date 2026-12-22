"""Daily safety limits and reserved, settled subscription transcription allowances."""
import os
import time

from fastapi import HTTPException

from .store import user_path

FREE_MS = 30 * 60_000
CREATOR_MS = 600 * 60_000
STUDIO_MS = 2_000 * 60_000
CREATOR_PRICE_CENTS = 1900
STUDIO_PRICE_CENTS = 4900
PLAN_ALLOWANCES = {"free": FREE_MS, "creator": CREATOR_MS, "studio": STUDIO_MS}
PAID_PLAN_PRICES = {"creator": CREATOR_PRICE_CENTS, "studio": STUDIO_PRICE_CENTS}


def billing_enabled():
    return os.getenv("EDIT_EAR_BILLING_ENABLED", "0") == "1"


def billing_path(uid):
    return f"{user_path(uid)}/billing/state"


def ledger_path(uid, day):
    return f"{user_path(uid)}/usage/{day}"


def allowance_path(uid, bucket):
    return f"{user_path(uid)}/allowances/{bucket}"


def allowance(transaction, uid, at=None):
    state = transaction.get(billing_path(uid)) or {}
    at = time.time() if at is None else at
    start, end = state.get("periodStart"), state.get("periodEnd")
    paid = (
        state.get("status") == "active"
        and state.get("paid", False)
        and start is not None
        and end is not None
        and start <= at < end
    )
    plan = state.get("plan", "creator") if paid else "free"
    if plan not in PAID_PLAN_PRICES:
        plan = "free"
    bucket = f"{state['subscriptionId']}-{start}" if plan != "free" else "free"
    path = allowance_path(uid, bucket)
    usage = {"usedMs": 0, "reservedMs": 0, **(transaction.get(path) or {})}
    return state, path, usage, plan


def billing_summary(store, uid):
    if not billing_enabled():
        return {"enabled": False}

    def read(transaction):
        state, _, usage, plan = allowance(transaction, uid)
        limit = PLAN_ALLOWANCES[plan]
        paid = plan != "free"
        return {
            "enabled": True,
            "plan": plan,
            "status": state.get("status", "none"),
            "limitMinutes": limit / 60_000,
            "usedMinutes": round(usage["usedMs"] / 60_000, 2),
            "reservedMinutes": round(usage["reservedMs"] / 60_000, 2),
            "remainingMinutes": round(
                max(0, limit - usage["usedMs"] - usage["reservedMs"]) / 60_000, 2
            ),
            "remainingMs": max(0, limit - usage["usedMs"] - usage["reservedMs"]),
            "periodEnd": state.get("periodEnd") if paid else None,
            "cancelAtPeriodEnd": bool(state.get("cancelAtPeriodEnd"))
            if paid
            else False,
            "hasCustomer": bool(state.get("customerId")),
        }

    return store.transact(read)


def reserve_billing(transaction, uid, estimated_ms):
    """Read quota before transaction writes; return the ledger and reservation for the caller."""
    if not billing_enabled():
        return None
    _, path, usage, plan = allowance(transaction, uid)
    limit = PLAN_ALLOWANCES[plan]
    if estimated_ms and usage["usedMs"] + usage["reservedMs"] + estimated_ms > limit:
        raise HTTPException(status_code=429, detail={"code": "subscription_limit"})
    return (
        path,
        {**usage, "reservedMs": usage["reservedMs"] + estimated_ms},
        {
            "bucket": path.rsplit("/", 1)[1],
            "reservedMs": estimated_ms,
            "processedMs": 0,
        },
    )


def apply_billing_reservation(transaction, row, allocation):
    if allocation is not None:
        path, ledger, reservation = allocation
        row["quotaReservation"]["billing"] = reservation
        transaction.set(path, ledger)


def settle(transaction, uid, row):
    """Settle a reservation once. Invoke after all other transaction reads."""
    reservation = row.get("quotaReservation")
    if not reservation or not reservation["active"]:
        return
    path = ledger_path(uid, reservation["day"])
    ledger = transaction.get(path) or {"comparisons": 0, "reservedMinutes": 0}
    billing = reservation.get("billing")
    if billing:
        usage_path = allowance_path(uid, billing["bucket"])
        usage = transaction.get(usage_path) or {"usedMs": 0, "reservedMs": 0}
        used_ms = max(0, billing.get("processedMs", 0))
        transaction.set(
            usage_path,
            {
                "usedMs": usage["usedMs"] + used_ms,
                "reservedMs": max(0, usage["reservedMs"] - billing["reservedMs"]),
            },
        )
        billing["settledMs"] = used_ms
    minutes = round(max(0.0, reservation.get("processedMinutes", 0)), 2)
    ledger["reservedMinutes"] = round(
        max(0.0, ledger.get("reservedMinutes", 0) - reservation["minutes"] + minutes), 2
    )
    row["quotaReservation"] = {
        **reservation,
        "active": False,
        "settledMinutes": minutes,
    }
    transaction.set(path, ledger)
