# Cloud Run 与 Firebase App Hosting

本目录提供 Production 的部署和验收配置。EditEar 仅保留一个云端项目 `editear-prod`（`us-central1`）与本地开发环境；本地使用 SQLite、Firebase Emulator 和 Stripe Sandbox，Production 使用 Firebase/GCP 与 Stripe Live。部署会创建可计费资源。

## 准备

- Production Firebase 项目 `editear-prod` 已启用计费，App Hosting backend 为 `editear-web`。已配置 Google、Email Link 登录及 Firestore 规则。
- 通过 Production Secret Manager 管理 `OPENROUTER_API_KEY`、`STRIPE_API_KEY` 和 `STRIPE_WEBHOOK_SECRET`，部署时固定启用的版本号。确认 OpenRouter STT 路由具备所需的语言、时间戳和 ZDR 能力。
- `frontend/apphosting.yaml` 保存唯一的云端公开配置。`NEXT_PUBLIC_LOCAL_MODE=false`，正式 API 地址为 `https://api.editear.com`。本地配置见 [本地开发](../README.md)，本地页面带有 `noindex, nofollow`。

### 自定义域名

正式站点 `editear.com` 映射到 Firebase App Hosting，`api.editear.com` 映射到 Cloud Run。Namecheap 保存正式站点的 A、所有权 TXT、证书 CNAME 及 API CNAME；Google 域名所有权已验证。两个前端 origin 均加入 Firebase Auth、API 和 Cloud Storage CORS：`https://editear.com` 与 `https://editear-web--editear-prod.us-central1.hosted.app`。

历史 Staging 项目 `editear-42daa` 已关闭并解除计费，`staging.editear.com` 的 DNS 记录已移除，其 Firebase、Cloud Run、Firestore、媒体及云端密钥随项目进入删除流程。

### Stripe 正式订阅环境

