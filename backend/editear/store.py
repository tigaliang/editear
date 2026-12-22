"""Metadata and private object adapters. Local mode uses durable SQLite and files."""
import json
import os
import shutil
import sqlite3
import tempfile
from datetime import UTC, datetime, timedelta
from typing import Callable, TypeVar

from .settings import DATA, MODE

T = TypeVar("T")


class ObjectUnavailable(Exception):
    pass


def now() -> str:
    return datetime.now(UTC).isoformat()


class LocalTransaction:
    def __init__(self, db):
        self.db = db

    def get(self, path: str):
        row = self.db.execute(
            "SELECT payload FROM docs WHERE path=?", (path,)
        ).fetchone()
        return json.loads(row[0]) if row else None

    def list(self, collection: str):
        prefix = collection + "/"
        rows = self.db.execute(
            "SELECT payload FROM docs WHERE substr(path,1,?)=? AND instr(substr(path,?),'/')=0",
            (len(prefix), prefix, len(prefix) + 1),
        )
        return [json.loads(row[0]) for row in rows]

    def set(self, path: str, value: dict):
        self.db.execute(
            "INSERT INTO docs VALUES (?, ?) ON CONFLICT(path) DO UPDATE SET payload=excluded.payload",
            (path, json.dumps(value, ensure_ascii=False)),
        )

    def delete(self, path: str):
        self.db.execute("DELETE FROM docs WHERE path=?", (path,))


class LocalStore:
    def __init__(self):
        DATA.mkdir(parents=True, exist_ok=True)
        self.path = DATA / "metadata.sqlite"
        with sqlite3.connect(self.path) as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute(
                "CREATE TABLE IF NOT EXISTS docs(path TEXT PRIMARY KEY, payload TEXT NOT NULL)"
            )

    def transact(self, action: Callable[..., T]) -> T:
        with sqlite3.connect(self.path, timeout=30) as db:
            db.execute("BEGIN IMMEDIATE")
            return action(LocalTransaction(db))

    def get(self, path):
        return self.transact(lambda t: t.get(path))

    def list(self, path):
        return self.transact(lambda t: t.list(path))

    def set(self, path, value):
        return self.transact(lambda t: t.set(path, value))

    def purge_children(self, path):
        prefix = path + "/"
        self.transact(lambda tx: tx.db.execute(
            "DELETE FROM docs WHERE substr(path,1,?)=?", (len(prefix), prefix)
        ))


class FirestoreTransaction:
    def __init__(self, db, transaction):
        self.db, self.transaction = db, transaction

    def get(self, path):
        return self.db.document(path).get(transaction=self.transaction).to_dict()

    def list(self, path):
        return [
            doc.to_dict()
            for doc in self.db.collection(path).stream(transaction=self.transaction)
        ]

    def set(self, path, value):
        self.transaction.set(self.db.document(path), value)

    def delete(self, path):
        self.transaction.delete(self.db.document(path))


class FirestoreStore:
    def __init__(self):
        from google.cloud import firestore

        self.db = firestore.Client()

    def transact(self, action):
        from google.cloud import firestore

        @firestore.transactional
        def execute(transaction):
            return action(FirestoreTransaction(self.db, transaction))

        return execute(self.db.transaction())

    def get(self, path):
        return self.db.document(path).get().to_dict()

    def list(self, path):
        return [doc.to_dict() for doc in self.db.collection(path).stream()]

    def set(self, path, value):
        self.db.document(path).set(value)

    def purge_children(self, path):
        for collection in self.db.document(path).collections():
            self.db.recursive_delete(collection)


class LocalObjects:
    def __init__(self):
        self.root = DATA / "objects"
        self.root.mkdir(parents=True, exist_ok=True)

    def path(self, key):
        path = (self.root / key).resolve()
        if not path.is_relative_to(self.root):
            raise ValueError("invalid key")
        return path

    def exists(self, key):
        return self.path(key).is_file()

    def size(self, key):
        return self.path(key).stat().st_size

    def download(self, key, target):
        shutil.copyfile(self.path(key), target)

    def upload(self, key, source):
        path = self.path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
            name = temp.name
            with open(source, "rb") as stream:
                shutil.copyfileobj(stream, temp)
        os.replace(name, path)

    def delete_prefix(self, key):
        path = self.path(key)
        if path.is_dir():
            try:
                shutil.rmtree(path)
            except FileNotFoundError:
                pass
        else:
            path.unlink(missing_ok=True)

    def delete_media_assets(self, key):
        path = self.path(key)
        if path.is_dir():
            for file in path.rglob("playback.m4a"):
                file.unlink(missing_ok=True)

    def transcript_keys(self, prefix):
        for path in self.path(prefix).rglob("transcript.json"):
            yield path.relative_to(self.root).as_posix()

    def get_json(self, key):
        return json.loads(self.path(key).read_text()) if self.exists(key) else None

    def put_json(self, key, value):
        path = self.path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(
            dir=path.parent, mode="w", encoding="utf8", delete=False
        ) as temp:
            json.dump(value, temp, ensure_ascii=False)
        os.replace(temp.name, path)


