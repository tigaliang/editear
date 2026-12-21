# EditEar 技术方案与架构设计

> 版本 v0.1 ｜ 2026-12-18 ｜ 配套文档：`docs/EditEar-PRD.md`
> 部署约束：**前端 Firebase App Hosting；后端 Google Cloud Run**

---

## 0. 文档边界与来源

本文件把「调研播客终稿对比产品前景」会话中分散在调研报告、功能设计、技术难点分析、波形 vs 内容对比讨论里的技术结论，抽取为一份独立、可落地的技术文档，并按指定的云端部署架构补齐工程化设计。

| 内容 | 来源 |
|---|---|
| 六段处理链路、AI 依赖分布、五大技术难点 | 会话《技术难点 / 纯本地应用是否依赖 AI 模型》 |
| 模型与硬件实测数据、中文场景选型结论 | 同上 + 会话内 9 组检索结果 |
| ASR + 强制对齐 + 序列 diff + 时间戳映射的主路线 | 会话《前景研判》第四节；PRD v0.1 原第 7 节（已移至本文档，PRD v0.2 起只写需求） |
| 「文本判差异、波形做导航、音频做试听」的分层决策 | 会话《为什么不做波形对比》 |
| 首发 4 种内容语言与同步交付范围 | PRD v0.3 §4（范围决策），对应本文档 §5.4 |
| 前后端技术栈、API、数据模型、CI/CD、成本与伸缩 | 本次按 Firebase App Hosting + Cloud Run 架构新增设计 |

**一句话技术结论**：产品承诺是「告诉你改了什么」，因此必须走到语义层——转录 + 词级对齐 + 文本 diff 是主线，波形只做定位导航，音频只做试听载体。全链路只有 **ASR 转录** 和 **强制对齐** 两个环节强依赖 AI 模型，其余均为确定性算法。

---

## 1. 系统架构总览

```
┌────────────────────────── Firebase App Hosting ──────────────────────────┐
│  Next.js (TypeScript) 前端                                                │
│  · 双版上传 / 改动清单 / 波形对照 / 文字稿双栏 / A-B 试听 / 验收反馈     │
│  · Firebase Auth 登录 → ID Token                                          │
└───────────┬──────────────────────────────┬───────────────────────────────┘
            │ HTTPS (ID Token)              │ 签名 URL 直传（不经后端）
            ▼                               ▼
┌───────────────────────┐      ┌───────────────────────────────────────────┐
│ Cloud Run · api        │      │ Cloud Storage                              │
│ FastAPI (Python)       │◄────►│ gs://<bucket>/{uid}/{jobId}/v1,v2,assets │
│ 鉴权 / 任务 / 查询      │      │ 原始音频、切片、波形峰值、diff 结果 JSON  │
└───────────┬───────────┘      └───────────────────────────────────────────┘
            │ 发布任务（Pub/Sub）
            ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ Cloud Run Jobs · worker（长任务，可挂 NVIDIA L4 GPU）                    │
│ ffmpeg/VAD → ASR → 强制对齐 → 文本 diff → 时间轴映射 → 结果落盘         │
└───────────┬──────────────────────────────────────────────────────────────┘
            ▼
      Firestore：job 状态 / 改动条目 / 标记状态 / 验收反馈
```

**架构决策**

| 决策 | 理由 |
|---|---|
| 前端与后端彻底分离在两个托管产品上 | 满足指定部署约束；App Hosting 负责 Web 交付与 CDN，Cloud Run 负责重计算，互不影响扩缩容 |
| 长音频处理放 Cloud Run Jobs 而非同步请求 | 一小时节目两版音频的转录 + 对齐在 CPU 上需 20–40 分钟，远超同步 API 的合理超时；Jobs 支持长时运行与重试 |
| 音频文件走 GCS 签名 URL 直传 | 播客单集常达 100–500 MB，避免 Cloud Run 请求体大小限制与流量费用 |
| 结果存 GCS JSON + 状态存 Firestore | 大结果对象不塞进数据库；Firestore 承担前端实时订阅（onSnapshot） |
| Firebase Auth 作为统一身份 | App Hosting 原生集成，Cloud Run 侧用 Admin SDK 校验 ID Token，无需自建会话体系 |