Production 使用 Live API key、正式 Price 与 Portal，订阅额度默认启用。设置 `STRIPE_CREATOR_PRICE_ID`、`STRIPE_STUDIO_PRICE_ID`、`STRIPE_PORTAL_CONFIGURATION_ID`、`STRIPE_API_SECRET_VERSION`、`STRIPE_WEBHOOK_SECRET_VERSION`，部署脚本固定密钥版本、授权专用 API 服务身份并注入配置。正式环境要求 Live key；本地订阅开发使用 [Stripe Sandbox 流程](../README.md#stripe-sandbox-订阅测试)。Stripe 密钥不得出现在前端配置或 Git 中。

EditEar Live 已启用收款与打款，香港商户账户（`acct_1Up9he1mWVuk7nyj`）的正式商品配置如下。与 Sandbox 使用不同 Price 和 Portal ID。

| 配置 | Production 值 |
|---|---|
| `STRIPE_CREATOR_PRICE_ID` | `price_1UpIW31mWVuk7nyjqARjTDT5` |
| `STRIPE_STUDIO_PRICE_ID` | `price_1UpIW71mWVuk7nyjLZ9B4S3F` |
| `STRIPE_PORTAL_CONFIGURATION_ID` | `bpc_1UpIX61mWVuk7nyj2wgJfn1O` |
| `EDIT_EAR_BILLING_ORIGIN` | `https://editear.com` |

Live Portal 支持 Creator / Studio 即时按比例变更、周期末取消、更新支付方式及账单历史。Live Branding 使用实际上传的 EditEar 图标、石墨背景 `#131512`、珊瑚色 `#f18b64`、暖纸色按钮 `#eae7de` 及 Inter。香港账户直接付款配置 `pmc_1Up9iC1mWVuk7nyjNKt57gPj` 已核验银行卡、Apple Pay、Google Pay、Link、美国 ACH Direct Debit 与加拿大预授权银行扣款可用；Alipay 与 WeChat Pay 等待 Stripe 审批，实际展示还需满足币种及循环支付资格。Stripe Tax 暂缓配置。

正式环境密钥配置：在 EditEar Live 的 [Stripe API Keys](https://dashboard.stripe.com/acct_1Up9he1mWVuk7nyj/apikeys) 创建单独的受限服务端密钥（`rk_live_`），测试相应资源权限后用于 Production API。需要 Customer 写入（包括删除）与读取权限、Checkout Session 写入（包括过期关闭）与读取权限、Customer Portal Session 创建权限，以及 Subscription、Price、Invoice 读取权限。将其在独立 Production GCP 项目的 Secret Manager 保存为 `STRIPE_API_KEY`。使用正式 API HTTPS 地址的 `/v1/billing/webhook` 注册事件目的地，在同一生产项目中将该目的地的 `whsec_` 签名密钥保存为 `STRIPE_WEBHOOK_SECRET`，两种密钥都通过固定版本注入 Cloud Run API。当前使用 Stripe 托管 Checkout 和 Portal，前端不需要 Stripe publishable key。

Webhook 事件为 `checkout.session.completed`、`checkout.session.async_payment_succeeded`、`customer.subscription.created`、`customer.subscription.updated`、`customer.subscription.deleted`、`invoice.paid`、`invoice.payment_failed`。Live Webhook 已创建，端点 URL 为 `https://api.editear.com/v1/billing/webhook`。正式价格以 USD 计价并通过 Stripe 动态付款方式展示，实际可用方式取决于商户地区、用户位置、设备、币种和循环扣款支持情况。Stripe Checkout 品牌图标源文件为 `frontend/public/stripe-brand.png`，与产品视觉规范一致。


### 远端 OpenRouter Key

Production 已创建 [Secret Manager 密钥](https://console.cloud.google.com/security/secret-manager/secret/OPENROUTER_API_KEY/versions?project=editear-prod) `OPENROUTER_API_KEY` 版本 `1`，由 `editear-worker` 服务账号访问。模型为 `openai/whisper-large-v3`，路由限定为 `deepinfra/us`，请求要求 ZDR 且禁用端点回退。轮换时在 Secret Manager 添加新版本，将部署变量 `STT_SECRET_VERSION` 改为该数字版本后重新部署 worker。前端配置仅含公开的 Firebase Web 配置和 API 地址。

在仓库根目录执行：

```bash
export PROJECT_ID=editear-prod
export APP_ORIGIN=https://editear.com
export APP_ORIGINS=https://editear.com,https://editear-web--editear-prod.us-central1.hosted.app
export REGION=us-central1
export STT_PROVIDERS=deepinfra/us
export STT_SECRET_VERSION=1
export ENVIRONMENT=production
export BILLING_ENABLED=1
export STRIPE_CREATOR_PRICE_ID=price_1UpIW31mWVuk7nyjqARjTDT5
export STRIPE_STUDIO_PRICE_ID=price_1UpIW71mWVuk7nyjLZ9B4S3F
export STRIPE_PORTAL_CONFIGURATION_ID=bpc_1UpIX61mWVuk7nyj2wgJfn1O
export STRIPE_API_SECRET_VERSION=1
export STRIPE_WEBHOOK_SECRET_VERSION=1
export STRIPE_AUTOMATIC_TAX=0
export GA_MEASUREMENT_ID=G-FZ7D77FS8S
export GA_API_SECRET_VERSION=2
export REQUIRE_TERMS=1
# 设置已完成验收的 RELEASE_MANIFEST 后部署。
bash deploy/cloud-run.sh
```

脚本会部署使用固定镜像 digest 的两个后端资源：`editear-api` Cloud Run 服务和独立 `editear-worker` Cloud Run Job。API 服务公开可达，在应用层使用 Firebase ID Token 验证业务访问。Cloud Tasks 调用 `/internal/dispatch`，Cloud Scheduler 每 5 分钟调用 `/internal/recover`。两个接口验证 Google OIDC ID Token 的签名、有效期、受众和 `editear-invoker` 数字服务账号 subject。脚本将 Worker Job 执行权限限制在 API 服务账号和指定 Job 上，OpenRouter 密钥仅注入 Worker。

试点账号可通过部署时的 `ALLOWED_UIDS` 或 `ALLOWED_EMAILS` 逗号分隔列表限制 API 访问，邮箱必须由 Firebase 验证。云端比较默认全局并发 Job 上限 6、单账户分析上限 2、每日比较 10 次、预留新转录分钟上限 360、单账户每日上传 4 GiB；终态按有效生成的版本转录结算分钟，失败或取消释放预留，已生成的合法缓存可复用。需要对生产项目的实际费用配置预算和模型端点上限。

通过 Firebase CLI 部署 Firestore 规则和 App Hosting，确认项目与后端 ID：

```bash
npx -y firebase-tools@latest deploy --only firestore:rules --project "$PROJECT_ID"
npx -y firebase-tools@latest apphosting:backends:create --backend editear-web --primary-region "$REGION" --root-dir frontend --project "$PROJECT_ID"
# App Hosting 控制台配置上述公开环境变量后：
npx -y firebase-tools@latest deploy --only apphosting --project "$PROJECT_ID"
```

若已有对应 App Hosting backend，跳过创建。使用本地测试及自动化验收后，通过正式项目的 App Hosting rollout 发布。

## 上线验证

1. 使用两个不同 Firebase 账户验证节目的所有权检查、无权限的任务和媒体访问；验证匿名、Firebase 用户 Token 和其他 Google 身份无法调用内部调度接口，Cloud Tasks 和 Cloud Scheduler 实际调用成功。
2. 上传所有支持格式，核对续传、签名 URL Range 请求与过期续签，验证 180 分钟和 1 GiB 上限。
3. 在任务执行期间取消、重复提交、停止 Job 或重启 worker，核对 attempt fencing、缓存复用和恢复。
4. 验证删除节目、删除版本及 90 天音频保留策略，检查 GCS lifecycle 和 soft delete 设置，确认相关转录、反馈和历史内容的实际清理。
5. 核对模型端点、OpenRouter 用量记录、Cloud Run 运行时长和 Storage 费用，配置预算告警。通过 `EDIT_EAR_MAX_ACTIVE`、`EDIT_EAR_MAX_GLOBAL_JOBS`、`EDIT_EAR_DAILY_COMPARISONS`、`EDIT_EAR_DAILY_MINUTES`、`EDIT_EAR_DAILY_UPLOAD_BYTES` 可调整额度。
6. 使用真实的四语评测集验证 [发布门槛](../evaluation/README.md)，记录具体云端部署版本及回滚镜像 digest。

生产部署设置 `ENVIRONMENT=production` 和 `RELEASE_MANIFEST`，脚本先运行 PRD 发布门禁。Firebase App Hosting 生产 rollout 同样需要验收记录。回滚时使用上一次通过验收的镜像 digest 和固定模型路由，保留已完成的审核结果。

Production 使用独立项目 `editear-prod`。App Hosting backend 的 Environment name 设置为 `production`，使用 `frontend/apphosting.yaml`；正式站点和 API 分别使用 `editear.com`、`api.editear.com`。首次公开发布经项目负责人明确批准，可主动设置 `ALLOW_UNVALIDATED_PRODUCTION=1`。部署日志标记未完成评测门禁的源码版本，目前真实四语评测尚未完成。

Production API、worker、调度任务及 App Hosting 已初次部署。经项目负责人批准，Production 的 `OPENROUTER_API_KEY`、EditEar Live 账户的 `STRIPE_API_KEY` 初始值从现有 Secret Manager 安全复制，分别固定于 Production 项目的版本 `1`。Live Webhook `we_1UpJKI1mWVuk7nyjv49CyDqq` 已绑定 `https://api.editear.com/v1/billing/webhook`，独立的 `STRIPE_WEBHOOK_SECRET` 版本 `1` 已验证，正式 API 已启用 `EDIT_EAR_BILLING_ENABLED=1`。临时测试账号确认了 Free 30 分钟额度与 Webhook 签名校验。本地开发使用 Stripe Sandbox API key、Sandbox Price 和由 Stripe CLI 监听生成的独立 signing secret。

正式支付部署参数为 `STRIPE_CREATOR_PRICE_ID=price_1UpIW31mWVuk7nyjqARjTDT5`、`STRIPE_STUDIO_PRICE_ID=price_1UpIW71mWVuk7nyjLZ9B4S3F`、`STRIPE_PORTAL_CONFIGURATION_ID=bpc_1UpIX61mWVuk7nyj2wgJfn1O`，按当前决定设置 `STRIPE_AUTOMATIC_TAX=0`。

### 本地 CTC 强制对齐

worker 支持可选的固定 ONNX grapheme CTC 对齐模型（CPU）。按每语真实样本校准相应识别资源、词表与输出置信阈值。经许可的模型权重存入专用私有 bucket 的 `_models/` 前缀；配置 JSON 同样存入该前缀并固定 SHA256。部署时设置 `ALIGNMENT_CONFIG_KEY` 和 `ALIGNMENT_CONFIG_SHA256`，API 与 worker 会使用同一分析配置指纹。

每个语种配置对象由以下字段组成：

- `objectKey`：以 `_models/` 开头的 ONNX 模型完整对象路径。
- `sha256`：模型文件实际 SHA256。
- `vocabulary`：模型的 grapheme 到输出 token ID 的映射。
- `blankId`：模型实际 CTC blank ID。
- `minimumMeanLogProbability`：在独立评测集确定的每 grapheme 最低平均对数概率。
- `inputName`、`outputName`、`attentionMaskName`：模型实际 ONNX 输入/输出名称（mask 可选）。
- `case`：与词表相符的 `upper`、`lower` 或 `preserve`。
- `wordDelimiter`：模型实际词间分隔符，中文可为空。

根 JSON 使用 `en`、`es`、`pt`、`zh` 键。worker 核验配置与模型哈希、按模型的帧级 logits 对本版本转录做 Viterbi CTC 对齐，并保留不确定结果。未配置模型时仍使用已验证格式的 STT 词级/段级时间戳及局部复识别，不能据此声称字符级时间戳全部准确。真实模型资源和阈值待四语评测选定。

## Production 法律、统计和监控

前端 App Hosting 的 `NEXT_PUBLIC_GA_MEASUREMENT_ID` 是公开 Web 流 ID；服务端使用同一个 `GA_MEASUREMENT_ID` 与 Secret Manager `GA_API_SECRET` 固定数字版本发送付款事件，用户同意前不发送统计数据。通过 GA4 的 [数据流设置](https://analytics.google.com/analytics/web/#/a349932347p571320347/admin/streams/table/16602497139) 管理增强型衡量和 Measurement Protocol，轮换时创建新 Secret Manager 版本并修改 `GA_API_SECRET_VERSION`。

正式项目的 [预算](https://console.cloud.google.com/billing/0144E5-F37A51-8C618E/budgets?project=editear-prod) 按 HKD 390 每月设置 50%/90%/100% 支出告警。[Monitoring 告警](https://console.cloud.google.com/monitoring/alerting?project=editear-prod) 含站点/API HTTPS 可用性、API 5xx、worker 执行失败以及 Stripe Webhook 5xx。预算用于通知，费用与 OpenRouter 外部账单需要分别检查。

法律政策及账号条款版本需同时更新 `frontend/lib/legal.ts` 与 `backend/editear/account.py`；发布前验证四语页面、同意和拒绝统计、导出及撤销账号、Sandbox Checkout 清理。公开站发布后在 [Google Search Console](https://search.google.com/search-console/sitemaps?resource_id=sc-domain%3Aeditear.com) 的 editear.com 域名属性提交 `https://editear.com/sitemap.xml`。2026-12-22 已确认 Sitemap 处理成功，发现 20 个公开页面；验证主域 canonical、四语 hreflang 和工作台 noindex。

2026-12-22 发布验收：后端 51 项测试通过（3 项跳过），前端 Playwright 13 项通过，Production 模式构建通过；本地真实 Stripe Sandbox Checkout 关闭、Customer 删除、账号数据导出及 Firebase Auth 删除通过。Production `editear-api-00004-775` 与 worker 使用同一镜像 digest `sha256:e3936cea2ba2cca52b12a9a74fdf76aa9508eedf13b6e15e48bfcf01638be862`，线上临时账号条款确认、导出、删除及身份撤销通过。GA4 实时报告收到页面浏览事件，Measurement Protocol debug 校验通过。两个 HTTPS uptime check 均有 6/6 通过记录。

客服邮箱 `support@editear.com` 已在 Namecheap Private Email 现有试用订阅中创建（10 GB 邮箱），Webmail 登录验证通过。DNS 配置 MX、SPF、`privateemail._domainkey` DKIM 以及 `_dmarc` 初始 `p=none` 策略。维护者可在 [Namecheap Private Email 管理](https://ap.www.namecheap.com/ProductList/EmailSubscriptions) 重置邮箱密码，通过 [Webmail](https://privateemail.com/login/) 查看客服邮件。

静态资源验收使用 Next.js standalone 构建，`outputFileTracingIncludes` 保留 `public` 下的 Logo、国旗、Google 登录图标和试听音频。发布时检查实际 HTTP 响应及浏览器解码，避免 App Hosting 打包后丢失资源。GA4 Measurement Protocol 已完成密钥轮换，Cloud Run API 当前固定版本 2，旧版本已停用并在 GA4 撤销。

2026-12-22 再次验收 Production：两个独立的临时账号验证了条款门禁、账户隔离、GCS 可续传上传与签名 Range 下载、实际 Cloud Tasks → Cloud Run Job → OpenRouter 转录、修改要求复核、问题反馈、批准记录、Free 额度结算及缓存复用、账号与媒体清理。Creator 与 Studio 的 Live Checkout 均可创建并随测试账号清理，验收未提交付款。通过 `support` 邮箱子地址实际收到 Firebase 登录邮件，在浏览器完成跨会话邮箱确认、条款接受、首页账号资料、套餐显示和自助账号删除。生产上 20 个 sitemap 页面、canonical/hreflang、分享图、静态资源以及私有路由鉴权均通过检查，worker 两次执行成功；检查期间 API 与 worker 未出现服务端错误日志。所有公开页面使用共享导航和 Footer，邮件登录、确认、条款页面使用共享访问界面。


2026-12-22 SEO/GEO 前端发布：App Hosting `editear-web` 构建 `build-2026-12-22-006` rollout 成功。正式域名 28 个公开 URL 均返回 200，四语语言标记、canonical、hreflang、Sitemap、七个英文别名 308、工作台 noindex、404 及分享图验收通过。正式 Sitemap 在 Google Search Console 重新提交成功，状态 Success，发现 28 个页面。详细记录见 [SEO/GEO 诊断与优化](../docs/EditEar-SEO-GEO-Audit.md)。
