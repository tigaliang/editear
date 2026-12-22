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
uvicorn editear.api:app --env-file .env --host 127.0.0.1 --port 8000 --reload --reload-dir editear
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

当前本地可使用模拟 Google 账号 `Local Reviewer`（`local-reviewer@example.invalid`），或使用 `local-email@example.invalid` 通过 Email Link 登录（`Email Tester`）。默认本地模式下两个账号使用共同的 SQLite 工作区；启用订阅测试后按模拟账号 UID 隔离数据。

已导出的模拟账号可使用以下命令恢复：

```bash
npx -y firebase-tools@latest emulators:start --only auth --project demo-editear --import=backend/.data/qa-auth --export-on-exit=backend/.data/qa-auth
```

在 macOS 安装可用语音及 ffmpeg 后，可在仓库根目录执行 `backend/.venv/bin/python backend/scripts/seed_local_qa.py` 生成 11 个预置审核场景。脚本通过临时本地数据库生成数据，再将 QA 节目及媒体加入现有工作区，保留既有节目和用量记录，无需调用 OpenRouter。生成的对照表位于 `backend/.data/qa-samples/QA-cases.md`，每个场景包含直达链接和可重新上传的 WAV 样本。手动启动分析或重试时使用正常 OpenRouter 配置。

#### Stripe Sandbox 订阅测试

准备 Stripe CLI 及 EditEar Sandbox 的服务器测试 Key（`sk_test_` 或权限适当的 `rk_test_`）。`backend/.env` 配置示例：

```dotenv
EDIT_EAR_BILLING_ENABLED=1
STRIPE_API_KEY=<Sandbox test key>
STRIPE_CREATOR_PRICE_ID=price_1Up9q40oeWZzT8ni6AjWNwU3
STRIPE_STUDIO_PRICE_ID=price_1UpIDm0oeWZzT8nihMUzkvP8
STRIPE_PORTAL_CONFIGURATION_ID=bpc_1Up9q80oeWZzT8nivpx9CSXW
EDIT_EAR_BILLING_ORIGIN=http://127.0.0.1:3000
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
```

本地启用前述 Auth Emulator，并确保前端 `NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099`。在新的终端从仓库根目录运行 `backend/.venv/bin/python backend/scripts/listen_stripe.py`，等待监听就绪。脚本自动写入本地 Webhook 签名密钥 `STRIPE_WEBHOOK_SECRET`；保持监听运行，再启动或重启 API。可以独立使用 `EDIT_EAR_DATA=.data/billing-preview`（在 backend 目录启动），保留此前的共享 QA 工作区。

打开 [本地订阅入口](http://127.0.0.1:3000/workspace?billing=1)，使用模拟 Email Link 登录。新账号展示 Free 30 分钟；选择 Creator 或 Studio 后进入 Stripe 托管的测试支付页，用测试卡 `4242 4242 4242 4242`、任意未来有效期及任意三位 CVC 完成测试。回到用量面板应分别显示 Creator 600 分钟或 Studio 2,000 分钟及下次续费日期。Stripe Checkout 固定以 USD 显示和结算。两付费档通过 Customer Portal 即时切换，Stripe 按比例计算费用，保持原周期及本周期已用分钟（降档后额度不足则暂停新分析）。管理订阅进入 Stripe Portal，取消后返回应用能看到当前周期末日期；到期后恢复剩余 Free 额度。上传 QA 样本验证预计、预留、结算及缓存零额外用量。

本地订阅测试已准备两个模拟账号，使用 Email Link 登录（均为 `example.invalid` 虚构地址）：

| 测试邮箱 | 本地数据 |
|---|---|
| `billing-qa-817a0a@example.invalid` | Free 剩余 29.73 分钟，包含 `Billing QA · cached audio` 已完成的两次比较，以及 `Billing QA · over Free allowance` 的超额提交测试。 |
| `billing-qa-7f29fa@example.invalid` | Sandbox 实际支付、周期末取消及立即取消的历史；目前回到 Free 30 分钟。可继续验证重新订阅。 |
| `studio-qa-a54252@example.invalid` | 真实 Sandbox $49 Checkout、Studio → Creator → Studio 切换、已使用 0.27 分钟、周期末取消。 |

要恢复原本地共享 QA 工作区，在后端停用 `EDIT_EAR_BILLING_ENABLED`、移除 `.env` 中的 `EDIT_EAR_DATA`（或设为 `.data`），然后重启 API。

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

部署仅保留本地开发和 Production。正式公开发布须通过四语真实返稿门槛，以及安全、恢复、成本、隐私和商业验收。本地订阅测试使用独立 Stripe Sandbox，云端使用 Stripe Live。

### 账号与统计测试

本地开发开启 Stripe Sandbox 时，已验证的测试账号首次进入工作台需接受当前版本条款。账号设置中可导出审核和转录记录、下载保留期内的原始媒体，以及在近期登录后删除账号。删除会清理本地数据与对应 Sandbox Customer 和未完成 Checkout。

首页和工作台提供可选统计偏好；Local Dev 的事件仅保存在浏览器 dataLayer，不发送给 Google Analytics。使用 `frontend` 下的 Playwright 测试验证四语页面、统计偏好、加载态和基础审核流程。

邮箱登录的浏览器回归使用 Firebase Auth Emulator 独立运行。启动后在仓库根目录执行以下命令（如已有本地 Emulator，则直接从 `frontend` 运行其中的 npm 命令）：

```bash
firebase emulators:exec --only auth --project demo-editear \
  'cd frontend && EDIT_EAR_TEST_AUTH_EMULATOR=127.0.0.1:9099 npm test -- --grep "email link flow"'
```