---

## 2. 前端技术栈（Firebase App Hosting）

| 层 | 选型 | 说明 |
|---|---|---|
| 框架 | **Next.js (App Router) + TypeScript** | Firebase App Hosting 一等支持的框架，自动构建、SSR、CDN 与 GitHub 集成 |
| 样式 | Tailwind CSS + CSS Variables | 沿用原型已验证的深色专业工作台风格（分层 surface / border，三色语义色） |
| 波形 | **WaveSurfer.js v7**（或 peaks.js） | 双版本波形、改动区段着色、点击定位；波形数据用后端预生成的峰值数组，避免浏览器解码整集 |
| 音频播放 | HTML5 Audio / Web Audio API | A/B 无缝切换、只循环改动前后约 5 秒上下文 |
| 状态 | Zustand + TanStack Query | 前端交互状态与服务端 job 状态分离 |
| 实时更新 | Firebase JS SDK（Firestore `onSnapshot`） | 订阅 job 进度与 diff 结果，替代轮询 |
| 鉴权 | Firebase Auth（Google / Email Link） | 面向海外主播优先 Google 登录 |
| 上传 | GCS 签名 URL + 分片/断点续传 | 展示上传进度，大文件直传 |
| 图标/字体 | lucide-react / DM Sans + JetBrains Mono | 与已交付原型保持一致 |
| 测试 | Vitest + Playwright | 改动清单、试听交互的回归 |

**前端核心视图（对应 PRD P0 七项）**

1. `NewComparison`：上传 V1 / V2、命名版本、提交任务
2. `DiffWorkspace`：左侧改动清单（按时间排序、三色标注、状态标记 待确认/已确认/有问题），顶部筛选
3. `WaveformTimeline`：双版本波形 + 改动区段色块，点击定位跳播
4. `TranscriptDiff`：双栏文字稿对照（删除线 + 新增高亮），点词跳转音频
5. `ABPlayer`：A/B 切换、5 秒上下文循环、键盘快捷键（`←/→` 切条目、空格播放）
6. `FeedbackExport`：一键汇总「有问题」条目为结构化反馈（含时间码、新旧对照），复制 / 导出

**App Hosting 配置要点**

- `apphosting.yaml` 声明 `runConfig`（`minInstances` / `maxInstances` / `concurrency` / `cpu` / `memoryMiB`）与环境变量（后端 API 基址、Firebase 配置）。
- 密钥类配置用 **Secret Manager** 引用，不写入源码或 `apphosting.yaml` 明文。
- 连接 GitHub 仓库，push 触发自动构建与 rollout；每 PR 可生成预览渠道。
- 自定义域与 SSL 由 App Hosting 托管；设置 `Cache-Control` 让静态资源走 CDN。

---

## 3. 后端技术栈（Google Cloud Run）

