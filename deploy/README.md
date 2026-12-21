# Cloud Run 与 Firebase App Hosting

本目录提供独立 staging / production 的部署脚本。环境之间使用不同 Firebase/GCP 项目、媒体 bucket、服务账号、OpenRouter key 和模型路由配置。部署会创建可计费资源，只在指定的专用项目中执行。

## 准备

- staging 使用 Firebase/GCP 项目 `editear-42daa`、`us-central1` 区域、App Hosting backend `editear-web` 和 [站点域名](https://editear-web--editear-42daa.us-central1.hosted.app)。Google 与 Email Link 登录、Firestore 规则已配置。
- 创建或选定已启用计费的 Firebase/GCP 项目，配置 Firebase Authentication Google 和 Email Link 登录，加入实际 App Hosting 域名到授权域名。
- 建立 Secret Manager 密钥 `OPENROUTER_API_KEY`，记录启用的版本号。确认允许的 OpenRouter STT 端点具备需要的语言、时间戳和 ZDR 能力，在账户启用 ZDR only 并关闭请求内容日志。
- 记录 App Hosting 站点 HTTPS origin，并在 Firebase 控制台配置以下前端公开环境变量：`NEXT_PUBLIC_API_BASE_URL`、`NEXT_PUBLIC_FIREBASE_API_KEY`、`NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`、`NEXT_PUBLIC_FIREBASE_PROJECT_ID`、`NEXT_PUBLIC_FIREBASE_APP_ID`。`NEXT_PUBLIC_LOCAL_MODE=false`。
- 设置 `NEXT_PUBLIC_APP_ENV=staging` 可在前端导航与工作台显示 Staging 标识。正式环境构建使用 `NEXT_PUBLIC_APP_ENV=production`，标识自动隐藏；该公开变量在构建时注入前端。

### 远端 OpenRouter Key

staging 已创建 [Secret Manager 密钥](https://console.cloud.google.com/security/secret-manager/secret/OPENROUTER_API_KEY/versions?project=editear-42daa) `OPENROUTER_API_KEY` 版本 `1`，由 `editear-worker` 服务账号访问。模型为 `openai/whisper-large-v3`，路由限定为 `deepinfra/us`，请求要求 ZDR 且禁用端点回退。轮换时在 Secret Manager 添加新版本，将部署变量 `STT_SECRET_VERSION` 改为该数字版本后重新部署 worker。前端配置仅含公开的 Firebase Web 配置和 API 地址。

在仓库根目录执行：

```bash
export PROJECT_ID=editear-42daa
export APP_ORIGIN=https://editear-web--editear-42daa.us-central1.hosted.app
export REGION=us-central1
export STT_PROVIDERS=deepinfra/us
export STT_SECRET_VERSION=1
export ENVIRONMENT=staging
export ALLOWED_EMAILS=your-verified-email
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

若已有对应 App Hosting backend，跳过创建。App Hosting 也可连接仓库，在独立 staging 分支验收后 rollout。

当前 staging 前端已 rollout，API 地址为 `https://editear-api-992409599290.us-central1.run.app`。2026-12-21 实际验证了 Firebase 鉴权、GCS 上传、Cloud Tasks/Cloud Run Job、OpenRouter 英文转录比较、签名媒体 Range 请求、人工审核和验收报告。该次验证使用合成语音和临时测试账号；真实返稿、四语评测与部署验收其余项仍按下列要求执行。

### 现有 staging 的合并迁移

当前远端 staging 仍采用原有独立 dispatcher。合并后的部署脚本在新 API 就绪后切换 Cloud Scheduler，并将新创建的 Cloud Tasks 请求发送到 API 内部接口。旧版已经入队的 HTTP task 已保存原 dispatcher 地址与 OIDC 受众，因此保留旧服务处理这些任务，直到确认原目标的任务均已投递或清除。任务状态和全局执行槽位使用共享 Firestore，旧、新调度逻辑可在迁移期间共同使用现有幂等保护。

合并版 staging 通过端到端分析、恢复和取消验证后，确认没有待处理的旧目标任务及调用旧 dispatcher 的流量，再删除旧服务并撤销其专用身份的权限。以下命令仅用于此次迁移的下线阶段，设定与实际部署一致的项目、区域和 bucket。

```bash
gcloud --project "$PROJECT_ID" tasks list --queue editear --location "$REGION" \
  --format='table(name,httpRequest.url)'
# 确认旧目标任务已处理后执行以下清理。
legacy_account="editear-dispatch@$PROJECT_ID.iam.gserviceaccount.com"
gcloud --project "$PROJECT_ID" run services delete editear-dispatcher --region "$REGION"
gcloud --project "$PROJECT_ID" run jobs remove-iam-policy-binding editear-worker --region "$REGION" \
  --member="serviceAccount:$legacy_account" --role=roles/run.jobsExecutorWithOverrides
gcloud --project "$PROJECT_ID" storage buckets remove-iam-policy-binding "gs://${BUCKET:-$PROJECT_ID-editear-media}" \
  --member="serviceAccount:$legacy_account" --role=roles/storage.objectUser
gcloud --project "$PROJECT_ID" projects remove-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:$legacy_account" --role=roles/datastore.user --condition=None
gcloud --project "$PROJECT_ID" iam service-accounts disable "$legacy_account"
```

## 上线验证

1. 使用两个不同 Firebase 账户验证节目的所有权检查、无权限的任务和媒体访问；验证匿名、Firebase 用户 Token 和其他 Google 身份无法调用内部调度接口，Cloud Tasks 和 Cloud Scheduler 实际调用成功。
2. 上传所有支持格式，核对续传、签名 URL Range 请求与过期续签，验证 180 分钟和 1 GiB 上限。
3. 在任务执行期间取消、重复提交、停止 Job 或重启 worker，核对 attempt fencing、缓存复用和恢复。
4. 验证删除节目、删除版本及 90 天音频保留策略，检查 GCS lifecycle 和 soft delete 设置，确认相关转录、反馈和历史内容的实际清理。
5. 核对模型端点、OpenRouter 用量记录、Cloud Run 运行时长和 Storage 费用，配置预算告警。通过 `EDIT_EAR_MAX_ACTIVE`、`EDIT_EAR_MAX_GLOBAL_JOBS`、`EDIT_EAR_DAILY_COMPARISONS`、`EDIT_EAR_DAILY_MINUTES`、`EDIT_EAR_DAILY_UPLOAD_BYTES` 可调整额度。
6. 使用真实的四语评测集验证 [发布门槛](../evaluation/README.md)，记录具体云端部署版本及回滚镜像 digest。

生产部署设置 `ENVIRONMENT=production` 和 `RELEASE_MANIFEST`，脚本先运行 PRD 发布门禁。Firebase App Hosting 生产 rollout 同样需要验收记录。回滚时使用上一次通过验收的镜像 digest 和固定模型路由，保留已完成的审核结果。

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
