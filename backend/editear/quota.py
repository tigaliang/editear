"""Minute reservations and idempotent settlement of completed analysis assets."""
from .store import user_path


def ledger_path(uid, day):
    return f"{user_path(uid)}/usage/{day}"


def settle(transaction, uid, row):
    """Settle a reservation once. Invoke after all other transaction reads."""
    reservation = row.get("quotaReservation")
    if not reservation or not reservation["active"]:
        return
    path = ledger_path(uid, reservation["day"])
    ledger = transaction.get(path) or {"comparisons": 0, "reservedMinutes": 0}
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