| 层 | 选型 | 说明 |
|---|---|---|
| 语言/运行时 | **Python 3.12** | ASR / 对齐生态（FunASR、faster-whisper、WhisperX、pyannote）全在 Python |
| API 服务 | **FastAPI + Uvicorn + Pydantic v2** | `api` 服务，轻量、鉴权、任务编排、结果查询 |
| 计算 Worker | **Cloud Run Jobs**（容器化 Python CLI） | `worker` 任务，逐阶段执行并写 checkpoint |
| 音频处理 | **ffmpeg + silero-vad / WebRTC VAD** | 统一转码为 16 kHz mono WAV；VAD 切静音、分批 |
| ASR | FunASR SenseVoice / faster-whisper（见 §5） | 主模型 + 兜底模型 |
| 强制对齐 | WhisperX（wav2vec2）/ MFA / 字符级对齐 | 产出词级或字符级时间戳 |
| 说话人分离 | FunASR cam++（中文）/ pyannote（多语） | 多人播客必需 |
| diff 引擎 | `difflib.SequenceMatcher` + `rapidfuzz` 相似度 | 确定性算法，无 AI 依赖；过滤填充词、置信度过滤 |
| 波形峰值 | `numpy` + ffmpeg `astats` | 预生成峰值数组供前端渲染 |
| 编排 | **Pub/Sub + Cloud Run Jobs**（或 Cloud Tasks） | 任务入队、重试、死信队列 |
| 数据 | Firestore（状态/条目）+ Cloud Storage（音频/结果） | 见 §6 |
| 密钥 | Secret Manager + 服务账号最小权限 | HF token、签名密钥等 |
| 可观测 | Cloud Logging / Trace / Monitoring + Sentry | 结构化日志含 `jobId`、阶段、耗时、模型版本 |
| 容器基础镜像 | `python:3.12-slim` + 系统 ffmpeg；GPU 变体用 CUDA 基础镜像 | 模型权重在构建期烘焙进镜像或启动时从 GCS 拉取，避免冷启动下载 |

**建议目录结构**

```
backend/
├── app/
│   ├── main.py              # FastAPI 入口
│   ├── auth.py              # Firebase ID Token 校验
│   ├── routes/              # comparisons / jobs / feedback
│   ├── schemas.py           # Pydantic 契约
│   └── gcs.py               # 签名 URL、结果读写
├── worker/
│   ├── run_job.py           # Cloud Run Job 入口
│   ├── stages/
│   │   ├── 01_preprocess.py    # ffmpeg + VAD
│   │   ├── 02_asr.py           # ASR + 说话人分离
│   │   ├── 03_align.py         # 强制对齐
│   │   ├── 04_diff.py          # 语义级 diff + 假阳性过滤
│   │   ├── 05_timeline.py      # 双向锚点映射
│   │   └── 06_assets.py        # 波形峰值 / 试听切片
│   └── checkpoint.py
├── Dockerfile.api
├── Dockerfile.worker
└── pyproject.toml
```

**API 契约（v1）**

| 方法 | 路径 | 作用 |
|---|---|---|
| `POST` | `/v1/comparisons` | 创建对比，携带 `language`（自动识别结果或用户指定），返回 `jobId` 与两个 GCS 签名上传 URL |
| `POST` | `/v1/comparisons/{jobId}/start` | 校验文件就绪后发布 Pub/Sub 任务 |
| `GET` | `/v1/comparisons/{jobId}` | 查询状态与进度（前端主要靠 Firestore 订阅） |
| `GET` | `/v1/comparisons/{jobId}/diff` | 返回改动清单与文字稿对照 |
| `PATCH` | `/v1/comparisons/{jobId}/changes/{changeId}` | 标记 待确认 / 已确认 / 有问题 |
| `POST` | `/v1/comparisons/{jobId}/feedback` | 生成结构化验收反馈（复制 / CSV / JSON） |

---

## 4. 核心处理链路

来自会话的技术链路图结论：**六个环节，只有两处强依赖 AI 模型。**

| # | 环节 | 类型 | 关键实现 | 主要难点 |
|---|---|---|---|---|
| 1 | 音频解码 + VAD | 确定性 | ffmpeg 转 16 kHz mono；silero-vad 切静音、分批 | 长音频性能 |
| 2 | **ASR 转录** | **AI 模型** | FunASR SenseVoice / faster-whisper，产出带时间戳文本 | 两版独立转录不一致 → 假阳性 |
| 3 | **强制对齐** | **AI 模型** | WhisperX（wav2vec2）/ MFA；中文用字符级 | 词级时间戳漂移 |
| 4 | 文本 diff | 确定性 | SequenceMatcher + 相似度阈值 + 填充词过滤 | 增删改三分类、实质改动判定 |
| 5 | 时间轴映射 | 确定性 | 为每处改动记录 `(V1时间, V2时间)` 双向锚点 | 删段落后时间码整体前移 |
| 6 | 试听渲染 | 确定性 | 波形峰值数组 + 5 秒上下文切片 + A/B 同步 | 双版本播放进度同步 |

