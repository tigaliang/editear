"""Create disposable, reproducible UI review cases without paid transcription calls.

Runs against a temporary local database, then imports completed fixtures and private
media into the existing local SQLite database. Never connects to Firebase or OpenRouter.
"""

import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from datetime import UTC, datetime, timedelta
from uuid import uuid4
import wave

BACKEND = Path(__file__).resolve().parents[1]
TARGET = BACKEND / ".data"
SAMPLES = TARGET / "qa-samples"
MANIFEST = SAMPLES / "QA-cases.md"
BASE = "http://127.0.0.1:3000/workspace"
VOICES = {"en": "Samantha", "es": "Mónica", "pt": "Luciana", "zh": "Tingting"}
EN = (
    [
        "Welcome to the weekly review.",
        "The operating budget is two million dollars.",
        "Remove the sponsor announcement.",
        "Thanks for listening.",
    ],
    [
        "Welcome to the weekly review.",
        "The operating budget is twenty million dollars.",
        "Subscribe to our newsletter.",
        "Thanks for listening.",
    ],
)
ES = (
    [
        "Bienvenidos al episodio.",
        "El presupuesto es de dos millones de euros.",
        "Gracias por escuchar.",
    ],
    [
        "Bienvenidos al episodio.",
        "El presupuesto es de veinte millones de euros.",
        "Gracias por escuchar.",
    ],
)
PT = (
    [
        "Bem-vindos ao nosso podcast.",
        "A meta é de dois milhões de reais.",
        "Até o próximo episódio.",
    ],
    [
        "Bem-vindos ao nosso podcast.",
        "A meta é de vinte milhões de reais.",
        "Até o próximo episódio.",
    ],
)
ZH = (
    ["欢迎收听本期节目。", "本季度预算为两百万元。", "这段广告需要删除。", "感谢收听。"],
    ["欢迎收听本期节目。", "本季度预算为两千万元。", "欢迎订阅我们的节目。", "感谢收听。"],
)

CASES = [
    ("00-empty", "QA 00 · Empty episode", "en", None, "empty", "空节目。打开后上传样本，或测试删除节目。"),
    (
        "01-ready",
        "QA 01 · Ready to compare",
        "en",
        EN,
        "ready",
        "两版音频已上传，尚未分析。测试版本顺序切换、语言选择、提交和 loading。",
    ),
    (
        "02-en-review",
        "QA 02 · EN · Pending review",
        "en",
        EN,
        "review",
        "英文金额及多个内容改动。逐项试听、确认、标记问题、核对两个修改要求。",
    ),
    (
        "03-es-changes",
        "QA 03 · ES · Changes requested",
        "es",
        ES,
        "changes",
        "西语金额改动已标记问题，含未完成修改要求及待修改验收记录。测试历史报告。",
    ),
    (
        "04-pt-approved",
        "QA 04 · PT · Approved",
        "pt",
        PT,
        "approved",
        "葡语金额改动已全部确认，修改要求已完成，含正式验收记录。测试报告历史、多语反馈。",
    ),
    (
        "05-zh-review",
        "QA 05 · ZH · Multiple edits",
        "zh",
        ZH,
        "review",
        "中文金额及广告内容变动。测试中文转录、A/B、筛选及修改要求。",
    ),
    (
        "06-identical",
        "QA 06 · Identical audio",
        "en",
        (EN[0], EN[0]),
        "identical",
        "原始和返稿完全相同。测试零改动界面和直接验收。",
    ),
    (
        "07-interrupted",
        "QA 07 · Interrupted upload",
        "en",
        EN,
        "interrupted",
        "V1 完整，V2 已上传约一半。从样本目录选择同一份 revised.wav，测试续传。",
    ),
    (
        "08-failed",
        "QA 08 · Analysis failed",
        "en",
        EN,
        "failed",
        "预置转录服务暂时不可用错误。测试重试、重新分析、错误提示；实际重试会使用本机 OpenRouter。",
    ),
    (
        "09-canceled",
        "QA 09 · Analysis canceled",
        "en",
        EN,
        "canceled",
        "已取消的分析任务。测试重试和重新选择语言。",
    ),
    (
        "10-expired",
        "QA 10 · Expired original audio",
        "en",
        EN,
        "expired",
        "原版音频已过期、返稿可试听，已有比较结果保留。测试媒体过期和重新上传。",
    ),
]