class CloudObjects:
    def __init__(self):
        from google.cloud import storage

        self.client = storage.Client()
        self.bucket = self.client.bucket(os.environ["EDIT_EAR_BUCKET"])

    def exists(self, key):
        return self.bucket.blob(key).exists()

    def size(self, key):
        blob = self.bucket.blob(key)
        blob.reload()
        return blob.size

    def metadata(self, key):
        from google.api_core.exceptions import NotFound

        blob = self.bucket.blob(key)
        try:
            blob.reload()
        except NotFound:
            return None
        return {"size": blob.size, "generation": str(blob.generation)}

    def download(self, key, target, *, generation=None):
        from google.api_core.exceptions import NotFound, PreconditionFailed

        try:
            self.bucket.blob(key).download_to_filename(
                str(target), if_generation_match=int(generation) if generation else None
            )
        except (NotFound, PreconditionFailed):
            if generation:
                raise ObjectUnavailable() from None
            raise

    def upload(self, key, source):
        content_type = (
            "audio/mp4" if key.endswith(".m4a") else "application/octet-stream"
        )
        self.bucket.blob(key).upload_from_filename(
            str(source), content_type=content_type
        )

    def delete_prefix(self, key):
        from google.api_core.exceptions import NotFound

        for blob in self.client.list_blobs(self.bucket, prefix=key):
            try:
                blob.delete(if_generation_match=blob.generation)
            except NotFound:
                pass

    def delete_media_assets(self, key):
        from google.api_core.exceptions import NotFound

        for blob in self.client.list_blobs(self.bucket, prefix=key):
            if blob.name.endswith("/playback.m4a"):
                try:
                    blob.delete(if_generation_match=blob.generation)
                except NotFound:
                    pass

    def transcript_keys(self, prefix):
        for blob in self.client.list_blobs(self.bucket, prefix=prefix):
            if blob.name.endswith("/transcript.json"):
                yield blob.name

    def get_json(self, key):
        blob = self.bucket.blob(key)
        return json.loads(blob.download_as_bytes()) if blob.exists() else None

    def put_json(self, key, value):
        self.bucket.blob(key).upload_from_string(
            json.dumps(value, ensure_ascii=False), content_type="application/json"
        )

    def resumable(self, key, size, origin):
        return self.bucket.blob(key).create_resumable_upload_session(
            content_type="application/octet-stream",
            size=size,
            origin=origin,
            if_generation_match=0,
        )

    def resumable_offset(self, uri, size):
        import httpx

        try:
            result = httpx.put(
                uri,
                headers={"Content-Length": "0", "Content-Range": f"bytes */{size}"},
                timeout=30,
            )
        except httpx.RequestError:
            raise RuntimeError("upload_status_failed") from None
        if result.status_code in {200, 201}:
            return size
        if result.status_code == 308:
            range_value = result.headers.get("Range")
            if not range_value:
                return 0
            try:
                return int(range_value.rsplit("-", 1)[-1]) + 1
            except ValueError:
                raise RuntimeError("upload_status_failed") from None
        if result.status_code in {404, 410, 499}:
            return None
        raise RuntimeError("upload_status_failed")

    def cancel_resumable(self, uri):
        import httpx

        try:
            result = httpx.delete(uri, headers={"Content-Length": "0"}, timeout=30)
        except httpx.RequestError:
            raise RuntimeError("upload_cancel_failed") from None
        if result.status_code not in {204, 404, 410, 499}:
            raise RuntimeError("upload_cancel_failed")

    def signed_url(self, key, filename=None):
        import google.auth
        from google.auth.transport.requests import Request
        from urllib.parse import quote

        credentials, _ = google.auth.default()
        credentials.refresh(Request())
        return self.bucket.blob(key).generate_signed_url(
            version="v4",
            expiration=timedelta(minutes=20),
            method="GET",
            service_account_email=os.environ["EDIT_EAR_SIGNER_EMAIL"],
            access_token=credentials.token,
            response_disposition=f"attachment; filename*=UTF-8''{quote(filename, safe='')}" if filename else None,
        )


def adapters():
    if MODE == "cloud":
        return FirestoreStore(), CloudObjects()
    if MODE != "local":
        raise RuntimeError("Unsupported EDIT_EAR_MODE")
    return LocalStore(), LocalObjects()


def user_path(uid: str) -> str:
    return f"users/{uid}"


def episode_path(uid, episode):
    return f"{user_path(uid)}/episodes/{episode}"


def version_path(uid, episode, version):
    return f"{episode_path(uid, episode)}/versions/{version}"


def comparison_path(uid, comparison):
    return f"{user_path(uid)}/comparisons/{comparison}"


def version_key(uid, episode, version):
    return f"{uid}/episodes/{episode}/versions/{version}"


def comparison_key(uid, comparison):
    return f"{uid}/comparisons/{comparison}"