可选 AI 环节：**说话人分离**（多人播客）、**LLM 改动重要性判定 / 反馈润色**（P1，非 MVP 必需）。

**为什么必须走到语义层（设计决策，不可回退）**

- 剪辑师返稿几乎必然做降噪、EQ、响度统一、压缩、转码、去口水音、垫音乐——**每一个采样点都不同**，波形对比会「整集飘红」，等于什么都没说。
- 波形对齐后只能给出「12:34 有差异」，主播仍要自己听才知道改了什么；而产品第三层承诺的是一键生成「第 3 处：把『两百万』改成『两千万』，请确认数据来源」这类**可交接的结构化结论**，只有文本层给得出。
- V2 删掉一段后所有采样点错位，波形只能靠 DTW 硬拉；文本序列 diff 天然处理增删，对齐单位是「词」这个语义锚点。
- 分工：**文本判差异、波形做导航、音频做试听**。波形对比不进主线，可作为 P1 辅助检测（母带处理差异、爆音/削波、非语音段误伤）。

---

## 5. 模型选型

### 5.1 候选与实测数据（来自会话调研）

**ASR**

| 模型 | 体积 / 内存 | 性能参考 | 中文表现 | 适用 |
|---|---|---|---|---|
| **FunASR / SenseVoice** ⭐ | 449 MB | CPU 约 20× 实时 | **CER 8.01%** | 中文播客首选，内置 cam++ 说话人分离 |
| faster-whisper (CTranslate2, int8) | small int8 峰值 ~995 MB–1.5 GB | Xeon 8 线程 13 分钟音频 ≈ 2m04s（≈6.3× 实时）；i7-12700K batch=8 约 51s | large-v3-turbo CER ~23% | 服务端主力 / 英文多语兜底，比原版 Whisper 快 4 倍且更省内存 |
| whisper.cpp | tiny 273 MB / small 852 MB / medium 2.1 GB / large 3.9 GB | 1 GB RAM 起，纯 C/C++，Metal/Core ML / CUDA / OpenVINO / WASM | base 31% / small 22% | 边缘/端侧、未来纯本地版 |
| Whisper (原版) | large ~3.9 GB | 基准慢 | 一般 | 不推荐服务端 |
| whisper.cpp 中文对比 | — | — | 明显弱于 FunASR | 中文场景不首选 |

**GPU 参考**：V100S，13 分钟音频 `large-v2` → faster-whisper fp16 约 54s / 4755 MB VRAM；int8 约 59s / 3091 MB VRAM。Apple Silicon Core ML 编码器比纯 CPU 快 3 倍以上。

**强制对齐**

| 方案 | 说明 |
|---|---|
| **WhisperX**（wav2vec2 对齐模型） | 41 语言，<8 GB 显存，`offline-whisperx` 已证明完全离线可行；词级时间戳，MVP 首选 |
| Montreal Forced Aligner (MFA) | 成熟、可离线，中文需字符集/词典配置 |
| FuseAlign（Descript, 2026） | transformer、毫秒级、抗真实 ASR 错误；论文级方案，可作长期演进方向 |
| LLM-ForcedAligner（ACL 2026） | 同上，观察名单 |
| 中文字符级对齐 | 中文无天然词边界，需 CIF / 中文 wav2vec2 字符级对齐 |

**说话人分离**：FunASR 内置 **cam++**（中文省事，无需额外 token）；`pyannote` 需 HuggingFace token 与协议接受，多语场景使用。

### 5.2 推荐组合