def seed():
    if MANIFEST.exists():
        print(f"QA samples already exist: {MANIFEST}")
        return
    TARGET.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="editear-local-qa-") as directory:
        root = Path(directory)
        data = root / "data"
        generated = root / "qa-samples"
        generated.mkdir()
        os.environ["EDIT_EAR_MODE"] = "local"
        os.environ["EDIT_EAR_DATA"] = str(data)
        os.environ["EDIT_EAR_LOCAL_WORKER"] = "0"
        os.environ["EDIT_EAR_MAX_VERIFICATION_REGIONS"] = "0"
        os.environ["EDIT_EAR_DAILY_COMPARISONS"] = "50"
        sys.path.insert(0, str(BACKEND))
        from fastapi.testclient import TestClient
        from editear import api, worker
        from editear.audio import upload_digest
        from editear.cleanup import recover_cleanup
        from editear.store import version_path
        from editear.transcription import TranscriptionError

        responses = {}
        speech_cache = {}

        class FixtureSTT:
            fail = False

            def chunk(self, samples, language):
                if self.fail:
                    raise TranscriptionError("transcription_unavailable")
                key = hashlib.sha256(samples.astype("<i2").tobytes()).hexdigest()
                if key not in responses:
                    raise TranscriptionError("transcription_unavailable")
                return responses[key], {"generationId": "local-qa-fixture"}

            def close(self):
                pass

        worker.OpenRouter = FixtureSTT

        def audio_file(path, language, phrases):
            path.parent.mkdir(parents=True, exist_ok=True)
            segments = []
            pcm = b"\0" * 3200
            for phrase in phrases:
                cache_key = (language, phrase)
                if cache_key not in speech_cache:
                    source = root / "speech.aiff"
                    source.unlink(missing_ok=True)
                    subprocess.run(
                        ["say", "-v", VOICES[language], "-o", str(source), phrase],
                        check=True,
                    )
                    speech_cache[cache_key] = subprocess.check_output(
                        [
                            "ffmpeg",
                            "-v",
                            "error",
                            "-i",
                            str(source),
                            "-ac",
                            "1",
                            "-ar",
                            "16000",
                            "-f",
                            "s16le",
                            "-",
                        ]
                    )
                if not speech_cache[cache_key] or not any(speech_cache[cache_key]):
                    raise RuntimeError(
                        f"Speech synthesis returned no audio for {language}. Run the script with macOS speech synthesis access."
                    )
                start = len(pcm) / 32000
                pcm += speech_cache[cache_key]
                segments.append(
                    {"text": phrase, "start": start, "end": len(pcm) / 32000}
                )
                pcm += b"\0" * 9600
            with wave.open(str(path), "wb") as audio:
                audio.setnchannels(1)
                audio.setsampwidth(2)
                audio.setframerate(16000)
                audio.writeframes(pcm)
            responses[hashlib.sha256(pcm).hexdigest()] = {
                "text": " ".join(phrases),
                "language": language,
                "segments": segments,
            }
            return path

        def checked(response):
            if not response.is_success:
                raise RuntimeError(
                    f"{response.request.method} {response.request.url.path}: {response.status_code} {response.text}"
                )
            return response.json()

        def upload(client, episode, source, partial=False):
            content = source.read_bytes()
            row = checked(
                client.post(
                    f"/v1/episodes/{episode}/versions",
                    json={
                        "fileName": source.name,
                        "size": len(content),
                        "uploadDigest": upload_digest(source),
                    },
                )
            )
            version = row["id"]
            path = f"/v1/episodes/{episode}/versions/{version}"
            end = len(content) // 2 if partial else len(content)
            response = client.put(
                path + "/upload",
                content=content[:end],
                headers={
                    "Content-Range": f"bytes 0-{end-1}/{len(content)}",
                },
            )
            assert response.status_code == (308 if partial else 200), response.text
            if not partial:
                checked(client.post(path + "/complete"))
            return version

        def review(client, comparison, state, language):
            path = f"/v1/comparisons/{comparison}"
            result = checked(client.get(path))
            assert result["processingStatus"] == "done", result.get("error")
            items, requests = result["items"], result["requests"]
            assert items, "Expected edits for review case"
            revision = result["reviewRevision"]
            issue = state == "changes"
            for item in items:
                checked(
                    client.patch(
                        f'{path}/items/{item["id"]}',
                        json={
                            "resultId": result["resultId"],
                            "expectedRevision": revision,
                            "reviewStatus": "issue" if issue else "confirmed",
                            "note": "Verify the budget amount."
                            if issue
                            else "Checked against both versions.",
                        },
                    )
                )
                revision += 1
            for request in requests:
                checked(
                    client.patch(
                        f'{path}/requests/{request["id"]}',
                        json={
                            "resultId": result["resultId"],
                            "expectedRevision": revision,
                            "reviewStatus": "incomplete" if issue else "completed",
                            "matchedItemIds": [items[0]["id"]],
                            "note": "Needs another revision." if issue else "Reviewed.",
                        },
                    )
                )
                revision += 1
            checked(
                client.post(
                    path + "/approvals",
                    json={
                        "resultId": result["resultId"],
                        "expectedRevision": revision,
                        "locale": language,
                        "outcome": "changes_requested" if issue else "approved",
                    },
                )
            )

        cases = []
        with TestClient(api.app) as client:
            # Reverse creation order places QA 00 at the top of the episode list.
            for folder, title, language, pair, state, notes in reversed(CASES):
                episode = checked(client.post("/v1/episodes", json={"name": title}))[
                    "id"
                ]
                row = {
                    "folder": folder,
                    "title": title,
                    "episode": episode,
                    "notes": notes,
                    "language": language,
                    "state": state,
                }
                if pair:
                    old_file = audio_file(
                        generated / folder / "original.wav", language, pair[0]
                    )
                    new_file = audio_file(
                        generated / folder / "revised.wav", language, pair[1]
                    )
                    old = upload(client, episode, old_file)
                    new = upload(
                        client, episode, new_file, partial=state == "interrupted"
                    )
                    row["old_version"], row["new_version"] = old, new
                    if state not in {"ready", "interrupted"}:
                        comparison = uuid4().hex
                        request_texts = (
                            {
                                "en": [
                                    "Verify the budget figure.",
                                    "Check the sponsor announcement.",
                                ],
                                "es": ["Verificar la cifra del presupuesto."],
                                "pt": ["Verificar o valor da meta."],
                                "zh": ["核对预算金额。", "检查广告段落是否已经删除。"],
                            }[language]
                            if state in {"review", "changes", "approved"}
                            else []
                        )
                        created = checked(
                            client.post(
                                "/v1/comparisons",
                                json={
                                    "episodeId": episode,
                                    "oldVersionId": old,
                                    "newVersionId": new,
                                    "language": language,
                                    "revisionRequests": request_texts,
                                    "idempotencyKey": comparison,
                                },
                            )
                        )
                        if state == "canceled":
                            checked(client.post(f"/v1/comparisons/{comparison}/cancel"))
                        else:
                            FixtureSTT.fail = state == "failed"
                            worker.process(
                                "local",
                                comparison,
                                created["attemptId"],
                                api.store,
                                api.objects,
                            )
                            FixtureSTT.fail = False
                        result = checked(client.get(f"/v1/comparisons/{comparison}"))
                        expected = (
                            "failed"
                            if state == "failed"
                            else "canceled"
                            if state == "canceled"
                            else "done"
                        )
                        assert result["processingStatus"] == expected, (
                            title,
                            result["processingStatus"],
                            result.get("stage"),
                            result.get("error"),
                        )
                        if state == "identical":
                            assert (
                                result["analysisSummary"]["identical"]
                                and not result["items"]
                            )
                        if state in {"review", "changes", "approved"}:
                            assert result["items"], title
                        if state in {"changes", "approved"}:
                            review(client, comparison, state, language)
                        if state == "expired":
                            document = version_path("local", episode, old)
                            version = api.store.get(document)
                            version["expiresAt"] = (
                                datetime.now(UTC) - timedelta(days=1)
                            ).isoformat()
                            api.store.set(document, version)
                            recover_cleanup(api.store, api.objects)
                            assert api.store.get(document)["mediaStatus"] == "expired"
                        row["comparison"] = comparison
                        row["changes"] = result.get("analysisSummary", {}).get(
                            "changes", 0
                        )
                print(f"Prepared {title}", flush=True)
                cases.append(row)

        # Import only newly generated episode/analysis documents. Live quota and
        # all existing data remain intact; no queued work is imported.
        with sqlite3.connect(data / "metadata.sqlite") as source:
            docs = source.execute(
                "SELECT path,payload FROM docs WHERE path LIKE 'users/local/episodes/%' OR path LIKE 'users/local/comparisons/%'"
            ).fetchall()
        copied = []
        try:
            with sqlite3.connect(TARGET / "metadata.sqlite", timeout=30) as target:
                target.execute("BEGIN IMMEDIATE")
                target.execute(
                    "CREATE TABLE IF NOT EXISTS docs(path TEXT PRIMARY KEY, payload TEXT NOT NULL)"
                )
                target.execute(
                    "INSERT OR IGNORE INTO docs VALUES (?, ?)",
                    ("users/local", '{"id":"local"}'),
                )
                target.executemany("INSERT INTO docs VALUES (?, ?)", docs)
                for collection in ("episodes", "comparisons"):
                    parent = data / "objects" / "local" / collection
                    if parent.exists():
                        for item in parent.iterdir():
                            destination = (
                                TARGET / "objects" / "local" / collection / item.name
                            )
                            destination.parent.mkdir(parents=True, exist_ok=True)
                            shutil.copytree(item, destination)
                            copied.append(destination)
                shutil.copytree(generated, SAMPLES)
                copied.append(SAMPLES)
        except BaseException:
            for item in reversed(copied):
                shutil.rmtree(item)
            raise
        cases.reverse()
        (SAMPLES / "manifest.json").write_text(
            json.dumps(cases, ensure_ascii=False, indent=2) + "\n"
        )
        lines = [
            "# EditEar 本地 QA 测试数据",
            "",
            "预置的审核结果由合成语音与受控的段级时间戳生成，用于测试交互和状态。手动启动分析或重试将使用本机已配置的 OpenRouter。四语真实转录质量另行验收。",
            "",
            "| 场景 | 验证内容 | 音频样本 |",
            "|---|---|---|",
        ]
        for row in cases:
            url = f'{BASE}?episode={row["episode"]}'
            if row.get("comparison"):
                url += f'&comparison={row["comparison"]}'
            media = (
                f'[{row["folder"]}]({row["folder"]}/)'
                if row.get("old_version")
                else "[01-ready](01-ready/)"
            )
            lines.append(f'| [{row["title"]}]({url}) | {row["notes"]} | {media} |')
        lines += [
            "",
            "测试账号均使用本地 Firebase Auth Emulator。Google 选择 Local Reviewer（local-reviewer@example.invalid）；Email Link 输入 local-email@example.invalid（Email Tester），再点击打开测试登录链接。当前本地 API 使用共享 SQLite 测试工作区。",
        ]
        MANIFEST.write_text("\n".join(lines) + "\n")
        print(f"Seeded {len(cases)} QA episodes: {MANIFEST}", flush=True)


if __name__ == "__main__":
    seed()
