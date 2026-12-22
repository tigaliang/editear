"""Authenticated Cloud Tasks delivery and Cloud Run Job dispatch/recovery."""
import hashlib
import json
import os
from datetime import UTC, datetime, timedelta
from functools import partial

from cachecontrol import CacheControl
from fastapi import APIRouter, Depends, Header, HTTPException
from google.auth.exceptions import GoogleAuthError, TransportError
from google.auth.transport.requests import Request
from google.oauth2 import id_token
from pydantic import BaseModel, Field
from requests import Session

from .settings import MODE
from .cleanup import recover_cleanup
from .quota import settle
from .slots import SLOT_PATH, slot_key
from .contracts import Id
from .store import adapters, comparison_path, now, user_path
from .worker import pending

certificate_request = partial(Request(session=CacheControl(Session())), timeout=10)


def require_task_identity(authorization: str = Header(default="")):
    if MODE != "cloud":
        raise HTTPException(404, "not_found")
    audience = os.getenv("EDIT_EAR_API_URL", "").rstrip("/")
    subject = os.getenv("EDIT_EAR_INVOKER_SUB", "")
    if not audience or not subject:
        raise HTTPException(503, "dispatch_unconfigured")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or token.count(".") != 2:
        raise HTTPException(401, "auth_required")
    try:
        claims = id_token.verify_oauth2_token(token, certificate_request, audience)
    except TransportError:
        raise HTTPException(503, "auth_unavailable") from None
    except (ValueError, GoogleAuthError):
        raise HTTPException(401, "auth_required") from None
    # A service account's numeric subject remains stable and identifies the caller
    # independently of optional email claims in the Google-signed token.
    if claims.get("sub") != subject:
        raise HTTPException(403, "account_unavailable")


router = APIRouter(
    prefix="/internal",
    dependencies=[Depends(require_task_identity)],
    include_in_schema=False,
)


class Task(BaseModel):
    uid: str = Field(pattern=r"^[A-Za-z0-9_-]{1,128}$")
    comparisonId: Id
    attemptId: Id


def enqueue_comparison(uid, row):
    from google.api_core.exceptions import AlreadyExists
    from google.cloud import tasks_v2

    client = tasks_v2.CloudTasksClient()
    queue = client.queue_path(
        os.environ["GOOGLE_CLOUD_PROJECT"],
        os.environ["EDIT_EAR_REGION"],
        os.environ["EDIT_EAR_QUEUE"],
    )
    name = hashlib.sha256(f"{uid}:{row['id']}:{row['attemptId']}".encode()).hexdigest()
    api_url = os.environ["EDIT_EAR_API_URL"].rstrip("/")
    task = {
        "name": f"{queue}/tasks/{name}",
        "http_request": {
            "http_method": tasks_v2.HttpMethod.POST,
            "url": api_url + "/internal/dispatch",
            "headers": {"Content-Type": "application/json"},
            "body": json.dumps(
                {"uid": uid, "comparisonId": row["id"], "attemptId": row["attemptId"]}
            ).encode(),
            "oidc_token": {
                "service_account_email": os.environ["EDIT_EAR_TASKS_EMAIL"],
                "audience": api_url,
            },
        },
    }
    try:
        client.create_task(parent=queue, task=task)
    except AlreadyExists:
        pass


def dispatch(store, task: Task):
    from google.cloud import run_v2

    path = comparison_path(task.uid, task.comparisonId)
    key = slot_key(task.uid, task.comparisonId, task.attemptId)

    def reserve(transaction):
        if (transaction.get(user_path(task.uid)) or {}).get("deleting"):
            return False
        row = transaction.get(path)
        if (
            not row
            or row["attemptId"] != task.attemptId
            or row["processingStatus"] not in {"queued", "running"}
        ):
            return False
        if row["processingStatus"] == "running" and row.get("leaseExpiresAt", "") > now():
            return False
        if row.get("dispatchUntil", "") > now():
            return False
        if row.get("dispatchCount", 0) >= 5:
            row.update(
                processingStatus="failed", stage="failed", error="analysis_failed", finishedAt=now()
            )
            settle(transaction, task.uid, row)
            transaction.set(path, row)
            return False
        document = transaction.get(SLOT_PATH) or {"slots": {}}
        slots = {
            name: slot for name, slot in document["slots"].items() if slot["expiresAt"] > now()
        }
        if key not in slots and len(slots) >= int(os.getenv("EDIT_EAR_MAX_GLOBAL_JOBS", "6")):
            return False
        slots[key] = {"expiresAt": (datetime.now(UTC) + timedelta(minutes=65)).isoformat()}
        transaction.set(SLOT_PATH, {"slots": slots})
        row.update(
            dispatchCount=row.get("dispatchCount", 0) + 1,
            dispatchUntil=(datetime.now(UTC) + timedelta(minutes=5)).isoformat(),
        )
        transaction.set(path, row)
        return True

    if not store.transact(reserve):
        return
    client = run_v2.JobsClient()
    job = os.environ["EDIT_EAR_JOB"]
    overrides = {
        "container_overrides": [
            {
                "name": "worker",
                "env": [
                    {"name": "COMPARISON_UID", "value": task.uid},
                    {"name": "COMPARISON_ID", "value": task.comparisonId},
                    {"name": "ATTEMPT_ID", "value": task.attemptId},
                ],
            }
        ]
    }
    operation = client.run_job(request={"name": job, "overrides": overrides})
    operation_name = operation.operation.name
    execution_name = getattr(operation.metadata, "name", None)

    def record(transaction):
        row = transaction.get(path)
        if row and row["attemptId"] == task.attemptId:
            row.update(operationName=operation_name, executionName=execution_name)
            transaction.set(path, row)

    store.transact(record)


@router.post("/dispatch")
def handle(task: Task):
    store, _ = adapters()
    dispatch(store, task)
    return {"status": "accepted"}


def expire_media(store, objects):
    recover_cleanup(store, objects)


def cancel_executions(store):
    from google.api_core.exceptions import FailedPrecondition, NotFound
    from google.cloud import run_v2

    client = run_v2.ExecutionsClient()
    for user in store.list("users"):
        uid = user["id"]
        for row in store.list(f"{user_path(uid)}/comparisons"):
            if (
                row["processingStatus"] != "canceled"
                or not row.get("executionName")
                or row.get("executionCancelRecorded")
            ):
                continue
            try:
                client.cancel_execution(name=row["executionName"])
            except (FailedPrecondition, NotFound):
                pass
            except Exception:
                continue
            path = comparison_path(uid, row["id"])

            def record(transaction):
                current = transaction.get(path)
                if (
                    current
                    and current.get("executionName") == row["executionName"]
                    and current["processingStatus"] == "canceled"
                ):
                    transaction.set(path, {**current, "executionCancelRecorded": True})

            store.transact(record)


@router.post("/recover")
def recover():
    store, objects = adapters()
    for uid, row in pending(store):
        try:
            dispatch(store, Task(uid=uid, comparisonId=row["id"], attemptId=row["attemptId"]))
        except Exception:
            import logging

            logging.getLogger(__name__).warning("comparison dispatch will be retried")
    cancel_executions(store)
    expire_media(store, objects)
    from .analytics import flush_analytics
    flush_analytics(store)
    return {"status": "recovered"}