| 环节 | MVP 选型 | 理由 |
|---|---|---|
| ASR（中文） | **FunASR SenseVoice** | 中文 CER 8% vs whisper.cpp small 22%，CPU 20× 实时，449 MB，内置说话人分离 |
| ASR（英语 / 西语 / 葡语） | **faster-whisper large-v3-turbo int8** | Whisper 系多语覆盖，精度与显存平衡，CTranslate2 生态成熟；按语言路由到 CPU 或 GPU Job 池（见 §5.4） |
| 强制对齐 | **WhisperX（wav2vec2）**，中文走字符级 | 把 Whisper 注意力估计的时间戳（可能漂移 1s+）修正到 ~10–30 ms；**对齐模型需按语言配置，见 §5.4** |
| 说话人分离 | cam++ / pyannote | 区分主持人与嘉宾，否则 diff 结果是一锅粥 |
| diff 判定 | SequenceMatcher + rapidfuzz 相似度 + 置信度过滤 | 确定性、可解释、可回放 |
| 改动重要性 / 反馈润色（P1） | 轻量 LLM（Gemini Flash 级） | 会话指出「哪个改动是重要的」这类判断可能需要 LLM，非 MVP 必需 |

### 5.3 准确率关键策略（会话第一难点，最致命）

两版各自跑 ASR，同一个词可能识别成不同文本（数字、专有名词、口头禅），diff 会把**识别噪声误判成剪辑改动**。这不是靠换 diff 算法能解决的，必须从流程上处理：

1. **共享词表 / initial prompt** 约束两版识别一致；
2. diff 前做**置信度过滤**，低置信度词不参与改动判定；
3. **关键方案：不做两次独立转录，而是用一版的转录去对齐另一版**（forced alignment），只标记真正发音不同的部分——这正是 FuseAlign 那类技术要做的事；
4. **假阳性过滤**：区分内容变化与音质变化（响度、转码、降噪），只报内容改动；
5. 过滤填充词、语气词（「这个……呃……这个产品」不应算改动），只报告**会影响内容的实质改动**。

### 5.4 多语言覆盖矩阵（对应 PRD v0.3 §4）

PRD v0.3 首发 4 种内容语言**同步交付、统一上线**，其余语言不在本次范围。架构按语言路由模型与对齐资源，4 语配置与测试集是并行任务，无串行依赖：

| 语言 | ASR 主选 | 对齐资源 | 需并行解决的关键点 |
|---|---|---|---|
| 英语 | faster-whisper large-v3-turbo int8 | 英文 wav2vec2（WhisperX 默认成熟） | 多口音；数字/金额/品牌名改动的漏标率 |
| 西班牙语 | 同上 | 西语对齐模型 | 拉美 / 西班牙变体；西英混合（code-switching）不得被误报为「替换」 |
| 葡萄牙语 | 同上 | 葡语对齐模型 | 巴西变体、鼻化元音与口语缩略的误报 |
| 中文 | FunASR SenseVoice | 中文字符级对齐（CIF / 中文 wav2vec2） | 无词边界下的语义锚点；同音字与「两百万→两千万」类数字改动 |

工程约束：

- **对齐模型是最可能的硬瓶颈**：WhisperX 的词级对齐依赖语言专属 wav2vec2 模型，并非所有转录语言都有对应对齐资源。4 语并行开发时，需在开发初期就逐语确认对齐模型可用性与时间戳精度（目标 ~10–30 ms）；若无可用模型，需准备替代对齐路径（如 MFA 语言模型或字符级方案），否则会卡住整包发布。
- **按语言路由**：中文 FunASR 在 CPU 上即可 20× 实时，其余语言用 faster-whisper；按语言把任务路由到 CPU Job 池或 GPU Job 池以控成本（见 §7.2）。4 语共存意味着镜像需预置全部模型权重或按需拉取并缓存。
- **语种识别**：任务入队前判定语言，失败时由用户在前端指定；`POST /v1/comparisons` 携带 `language`，结果对象记录 `language` 与 `modelVersions`，保证可回放（见 §6）。
- **语料与阈值按语言隔离**：共享词表 / initial prompt、填充词表、置信度阈值、相似度阈值均按语言独立配置，不得复用中文或英语默认值。
- **统一发布门禁**：4 语各自在真实返稿测试集上达到 PRD §10 的语言级准确率基线后**整包发布**；任一语言未达标则整包不发布，补齐后统一上线。质量靠门禁保障，不靠拆排期。

---

