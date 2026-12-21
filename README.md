# EditEar

播客返稿验收工具。上传两版音频，通过带时间码的内容差异、A/B 试听和修改要求核对完成逐项人工验收，并生成可复制的反馈。

产品与架构以 [PRD](docs/EditEar-PRD.md)、[技术方案](docs/EditEar-Tech-Design.md) 和 [设计规范](DESIGN.md) 为准。

## 本地开发

环境：Python 3.12、Node.js 24、ffmpeg（含 ffprobe）。

在仓库根目录执行：

```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
pip install --require-hashes -r backend/requirements.lock
pip install pytest
cd backend
export EDIT_EAR_MODE=local
# 在 backend/.env 中设置 OPENROUTER_API_KEY，文件已被 Git 忽略。
# 可选配置 OPENROUTER_STT_MODEL、OPENROUTER_STT_PROVIDERS。
chmod 600 .env
uvicorn editear.api:app --env-file .env --host 127.0.0.1 --port 8000
```

另开终端，在仓库根目录执行：

```bash
cd frontend
npm ci
cp .env.example .env.local
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)，进入工作台。Local mode 仅用于本机开发，使用 SQLite 和私有文件目录 `backend/.data/`。修改 `.env` 后需重启后端。云端模式通过 Firebase Auth 鉴权，使用 Firestore、Cloud Storage、Cloud Tasks 和 Cloud Run Jobs。仅预览界面时可省略 `--env-file .env`；缺少 OpenRouter Key 时，可以完成上传后配置服务，再重试分析。

#### 本地登录体验

默认本地模式直接进入工作台。需要验证 Google / Email Link 登录、退出和账号资料时，先在仓库根目录启动 Firebase Auth Emulator：

```bash
npx -y firebase-tools@latest emulators:start --only auth --project demo-editear
```

在 `frontend/.env.local` 中设置 `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099` 并重启前端。使用模拟 Google 账号，或输入任意测试邮箱并点击生成的本地测试登录链接。模拟邮件不发送到真实收件箱，账号和数据仅用于本地开发。移除该环境变量即可恢复免登录本地模式。

#### QA 测试账号和样本

当前本地可使用模拟 Google 账号 `Local Reviewer`（`local-reviewer@example.invalid`），或使用 `local-email@example.invalid` 通过 Email Link 登录（`Email Tester`）。两个账号使用共同的本地 SQLite 工作区。

已导出的模拟账号可使用以下命令恢复：

```bash
npx -y firebase-tools@latest emulators:start --only auth --project demo-editear --import=backend/.data/qa-auth --export-on-exit=backend/.data/qa-auth
```

在 macOS 安装可用语音及 ffmpeg 后，可在仓库根目录执行 `backend/.venv/bin/python backend/scripts/seed_local_qa.py` 生成 11 个预置审核场景。脚本通过临时本地数据库生成数据，再将 QA 节目及媒体加入现有工作区，保留既有节目和用量记录，无需调用 OpenRouter。生成的对照表位于 `backend/.data/qa-samples/QA-cases.md`，每个场景包含直达链接和可重新上传的 WAV 样本。手动启动分析或重试时使用正常 OpenRouter 配置。

## 验证

```bash
cd backend
python -m pytest -q
cd ../frontend
npm run typecheck
npm run build
npx playwright install chromium
npm test
# Firestore 规则与事务集成验证需要 Java 25+；仅使用 demo 项目。
cd ..
npx -y firebase-tools@latest emulators:exec --only firestore --project demo-editear 'cd frontend && npm run test:rules && cd .. && backend/.venv/bin/python -m pytest backend/tests -q'
```

浏览器自动化使用隔离的临时数据库、合成音频和可控的 STT 响应，覆盖英、西、葡、中四语核心工作流及实际媒体播放；它不证明真实语音识别质量。可用 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 指定本机已有的 Chromium。

## 发布

- [部署与运维](deploy/README.md)
- [四语真实评测](evaluation/README.md)
- [技术实现与发布验收状态](docs/EditEar-Tech-Design.md#11-当前实现与发布验收状态)

正式公开发布须通过四语真实返稿门槛，以及 staging 的安全、恢复、成本、隐私和商业验收。
