"""Global Cloud Run execution reservations."""
import hashlib

SLOT_PATH = "system/dispatchSlots"


def slot_key(uid, comparison_id, attempt):
    return hashlib.sha256(f"{uid}:{comparison_id}:{attempt}".encode()).hexdigest()


def release_slot(store, uid, comparison_id, attempt):
    key = slot_key(uid, comparison_id, attempt)

    def release(transaction):
        document = transaction.get(SLOT_PATH)
        if document and key in document.get("slots", {}):
            slots = document["slots"]
            del slots[key]
            transaction.set(SLOT_PATH, {"slots": slots})

    store.transact(release)