## 6. 数据模型与结果契约

**Firestore**

```
users/{uid}
comparisons/{jobId}
  ├─ ownerUid, name, language, status: uploaded|queued|running|done|failed
  ├─ v1: {gcsPath, durationSec, name}, v2: {...}
  ├─ progress: {stage, percent}, modelVersions, createdAt, finishedAt
  └─ changes/{changeId}
       ├─ type: added|deleted|replaced
       ├─ v1Span: {startMs, endMs, text}, v2Span: {...}   # 双向锚点
       ├─ confidence, speaker, status: pending|confirmed|issue
       └─ note
feedbacks/{jobId}: {items, generatedAt, exportedFormat}
```

**GCS 结果对象** `gs://<bucket>/{uid}/{jobId}/result.json`

```json
{
  "jobId": "…",
  "language": "es",
  "modelVersions": {"asr": "large-v3-turbo-int8", "align": "whisperx-wav2vec2-es"},
  "durationMs": {"v1": 2700000, "v2": 2684000},
  "transcripts": {"v1": [{"t": 12340, "text": "两百万", "conf": 0.94, "speaker": "A"}], "v2": []},
  "changes": [
    {"id": "c3", "type": "replaced", "v1": [12340, 12880], "v2": [12310, 12850],
     "oldText": "两百万", "newText": "两千万", "confidence": 0.91, "speaker": "A"}
  ],
  "waveformPeaks": {"v1": "assets/v1.peaks.json", "v2": "assets/v2.peaks.json"},
  "clips": {"c3": "assets/c3-v1.wav"}
}
```

`changes` 中同时携带 `(V1时间, V2时间)` 双向锚点，直接对应会话指出的**时间轴映射**难点：V2 删段后后续时间码前移，改动清单与试听必须能分别按各自版本定位。

---

## 7. 部署方案

### 7.1 前端 — Firebase App Hosting

```yaml
# apphosting.yaml（示意）
runConfig:
  minInstances: 0
  maxInstances: 10
  concurrency: 80
  cpu: 1
  memoryMiB: 512
env:
  - variable: NEXT_PUBLIC_API_BASE_URL
    value: https://api-<hash>.run.app
  - variable: NEXT_PUBLIC_FIREBASE_PROJECT_ID
    value: editear-prod
# 注意：HF_TOKEN 等密钥绝不放在前端 env；仅由 Cloud Run 侧通过 Secret Manager 引用。
```

- 在 Firebase 控制台创建 App Hosting 后端，绑定 GitHub 仓库与分支；push 即构建、rollout。
- 自定义域 + 托管 SSL；静态资源 CDN 缓存。
- 环境变量走 Secret Manager 引用；Firebase Web 配置本身可公开，但 **API 基址与任何 token 不能硬编码进客户端包**。
- 预览渠道用于 PR 验收；生产 rollout 支持回滚。

### 7.2 后端 — Google Cloud Run

**api 服务（同步请求，短耗时）**

```bash
gcloud run deploy editear-api \
  --source ./backend \
  --dockerfile Dockerfile.api \
  --region us-central1 \
  --no-allow-unauthenticated \
  --min-instances 0 --max-instances 20 \
  --cpu 1 --memory 1Gi \
  --set-secrets HF_TOKEN=editear-hf-token:latest \
  --service-account editear-api@<project>.iam.gserviceaccount.com
```

- `--no-allow-unauthenticated`：由 Firebase Auth ID Token + Cloud Run IAM 双重控制；FastAPI 用 `firebase-admin.verify_id_token` 校验。
- 服务账号最小权限：仅该 GCS bucket 的 `objectAdmin`（签发签名 URL）、Firestore 读写、Pub/Sub `publisher`、Secret Manager `accessor`。

**worker（Cloud Run Jobs，长耗时 / GPU）**

```bash
gcloud run jobs create editear-worker \
  --image <region>-docker.pkg.dev/<project>/editear/worker:latest \
  --region us-central1 \
  --gpu 1 --gpu-type nvidia-l4 \
  --cpu 4 --memory 16Gi \
  --task-timeout 60m \
  --max-retries 2 \
  --set-secrets HF_TOKEN=editear-hf-token:latest
```

- 用 **Pub/Sub → Eventarc → Cloud Run Jobs 执行**（或 Cloud Tasks 触发 `jobs run`），消息体只带 `jobId`，音频从 GCS 读取。
- GPU 配置用于 `faster-whisper large-v3-turbo` / WhisperX 对齐；中文 FunASR SenseVoice 在 CPU 上即可 20× 实时，因此**可按语言路由到无 GPU 的 CPU Job 池以控成本**。GPU 配额与可用区域需按当前 GCP 文档核对。
- 每阶段写 checkpoint 到 Firestore/GCS，失败重试从断点继续，避免一小时音频全量重算。
- `--task-timeout` 覆盖「一小时节目两版 + 对齐 + diff」的 CPU 20–40 分钟 / GPU 8–10 分钟估算。
- 冷启动优化：模型权重烘焙进镜像或挂载 GCS FUSE 缓存，避免每次任务下载数 GB 模型。

**GCS / Firestore / 网络**

- Bucket 开启统一项目级访问、CORS 允许 App Hosting 域名的 PUT；签名 URL 有效期 15–30 分钟。
- 生命周期规则：原始音频 30 天后转 Nearline，90 天删除；结果 JSON 保留更久（用户可导出）。
- Firestore 安全规则：仅 `ownerUid` 可读写自己的 `comparisons`；worker 用 Admin SDK 绕过规则。
- 生产环境建议为 worker 配置 **Serverless VPC Access + Cloud NAT**（若需访问 HuggingFace 拉模型），并限制出站。

### 7.3 CI/CD

| 触发 | 动作 |
|---|---|
| push 到 `main`（`frontend/`） | Firebase App Hosting 自动构建 + rollout |
| push 到 `main`（`backend/`） | Cloud Build 构建 `api` / `worker` 镜像 → Artifact Registry → `gcloud run deploy` / `jobs update` |
| PR | 前端预览渠道 + 后端 staging 服务（独立 GCS bucket / Firestore 命名空间） |
| 模型版本变更 | 独立 tag 镜像，灰度 job 对比准确率后再切流 |

### 7.4 环境与成本

| 环境 | 前端 | 后端 |
|---|---|---|
| dev | App Hosting 预览渠道 | Cloud Run staging，`min=0`，CPU-only |
| prod | App Hosting 生产 | `api` 常驻 0–20 实例；`worker` 按任务启动，中文 CPU 池 / 多语 GPU 池 |

成本主要来自 **worker 计算时长**（一小时节目两版）。控成本手段：VAD 先切静音减少有效音频、按语言路由 CPU/GPU、`min=0` 闲时归零、checkpoint 避免重算、GCS 生命周期清理。面向海外订阅（PRD 建议 $10–30/月）时，需在 MVP 阶段实测单集计算成本并验证毛利。

---

## 8. 技术难点与对策汇总

| 难点（会话按难度排序） | 对策 |
|---|---|
| **1. 两版独立转录的一致性（最致命）** | 共享词表 / initial prompt、置信度过滤、用一版转录对齐另一版（forced alignment） |
| **2. 增删改判定（语义级 diff）** | 序列对齐 + 相似度阈值，而非逐字比对；过滤填充词语气词；只报实质改动 |
| **3. 时间轴映射** | 每处改动记录 `(V1时间, V2时间)` 双向锚点；试听按各自版本定位 |
| **4. 说话人分离（多人播客必需）** | FunASR cam++（中文）/ pyannote（需 HF token）；否则 diff 结果是一锅粥 |
| **5. 长音频性能** | VAD 切静音、分批处理、Cloud Run Jobs 长任务 + checkpoint、GPU 池 |
| **附带：中文特性** | 无天然词边界 → 字符级对齐；同音字、专有名词/数字敏感 → 置信度过滤与共享词表 |
| **附带：假阳性** | 区分内容变化与音质变化（响度、转码、降噪），「只比内容、不比音质」 |

**设备/规格参考（会话实测，用于校准 Cloud Run 规格）**

| 档位 | 内存 | 模型 | 参考表现 |
|---|---|---|---|
| 轻量 | 4–8 GB CPU | whisper.cpp small int8 | 峰值约 1 GB，1 小时音频需数十分钟 |
| 标准 | 16 GB，8 核 / Apple Silicon | faster-whisper small/medium int8 | 13 分钟音频约 2 分钟，内存 1–1.5 GB |
| 高性能 | 16 GB + 8 GB 显存 | large-v2 int8 + 说话人分离 | 13 分钟音频约 1 分钟，显存约 3 GB |
| 中文优选 | CPU 即可 | FunASR SenseVoice，449 MB | 约 20× 实时，CER 8.01% |

本地版结论（保留作备选路线）：纯本地桌面应用成立，最低 8 GB 内存 + 现代 4 核 CPU 可跑，安装包内置 500 MB–1.5 GB 量化模型；音频不出本机，恰是主播处理未发布内容时最在意的隐私点。**本版按指定要求采用云端架构，因此需在隐私上另做补偿**：传输加密、私有 bucket、签名 URL 短时效、明确的删除策略与「不用于模型训练」承诺。

---

## 9. 验证计划与演进

1. **Wizard-of-Oz 验证**：用 WhisperX + diff 跑真实返稿，量化「确认改动」耗时与准确率，再投入完整产品开发（PRD §9）。
2. **多语言准确率基线**：4 语并行各构造真实返稿测试集（含关键数字 / 专有名词改动），测漏标率 / 误标率；开发初期就逐语确认对齐模型可用性与时间戳精度（§5.4），全部达到 PRD §10 基线后整包发布。
3. **P1 演进**：批量导出 CSV/JSON、剪辑师协作端、版本命名归档、各语言口语 diff 优化与更多语言扩展、Descript/Audome 导入导出集成、波形辅助检测（母带/爆音/非语音段）。
4. **模型演进**：关注 FuseAlign、LLM-ForcedAligner 等对齐方案，用于替换「两版独立转录」这一准确性瓶颈。

---

## References

- [FuseAlign: Forced Alignment in the Wild (Descript, 2026)](https://arxiv.org/pdf/2609.33650)
- [WhisperX forced alignment explained](https://whipscribe.com/blog/whisperx-forced-alignment-guide-2026)
- [offline-whisperx — 完全离线流水线](https://github.com/fferreyra65/offline-whisperx)
- [WhisperX 本地化部署指南 — 乐奇 Rokid](https://openrokid.csdn.net/6a96b55dcfaaf25b1f4b8dcc.html)
- [faster-whisper — CTranslate2 实现与基准](https://github.com/gzlwz/faster-whisper)
- [faster-whisper 本地转写教程 — bitanoworks](https://bitanoworks.com/faster-whisper-local-transcription-guide)
- [whisper.cpp — LowSpec AI](https://lowspechq.com/tools/whisper-cpp)
- [Whisper.cpp 本地离线语音识别 — X-CMD](https://cn.x-cmd.com/install/whisper.cpp)
- [FunASR vs Whisper 详细对比](https://www.funasr.com/vs-whisper.html)
- [FunASR 跑进 llama.cpp：中文 CER 对比](https://www.funasr.com/blog/funasr-llama-cpp-whisper-cpp-alternative.html)
- [TrackSurfer — DiffScription 对齐与校对](https://www.tracksurfer.io/)
- [voxANN Align — 脚本与录音对齐 QC](https://www.voxann.com/align)
- [sounddiff: git diff for audio – PyPI](https://pypi.org/project/sounddiff) · [MKDiff 在线音频对比](https://mkdiff.com/zh/audio-diff)
- [Descript Version history](https://help.descript.com/working-in-projects/version-history)
- Firebase App Hosting / Cloud Run / Cloud Run Jobs 官方文档（部署参数以当前版本为准）
