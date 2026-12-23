# EditEar · 技术方案与架构设计

> 版本 v0.3 ｜ 配套文档 [EditEar-PRD.md v0.4](EditEar-PRD.md)
> 部署约束：前端 Firebase App Hosting；后端 Google Cloud Run。
> 模型供应商：OpenRouter，统一负责云端模型调用、路由和用量计费。
> 当前阶段：工程 MVP 与发布准备。真实四语样本准确率、延迟、成本和生产配置仍待实测。

## 1. 设计目标与技术决策

EditEar 的核心技术目标是从两份长音频中识别真实内容变化，并为每一项结果提供双版本时间码、可重放音频和可核验的转录证据。它也需要识别检测能力有限的区域，供用户完成内容验收。

| 决策 | 方案 |
|---|---|
| 差异检测 | 声学片段匹配、独立 ASR、局部强制对齐及文本序列 diff 联合判定 |
| 时间轴 | 保留原文件的绝对毫秒时间，使用片段映射，支持插入、删除、替换和移动 |
| 结果 | 可解释的内容改动、可信度、不确定区间、审核状态与反馈 |
| 连续返稿 | 节目和不可变版本分别建模，已分析版本复用转录及资产 |
| 修改要求 | 轻量结构化输入与候选内容匹配，用户确认生效 |
| 语言 | 英语、西班牙语、葡萄牙语、中文并行验证，全部达标统一上线 |
| 模型供应商 | OpenRouter 统一接入语音转录、局部复识别以及后续 LLM 能力；模型 ID 和路由策略通过后端配置管理 |
| 算法验证 | 首先比较快速双 ASR 基线与声学证据增强方案；验证效果后完成云端产品 |
| 部署 | App Hosting 前端、合并业务 API 与任务调度的 Cloud Run 服务、独立 Cloud Run Worker Job、Cloud Storage、Firestore；由 OpenRouter 提供云端推理，worker 负责音频处理、声学匹配与时间对齐 |

原方案的两次独立转录容易把 ASR 结果差异当成真实剪辑。强制对齐可以提供给定文本的时间位置，但真实新增和替换仍需要独立识别。声学匹配在同源剪辑中能够提供独立于转录的证据。

## 2. 总体架构

```mermaid
flowchart TD
    U[浏览器 · Next.js / Firebase App Hosting] -->|Firebase ID Token| A[Cloud Run API · FastAPI]
    U -->|续传会话 URI · 直传| G[(Cloud Storage)]
    U -->|Firestore 只读订阅| F[(Firestore)]
    A --> G
    A --> F
    A -->|持久化任务意图 · Cloud Tasks| T[任务队列]
    T -->|Google OIDC · /internal/dispatch| A
    A -->|Cloud Run Jobs API| W[独立 CPU / GPU Worker Job]
    W --> G
    W --> F
    W -->|统一模型 API · Bearer Key| P[OpenRouter · STT / LLM]
    S[Cloud Scheduler · 恢复未完成调度] -->|Google OIDC · /internal/recover| A
```

- API 负责鉴权、文件准备、节目和版本、比较请求、审核写入、报告生成，以及任务分发、取消执行与定期恢复。后台计算由独立 Cloud Run Worker Job 异步执行。
- Cloud Storage 保存原始音频、标准化播放资产、声学特征、转录、波形和机器分析结果。Firestore 保存小型状态、索引、改动及审核记录。
- API 内的调度模块按语言和分析配置分发任务。自动语种请求可通过 OpenRouter 多语 STT 识别，再在任务内采用对应语言配置。默认 CPU worker 完成音频分析及模型 API 调用，按本地对齐实测结果评估 GPU 资源。
- worker 内的共享 OpenRouter 客户端集中处理模型调用、能力检查、路由、超时、错误及用量统计。浏览器仅访问 EditEar 自身 API。模型商的切换通过 OpenRouter 配置完成，声学匹配、时间轴、审核状态和结果融合由 EditEar 控制。
- 浏览器使用 Firebase Auth ID Token 调用业务 API，由 FastAPI 验证 Firebase token 及资源所有权。Cloud Tasks 和 Cloud Scheduler 通过 Google 签名的 OIDC ID Token 调用同一服务的内部调度路由，由应用层验证受众、有效期和专用服务账号身份。
- 浏览器直传文件和读取短期授权媒体 URL，API 不代理整集音频。

## 3. 技术栈与前端工作台

| 层 | 选型与责任 |
|---|---|
| Web | Next.js App Router + TypeScript，Firebase App Hosting |
| UI | Tailwind CSS + CSS Variables；遵循根目录 [DESIGN.md](../DESIGN.md) 的 Linear-inspired 设计规范 |
| 多语言 | next-intl 或同类方案，覆盖 `en`、`es`、`pt`、`zh`；Intl 格式化日期及数字 |
| 波形 | WaveSurfer.js v7 或 peaks.js，使用服务端生成的多分辨率 peaks |
| 音频播放器 | HTMLMediaElement，按双轴时间索引 seek；按需使用 Web Audio 实现预加载、切换和循环 |
| 状态 | TanStack Query 管理 API，Firestore onSnapshot 管理任务状态，局部交互状态优先 React/Zustand |
| 鉴权 | Firebase Auth，Google / Email Link；用户登录后才能上传或读取私有节目 |
| API | Python + FastAPI + Uvicorn + Pydantic；Python 版本以选用模型依赖兼容性测试决定，优先 3.11/3.12 |
| 音频处理 | ffmpeg/ffprobe、NumPy/SciPy、Silero VAD，声学特征和片段匹配原型 |
| 云端模型供应商 | OpenRouter，Python `httpx` 共享客户端；STT 与后续 LLM 使用同一 API 基址和项目凭证 |
| ASR | OpenRouter Speech-to-Text API，首选实验模型 `openai/whisper-large-v3`，对照 `openai/whisper-large-v3-turbo` 及具备词级时间戳的其他候选 |
| 时间对齐 | 优先使用 STT 的分段、词级时间戳；局部强制对齐采用 worker 内的 WhisperX 对齐模块或兼容 CTC 工具 |
| 说话人 | 优先评估 OpenRouter STT 的说话人分离能力；按需采用本地 cam++ / pyannote 辅助建立时间轴，质量不足时显示未知说话人 |
| 任务调度 | Cloud Tasks、Cloud Scheduler、FastAPI 内部调度路由、独立 Cloud Run Worker Job、Firestore 持久化任务状态 |
| 测试 | pytest / Vitest / Playwright，按 PRD §9 构建标注数据与回归评估 |

### 3.1 核心界面

| 视图 | 职责 |
|---|---|
| EpisodeVersions | 节目历史、文件名、版本号、上传状态、已分析语言与保留期限；选择源版与新版 |
| NewComparison | 上传两版或复用已有版本，选择/识别内容语言，粘贴可选修改意见，提交分析 |
| ReviewSummary | 时长变化、分类统计、待确认项、高风险/不确定项、要求完成情况及本次检查范围 |
| DiffWorkspace | 时间排序的改动卡片、类型及可信度筛选、人工审核状态、备注 |
| ABPlayer + WaveformTimeline | 双版独立定位、上下文循环、对应锚点跳转、媒体加载及过期 URL 刷新 |
| TranscriptDiff | 改动文本、原文和上下文，按需加载完整转录；点击有可靠时间戳的词/字符跳转 |
| RevisionChecklist | 修改要求的候选证据、人工关联和状态确认 |
| ReviewExport | 按反馈语言生成问题清单和人工验收快照；复制文本 |

播放器以实际音频文件的绝对时间为基准。删减区域在新版以零长锚点定位；新增区域在旧版同理。涉及段落移动时，两个播放器依据各自区间定位。点击 A/B 时按选中改动前后上下文的实际偏移及区间内相对进度切换，零长区间内定位到对应锚点；完整节目模式使用局部验证通过的声学对应区间，在未确认对应关系的区域保留各版独立光标。循环到达文件末尾时从选中片段起点继续播放，签名媒体 URL 更新时恢复原位置和播放状态。完整转录按版分页，忽略已切换版本的旧请求响应。

## 4. 处理链路

```mermaid
flowchart TD
    A[版本文件就绪] --> B[解码 · VAD · 绝对时间索引]
    B --> C[获取或计算声学特征]
    B --> D[获取缓存或调用 OpenRouter 独立转录]
    C --> E[粗匹配 · 局部对齐 · 片段映射]
    D --> F[分段文本对齐 · 差异候选]
    E --> F
    F --> H[局部复识别与强制对齐]
    E --> H
    H --> I[融合判定 · 重要性 · 不确定区间]
    I --> J[双轴锚点及审核证据]
    J --> K[修改要求候选 · 资产 · 发布结果]
```

### 4.1 解码、分段与时间基准

- 输入首发支持 MP3、WAV、M4A、FLAC。通过 ffprobe/解码验证实际格式、时长、声道及文件完整性；上传限制初始建议为每版 180 分钟、1 GiB，最终根据真实节目确定。
- 分析副本使用 16 kHz mono PCM；保留原始文件及适合浏览器播放的标准化资产，供用户试听可听证据。
- VAD 将语音、静音及可疑重叠区间标记为原始时间轴上的片段。依据 OpenRouter STT 的单请求处理超时、模型音频限制及转录效果划分音频块，初步以 30–60 秒语音块、约 1–2 秒上下文重叠作为试验参数。保存分块的绝对时间偏移和边界，合并时依据时间和文本去重；播放位置必须能回到原文件绝对时间。超时块可继续拆分，保留尚未覆盖的区间。
- 保留非语音区域及边界信息。VAD 剔除的内容仍占时间轴，无法验证或可能含有内容的区域进入复核。

### 4.2 声学片段匹配

采用两层声学证据，具体参数由评测集确定。

1. **粗粒度定位**：提取适用于语音混合音轨的时频 landmark 指纹或归一化 log-mel 特征，构建匹配索引，寻找长段同源音频候选。允许局部时间偏移、断点及重复片段。
2. **局部验证**：对候选匹配区间使用细粒度特征距离、局部相关性或约束 DTW 验证，检查切点、小规模插入删除、速度变化和短词替换。粗匹配只作为锚点，禁止单凭长窗口相似判定内部每个词均未改变。
3. **映射**：按连续匹配形成 `oldStart/oldEnd ↔ newStart/newEnd` 区间及误差；单调匹配作为主序列，另行检测非单调或跨位置匹配以发现移动。重复片段、严重混音或不一致匹配保持不确定。
4. **候选变化**：检测未覆盖、失配、断裂、时长变化及非单调区间；结合 VAD 和后续转录判定是内容变化、节奏/声音变化或无法判断。

定位不能依赖逐采样相减。响度统一、EQ、压缩、降噪、音乐叠加、编解码都会改变信号。音频指纹对部分变换具有鲁棒性，但实际播客的识别性能必须单独验证。[鲁棒音频指纹研究](https://www.dafx14.fau.de/papers/dafx14_reinhard_sonnleitner_quad_based_audio_fingerpr.pdf)

### 4.3 双版转录与全文文本对齐

- 两版通过 OpenRouter 使用同一语言配置、可用词表、固定的 ASR 模型 ID 与经过评测的路由策略生成独立转录。每个 token 保存原始显示文本、规范化值、时间位置、说话人和置信度（可用时）。缺失字段保留为空，时间位置通过局部对齐补充。
- 请求优先使用 `verbose_json` 和词级及分段时间戳。将返回的块内秒数按分块偏移转换为原始音频绝对毫秒，校验区间范围、顺序及重叠后归并；中文字符级时间位置由本地对齐获得。单个分块的分段精度无法直接代表所有 token 的精度。
- 规范化只消除具有明确等价关系的表示差异，例如 `two million` 与 `2,000,000`。保留原文，数字量级、单位、货币、否定与名称等敏感变化须进行复核。
- 英语、西语、葡语按词或子词对齐；中文按字符级定位及可解释的词/短语聚合。填充词表按语言维护，结合上下文决定是否降优先级。
- 使用声学锚点约束局部序列匹配，先划分对齐块，再对各块执行序列 diff（初期可用 SequenceMatcher、Myers 或 rapidfuzz 辅助）。对重复语句、被移动段落和长段删除分别处理，避免一次全文对齐导致错位扩散。
- 文本候选独立于声学候选保留。ASR 识别相同且存在明显声学异常时需核验；ASR 识别不同时，即使声学粗匹配一致，也需要局部验证关键差异。

### 4.4 局部复核与强制对齐

对文本与声学证据冲突、低置信度词、关键数字/名称/否定、边界不稳定及重叠发言的区域，截取双版原音频并带上下文重新识别或对齐。

- 在**已知/可信的共享内容**上使用强制对齐改善时间戳及区间边界。
- 对新增、替换或识别冲突区域通过 OpenRouter 分别复识别，可按配置采用经过评测的第二 STT 模型，再针对各版候选文本做局部强制对齐。检查音素匹配、对齐失败及残差。禁止把 V1 文本直接强行作为 V2 的真实转录。
- 若模型不提供可靠的 token 置信度，则保存缺失状态，通过声学匹配、复识别一致性及人工复核补充。低置信度结果仍作为候选进入审核。
- 说话人分离辅助区分主持人及嘉宾。独立运行的 diarization 标签不能直接视为同一身份，跨版只能依据匹配区间关联；身份未确认时显示未知。
- 时间戳精度以人工标注和试听质量为准。P0 目标为可可靠定位和播放完整改动的上下文。WhisperX 依赖语言专属对齐模型，重叠语音及数字等字符仍可能出现缺少时间戳或对齐偏差。[WhisperX](https://github.com/m-bain/whisperX)

### 4.5 融合策略与可信度

| 声学局部证据 | 转录证据 | 输出策略 |
|---|---|---|
| 连续且细粒度匹配 | 文字一致 | 标记可靠匹配的语音区间 |
| 匹配 | 文字不同 | 局部复核；如果声学共同支持同一语音且文字差异可解释，降为转录不确定；关键词冲突保留待确认 |
| 失配或缺口 | 新增/删除/替换证据一致 | 生成内容改动，按证据质量给出高可信或疑似 |
| 跨位置可靠匹配 | 文字内容一致或相近 | 识别移动；若存在内部修改也保留对应改动 |
| 失配 | 文字一致 | 核验音质、节奏、重录、同字异音、ASR 漏报；证据不足保留声音变化/无法判断 |
| 匹配不足 | 文字低可信或缺失 | 生成无法判断区间并带试听证据 |

初版使用可解释的规则、按语言配置的阈值和候选聚合。`confidence` 是依据测评校准的检测置信等级，ASR token 概率只作为输入。未经校准的内部得分不展示为确定百分比。

检测类型 `added | deleted | replaced | moved`（内容改动）及独立的检测分类 `high_confidence | suspected | acoustic_only | uncertain` 对应 PRD §6.1。`acoustic_only` 为已核验的声音/节奏线索，低证据的区间使用 `uncertain`。内容类型可为空，例如无法判断的区间。每个结果保存证据来源、重要性及原因，关键风险词优先显示。

全文分析还要生成区间覆盖统计及未可靠判断的语音总时长。界面避免将未检出内容变化等同于通过整份文件的发布质量检查。

### 4.6 修改要求匹配

将用户粘贴的修改意见拆成可独立确认的 `revisionRequests`。允许修改、合并和添加人工条目，保留用户原始文本。支持关键词、引用句、时间码和局部文本相似度检索；使用 V1 的时间定位和双轴映射关联候选差异。用户可重新关联多条改动或直接试听并判定状态。

P0 以确定性检索和模板输出为主，未找到对应改动时显示待核对。对于「修改数字」「删除敏感名称」等要求，系统只提供候选证据，要求完成状态由用户确认。后续通过 OpenRouter 测试轻量 LLM 辅助匹配及反馈润色，使用结构化输出及服务端校验，要求保存对应证据、允许人工更正，客户音频和转录传输遵循 §8 隐私要求。

### 4.7 结果与增量复用

每次比较基于两个不可变版本和固定分析配置。版本文件哈希、GCS object generation、内容语言、规范化版本、OpenRouter 模型 ID、允许路由的端点配置、转录选项、分块及对齐参数版本组成缓存身份。同一所有者和同一配置下复用已有标准化文件、声学特征、完整转录、波形资产。首次双版均需独立转录建立基线，后续可复用已分析旧版。模型或有效路由策略升级时创建新分析配置；确认已有资产和本次比较配置兼容后再复用。可在评测证明召回率可靠后进一步尝试仅处理新差异区域。

保存旧版和新版的原始时间范围与对应锚点。新增/删除使用零长度缺失侧锚点，并允许为空的文本；移动保存各自非零区间。生成多分辨率峰值、可直接 seek 的播放文件，必要时按改动生成短试听片段；长节目需要 HTTP Range 和授权续期。处理结果及审核状态分开，确保重新分析或模型变化时可追踪原结果。

## 5. OpenRouter 模型供应与四语基线实验

### 5.1 OpenRouter 接入约定

统一 API 基址为 `https://openrouter.ai/api/v1`。后端使用 `OPENROUTER_API_KEY` 认证，全部外部模型推理通过 OpenRouter 完成。worker 本地运行 VAD、声学特征、片段匹配及局部强制对齐等音频处理环节。这样的组合保留了独立于生成式转录的声学证据，并将模型推理的认证、调用和用量汇总到一个供应商。

| 能力 | 接口与模型配置 |
|---|---|
| 双版转录、自动语种识别、局部复识别 | `POST /audio/transcriptions`；按任务指定 STT 模型 ID。自动语种模式省略 `language`，其他模式传 `en/es/pt/zh`。 |
| 后续修改要求匹配、反馈辅助 | `POST /chat/completions`；选用经四语测试且支持 JSON Schema 的模型，按需请求结构化输出。P0 保留确定性检索与模板实现。 |
| STT 能力发现 | `GET /models?output_modalities=transcription` 及 `GET /audio/transcriptions/models/{author}/{slug}`；检查实际端点的时间戳、语言、格式和价格等能力。 |

转录请求示例（音频由 worker 从私有 GCS 下载并切块，以下为一个已编码分块）。

```json
{
  "model": "openai/whisper-large-v3",
  "input_audio": {"data": "<base64_audio_chunk>", "format": "wav"},
  "language": "zh",
  "response_format": "verbose_json",
  "timestamp_granularities": ["segment", "word"],
  "provider": {"data_collection": "deny", "zdr": true}
}
```

- OpenRouter STT 支持 Base64 JSON 或 multipart（25 MB 上限）。上游单请求处理超时约 60 秒，长音频按 §4.1 分段。输入统一为经过本地验证的音频字节；模型与端点支持的格式、时间戳等参数必须通过配置和测试确认。返回结果先校验 schema，再归并到绝对时间轴。[OpenRouter Speech-to-Text](https://openrouter.ai/docs/guides/overview/multimodal/stt)
- 每个语言配置固定通过评测的模型 ID、可用 provider 列表及版本化选项。STT 使用接口支持的 `provider.only`/`ignore` 等路由字段，控制实际承接端点；LLM 可要求 `require_parameters: true` 并限制 provider，保证所需结构化能力。模型与承接端点的能力、可用性会变化，发布前验证实际响应，避免自动跨模型替换导致基线和缓存不可比。备用模型由应用显式配置，仅在同样通过评测与隐私要求后启用。无法获得合格推理结果时按失败或不确定区间处理。[Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection) · [Structured Outputs](https://openrouter.ai/docs/guides/features/structured-outputs)
- 请求记录保存分析配置、请求的模型 ID、实际 provider 和模型版本（如接口提供）、generation ID、分块范围、用量、耗时与错误。STT 的 `X-Generation-Id` 响应头与 `usage.cost` 等字段用于关联调用和计费。上游未公开权重修订号时标记未知，同时依靠固定路由、回归样本及质量评估监测变化。

### 5.2 四语候选选择

| 语言 | 首选实验模型 | 独立对齐资源 | 重点评测 |
|---|---|---|---|
| 英语 `en` | OpenRouter `openai/whisper-large-v3` / `openai/whisper-large-v3-turbo` | 英文 WhisperX wav2vec2 对齐模型 | 口音、金额、品牌和否定词 |
| 西班牙语 `es` | 同上 | 西语 WhisperX 或兼容 CTC 对齐 | 拉美/西班牙变体、语速、少量英语切换 |
| 葡萄牙语 `pt` | 同上 | 葡语 WhisperX 或兼容 CTC 对齐 | 巴西/欧洲变体、口语缩略、数字 |
| 中文 `zh` | OpenRouter `openai/whisper-large-v3`，与通过能力确认的 `microsoft/mai-transcribe-2.5` 等候选对比 | 中文字符级 CTC/WhisperX | 同音字、数字量级、词边界、专有名词 |

- [Whisper Large V3](https://openrouter.ai/openai/whisper-large-v3)、[Whisper Large V3 Turbo](https://openrouter.ai/openai/whisper-large-v3-turbo) 和 [MAI-Transcribe 2.5](https://openrouter.ai/microsoft/mai-transcribe-2.5) 均为 OpenRouter 的公开 STT 候选，实际选型以每语的原文准确度、时间戳、隐私合格端点、价格和延迟实测为准。优先选择可输出逐词时间戳的端点，中文需额外验证字级定位质量。模型目录变化后重新进行能力检查。
- WhisperX 对齐模块、CTC、cam++、pyannote 等本地处理依赖及权重在镜像中锁定版本。确认许可、依赖、对齐模型语种和所需 HF 权限。禁止通过显示文本下标直接对应 token 时间戳。
- 语言配置包含词表、文本规范化、关键数字/单位规则、填充词表、置信分级与模型版本。每种语言独立校准。自动语种检测依据两版有效语音，分歧或非支持语种提示手动更正；偶发外语短句保持原语言证据。
- 语言纠正会生成一条关联原比较的重新分析任务，使用正确配置重建结果。旧的人工确认仍保留在原记录，用户可手动复核后同步适用的意见。

模型目录展示的速度、语言覆盖及准确率采用各自测试条件。EditEar 以真实返稿、选定端点、分块策略和本地对齐后的实测表现作为验收依据。

### 5.3 对照实验

| 路径 | 处理方案 | 目标 |
|---|---|---|
| A | OpenRouter 双版 ASR + 文本 diff + 时间戳 | 快速建立成本、准确率及用户体验基线 |
| B | A + 声学匹配与局部复核 | 衡量误报、漏报、时间码质量改善及额外成本 |
| C | B + 旧版缓存及按区域增量处理 | 评估多轮返稿性能；仅在边界与短词漏报达标后启用增量策略 |

固定标注集、模型及端点配置，比较每个路径的实质/关键事件召回率、误报、未决覆盖、时间定位、处理延迟、OpenRouter 调用成本和实际人工审核投入。优先选择能够达到 PRD 四语质量门槛的最简路径。

## 6. 数据模型与 API

### 6.1 Firestore 数据组织

P0 每账户拥有多个节目，节目内多个版本与比较。后续可在此模型上扩展工作区成员和团队角色。

```text
users/{uid}
  episodes/{episodeId}
    episode: name, createdAt, updatedAt
    versions/{versionId}
      versionNo, label, fileName, objectPath, generation, sha256, durationMs
      uploadStatus, mediaStatus, expiresAt, createdAt, processingAssets
    revisionRequests/{requestId}
      sourceComparisonId, text, createdAt, carriedFromRequestId
  comparisons/{comparisonId}
    episodeId, oldVersionId, newVersionId, requestedLanguage, detectedLanguage
    contentLanguage, processingStatus, progress, configVersion, modelVersions, modelUsageSummary
    attemptId, leaseExpiresAt, dispatchState, operationName, executionName
    resultId, resultPath, analysisSummary, reviewRevision
    createdAt, finishedAt, supersedesComparisonId, revisionRequestSnapshots
    reviewItems/{itemId}
      resultId, kind, evidenceClass, severity, oldSpan, newSpan, confidence
      evidenceRefs, reviewStatus, note, reviewRevision, updatedAt
    requestReviews/{requestId}
      resultId, matchedItemIds, candidateReason, reviewStatus, note, updatedAt
    approvals/{approvalId}
      resultId, oldVersionId, newVersionId, reviewerUid, reviewedAt
      reviewRevision, outcome, feedbackSnapshotPath
    feedbacks/{feedbackId}
      resultId, locale, snapshotPath, createdAt, reviewRevision

desktopWaitlist/{sha256(normalizedEmail)}
  email, locale, createdAt, consentVersion, launchOfferEligible
```

- `uploadStatus` 为 `uploading | ready | failed`；`mediaStatus` 为 `available | expired | deleted`。版本文件存储路径和 generation 固定，重新上传内容创建新的版本。网页上传在创建前生成幂等键，以及以固定 4 MiB 分块计算 SHA-256 后对拼接的摘要再次执行 SHA-256 的文件校验值，后端冻结前重新计算核对。单版最大 1 GiB 时浏览器只需逐块读取，无需把整个文件载入内存。
- `processingStatus` 为 `awaiting_uploads | queued | running | done | failed | canceled`。`done` 表示结果数据已完整提交；结果可以包含明确的不确定区间。处理阶段和人工审核状态无关。
- 改动项 `reviewStatus` 为 `pending | confirmed | issue`，修改要求的 `reviewStatus` 为 `pending | completed | incomplete | uncertain`。
- 修改要求定义属于节目，可从上一次反馈复制或新建；每次比较冻结要求的 ID 与原始文本快照，保存独立的核对结果，证据关联绑定 `resultId`。
- 自动分析结果版本固定，人工状态写入使用版本字段做并发校验，并事务递增 comparison 的 `reviewRevision`，确保反馈与验收快照对应一致的审核状态。最终审批快照绑定准确的版本对、结果和审核修订号；仍有未确认改动、无法判断区间或遗留要求时显示未完成，用户可试听后确认或记录需要后续处理的决定。任何新版本或重分析需单独验收。
- Desktop 候补名单独立于账号数据，云端写入既有 Firestore 集合 `desktopWaitlist`，本地模式写入既有 SQLite 元数据存储。后端校验邮箱格式、规范化首尾空白与大小写，以规范化邮箱 SHA-256 作为文档 ID，事务内仅在不存在时创建，保留首次报名的信息及优惠资格。Firestore 默认拒绝客户端读写；公开 API 不返回邮箱、报名记录或该地址是否已报名。邮箱归属在未来领取优惠时验证。

### 6.2 GCS 存储和结果契约

```text
gs://<private-bucket>/{uid}/episodes/{episodeId}/versions/{versionId}/
  original
  assets/{analysisConfigHash}/playback.m4a
  assets/{analysisConfigHash}/fine-acoustic.npz
  assets/{analysisConfigHash}/manifest.json
  assets/{analysisConfigHash}/transcript.json
  assets/{analysisConfigHash}/transcription-manifest.json
  assets/{analysisConfigHash}/peaks.json
gs://<private-bucket>/{uid}/comparisons/{comparisonId}/
  results/{resultId}/result.json
  results/{resultId}/model-usage.json
  checkpoints/{attemptId}/{stage}.json
  feedback/{feedbackId}.json
```

实际路径由后端生成，比较与版本记录存储对应对象路径及 generation。结果 JSON 保存完整转录引用、声学映射、证据覆盖、差异项及模型版本。版本转录 manifest 保存分块绝对时间、实际模型/端点元数据、配置版本与处理状态，模型用量记录保存本次实际发生的请求及费用，区分复用旧资产与新增推理。Firestore 只保存索引、摘要和交互字段。示例为中文数字替换（数值仅演示结构）。

```json
{
  "comparisonId": "cmp_42",
  "resultId": "r1",
  "schemaVersion": 2,
  "contentLanguage": "zh",
  "versionIds": {"old": "v2", "new": "v3"},
  "durationMs": {"old": 2700000, "new": 2684000},
  "configVersion": "zh-01",
  "modelVersions": {"provider": "openrouter", "asr": "openai/whisper-large-v3", "routingConfig": "stt-zh-01", "alignment": "zh-ctc-pinned", "matcher": "v1"},
  "analysisSummary": {"changes": 1, "uncertainRegions": 1, "reliableSpeechCoverage": 0.97},
  "items": [
    {
      "id": "c3",
      "kind": "replaced",
      "evidenceClass": "suspected",
      "severity": "high",
      "oldSpan": {"startMs": 12340, "endMs": 12880, "text": "两百万"},
      "newSpan": {"startMs": 12310, "endMs": 12850, "text": "两千万"},
      "evidence": ["text_disagreement", "local_acoustic_mismatch", "numeric_change"],
      "confidence": "medium"
    },
    {
      "id": "u1",
      "kind": null,
      "evidenceClass": "uncertain",
      "severity": "normal",
      "oldSpan": {"startMs": 75000, "endMs": 77000, "text": null},
      "newSpan": {"startMs": 74970, "endMs": 76970, "text": null},
      "evidence": ["overlapping_speech"],
      "confidence": "low"
    }
  ]
}
```

`oldSpan/newSpan` 使用半开区间 `[startMs, endMs)`，新增或删除的缺失侧为 `startMs == endMs` 的定位锚点；确实无法定位时允许 span 为空，并显示原因。独立的时间映射 JSON 保留较长匹配区间和移动信息。`reliableSpeechCoverage` 在摘要中记录两版覆盖率的较低值，完整评估结果分别报告。结果 ID 与审核项 ID 必须稳定；同一结果重试不会覆盖人工状态。

### 6.3 API 契约（v1）

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | `/v1/desktop-waitlist` | 公开报名，接受 `email` 和 `locale`，持久化候补及专属优惠资格，成功及重复报名均返回 `{"status":"joined"}` |
| POST / GET | `/v1/episodes` | 创建、列出节目 |
| GET / DELETE | `/v1/episodes/{episodeId}` | 节目详情、删除节目及其关联资源 |
| POST / GET | `/v1/episodes/{episodeId}/versions` | 创建上传版本并返回续传会话 URI、或列出历史版本 |
| POST | `/v1/episodes/{episodeId}/versions/{versionId}/complete` | 校验 GCS 路径、generation、长度、格式及所属节目，冻结版本 |
| GET / DELETE | `/v1/episodes/{episodeId}/versions/{versionId}` | 查询、删除版本内容（更新关联比较的媒体可用状态） |
| POST | `/v1/episodes/{episodeId}/versions/{versionId}/media-url` | 对指定版本资产签发短期 GET URL |
| POST / GET | `/v1/episodes/{episodeId}/revision-requests` | 创建或读取修改要求 |
| PATCH | `/v1/episodes/{episodeId}/revision-requests/{requestId}` | 更新修改要求；已提交比较使用固定文本快照 |
| POST | `/v1/comparisons` | 提交比较，包含节目 ID、新旧版本 ID、`auto/en/es/pt/zh`、修改要求 ID、幂等键；返回 comparisonId |
| GET | `/v1/comparisons/{comparisonId}` | 查询机器分析状态、语种、摘要和结果 ID |
| GET | `/v1/comparisons/{comparisonId}/items` | 分页读取改动项与不确定项 |
| GET | `/v1/comparisons/{comparisonId}/transcript` | 分页读取指定版本转录与对齐片段 |
| PATCH | `/v1/comparisons/{comparisonId}/items/{itemId}` | 更新人工审核状态与备注，包含 resultId、expectedRevision |
| PATCH | `/v1/comparisons/{comparisonId}/requests/{requestId}` | 更新要求核对状态与候选关联 |
| POST | `/v1/comparisons/{comparisonId}/retry` | 失败或取消后重试，保持已确认的输入；成功结果重分析创建新的 comparisonId |
| POST | `/v1/comparisons/{comparisonId}/cancel` | 请求停止执行并更新任务状态 |
| POST | `/v1/comparisons/{comparisonId}/feedback` | 根据审核修订号和 locale 生成可复制的反馈快照 |
| POST | `/v1/comparisons/{comparisonId}/approvals` | 人工确认特定结果的验收状态及遗留项决定 |

账号业务 API 由当前 uid 解析资源所属范围，校验版本属于同一节目。公开 Desktop 候补报名 API 无需登录，使用现有允许的来源配置及独立服务端校验。所有状态修改及授权均在后端进行，前端不直接写机器分析数据或审批字段。返回结构包含稳定错误代码和可恢复操作，界面负责本地化提示。

## 7. 后台任务、复用与故障恢复

### 7.1 调度流程

1. API 校验两版已就绪、上传大小和额度，事务内写入 comparison 与持久化调度意图，使用幂等键防止用户重复提交产生多次计费。
2. 创建具有确定名的 Cloud Tasks 调度请求，携带 comparisonId；API 进程崩溃或创建队列失败时由定期恢复任务补发持久化意图。
3. Cloud Tasks 向 API 的 `POST /internal/dispatch` 发送带 Google OIDC Token 的任务请求。API 校验专用服务账号、有效 attempt 和全局执行槽位，再调用 Cloud Run Jobs `jobs.run` 传入 uid、comparisonId、attemptId。Jobs 是异步执行资源，启动请求被接受后即可提交队列响应并保存 operation/execution 标识。Cloud Scheduler 每 5 分钟调用同一 API 的 `POST /internal/recover`，恢复遗漏派发、终止已取消的执行和处理待清理数据。[Cloud Run Jobs 执行与 overrides](https://docs.cloud.google.com/run/docs/execute/jobs)
4. worker 在执行前事务领取 attempt 并持有带过期时间的 lease。重复投递或重复 Job execution 只能有一个有效执行写入结果，失效执行尽早退出。通过 heartbeat 续租。
5. 局部分析、转录及资产按阶段保存 checkpoint。每个 OpenRouter 分块请求使用应用内确定的任务键（版本、分块、模型和配置），成功后立即提交可复用的结果及用量。复用仅基于相符的文件 generation、hash、配置及模型版本，重试从验证通过的最近 checkpoint 继续。外部请求超时可能已经计费，记录待核对用量并按有界预算重试。
6. 写完结果 JSON 和审核项索引后，事务切换 `resultId` 与 `done` 状态。前端仅展示已发布的 resultId；重复执行受 attemptId fencing 保护，已有用户审核状态不被覆盖。
7. 取消或删除资源时标记任务失效，在阶段边界检查状态并尽力停止 execution，防止旧任务继续发布结果。失败恢复任务负责清理孤立资产及更新额度。

### 7.2 调度与资源配置

- 每次比较作为一个逻辑任务。概念验证阶段限制并发和文件时长；Cloud Tasks 控制分发速率、重试退避；实际运行配额根据 active lease、账户额度及 OpenRouter 可用限额控制。worker 进一步限制每任务及全局 API 并发，避免大音频分块引起突发请求。
- OpenRouter 请求对 429、超时及可恢复的 5xx 使用有界指数退避和抖动，遵循可用的 `Retry-After`。鉴权、额度或不支持的请求参数返回具体错误并暂停重试或修正配置。不完整块以失败或不确定区间进入处理，避免被当作零改动，取消任务时停止提交新请求。
- CPU worker 初始候选为 4 vCPU / 16 GiB，承担音频处理和 OpenRouter 推理请求。若本地强制对齐、说话人处理实测需要加速，再评估 L4 / 4 vCPU / 16 GiB 的 GPU worker。根据任务阶段及实际成本决定资源规格。
- 任务超时初始按节目长度、配置和 Cloud Run Jobs 实际限制设置，60 分钟仅作为待验证的长任务参考；超长任务需分块和断点恢复。GPU Jobs 的区域、超时、资源规格与 quota 上线前再次核对。[Cloud Run Jobs GPU](https://docs.cloud.google.com/run/docs/configuring/jobs/gpu)
- 用户状态实时展示上传、排队、分析、生成结果、完成、失败或取消；分别测量上传、等待、计算和总交付时间。

### 7.3 成本与性能假设

以两版各 60 分钟且均完整转录为例，根据公开按需价格估算。OpenRouter 转录成本为新识别音频秒数乘以对应费率或实际 token 计价，另加局部复识别和可选 LLM 用量。下表 GCP 本地计算与 OpenRouter 推理是不同成本项目，实际预算按所选路径相加。正式发布前以实际 GCP 区域、隐私合格的承接端点及模型账单重新计算。

| 方案（估算） | 假设 | 计算/转录成本 |
|---|---|---:|
| Cloud Run CPU Job | 4 vCPU、16 GiB，20～40 分钟的本地计算参考 | $0.12～0.25/次 |
| Cloud Run L4 Job（可选） | 4 vCPU、16 GiB、无区域内冗余费率 L4，8～10 分钟的本地计算参考 | $0.14～0.17/次 |
| OpenRouter Whisper Large V3 | 公开目录参考价 $0.000008/秒 × 7,200 秒 | $0.0576/次 |
| OpenRouter Whisper Large V3 Turbo | 公开目录参考价 $0.000003/秒 × 7,200 秒 | $0.0216/次 |

数据依据 [Cloud Run 定价](https://cloud.google.com/run/pricing)（Iowa 示例）、[Whisper Large V3 目录](https://openrouter.ai/openai/whisper-large-v3) 和 [Whisper Large V3 Turbo 目录](https://openrouter.ai/openai/whisper-large-v3-turbo)（模型价格为当前公开参考，以所选端点实际费率为准）。Cloud Run 用时为原工程估算参考，迁移至 OpenRouter 后重新实测。本地计算须计入声学处理、分离及对齐，整体还应计入分块重叠、重试、存储、带宽和补充识别，免费额度不计入长期单位成本。

目标是在概念验证中记录每音频小时费用、每比较 P50/P90、缓存命中率、失败重算率和活动审核耗时。以一小时节目为例，初期以无缓存分析 P90 约 10 分钟作为优化目标，区分上传与排队时间，后续版本复用应更快。若未达成，优先根据用户能否提前提交分析及实际验收节省时间评估投入。

额度按需分析的新音频分钟核算，已缓存且配置相同的旧版复用不重复计入转录用量。每版、每分析配置的完整转录资产完成后事务记录已消耗分钟与去重标识，即使另一版分析失败，也结算已完成的资产；未完成转录块和局部复识别及后台内部重试计入系统成本预算。用户提交前获得明确的预计额度，失败、取消和重复提交的结算幂等，手动重试同样受活动任务并发上限约束。后端汇总 OpenRouter `usage.cost`、音频秒数、token 用量和 generation ID，与 OpenRouter Activity 账单核对，为环境、用户和单比较配置费用上限。OpenRouter key 设置相应用量限制与预算告警。账单实验对应 PRD §8。

### 7.4 订阅支付与用量

- Free 首次 30 分钟，Creator $19/月、每个已付款账单周期 600 分钟，Studio $49/月、每个已付款账单周期 2,000 分钟。按 Firebase UID 隔离；账单周期以 Stripe Subscription Item 的起止时间为准。取消在周期末生效，订阅失效回到原 Free 账本，付费周期不可结转。
- 后端 `BillingService` 创建 Stripe Customer、Hosted Checkout Session 与 Customer Portal Session，使用服务端白名单中的两档 Price 和 Portal ID，事务保存操作幂等键。Checkout 不启用自动税费，Sandbox 使用普通 Stripe Payments。生产税务配置及商户信息需另行确认。
- Stripe 签名 Webhook 验证事件和模式，并查询 Stripe 最新 Subscription 与 Invoice，核验客户、UID、Price 及状态；事件去重和同步序号防止重复或旧回调覆盖状态。客户端不能直接写入账单与额度；Checkout 或 Portal 返回时可主动同步。
- `users/{uid}/billing/state` 存订阅状态，`allowances/{bucket}` 存毫秒级已用及预留用量，按 Free 或订阅周期计算。Creator 与 Studio 即时切换时保持同一订阅周期账本，保留已用和预留分钟；Stripe 即时按比例出账并确认付款，降档后剩余额度最低为 0。创建和重试比较在事务中预留预计用量；成功转录资产记录实际时长，任务终态结清，未完成部分释放。每日转录、任务与并发上限继续作为系统保护。
- API 以 `EDIT_EAR_BILLING_ENABLED` 控制启用。`STRIPE_API_KEY`、`STRIPE_WEBHOOK_SECRET` 仅服务端使用，Price、Portal ID 和返回 origin 由环境配置；本地验收必须使用 Sandbox key 与 Firebase Auth Emulator，按真实模拟 UID 隔离。远端生产与测试的 Stripe 配置、事件入口及数据应独立。

## 8. 权限、隐私与文件生命周期

- **API 鉴权**：Cloud Run API 允许公网请求进入应用层。FastAPI 使用 Firebase Admin SDK 验证业务请求的用户 ID Token、有效期、issuer/audience 等，并检查资源 uid。`/internal/dispatch` 与 `/internal/recover` 使用独立的 Google OIDC 鉴权依赖，验证签名、issuer、有效期、固定 API URL 受众（`EDIT_EAR_API_URL`）和 `editear-invoker` 服务账号的不可变数字 subject（`EDIT_EAR_INVOKER_SUB`）。业务用户 Token、其他服务账号、伪造调度请求头均无法通过内部接口鉴权。本地开发模式禁用云端调度接口。[Cloud Run 终端用户鉴权](https://docs.cloud.google.com/run/docs/authenticating/end-users) · [Google 服务账号 ID Token](https://docs.cloud.google.com/docs/authentication/token-types)
- **Firestore**：客户端只读订阅授权用户自己的比较状态及公开给该用户的审核数据；所有变更通过 API 与受限服务账号。安全规则按 uid 路径检查，拒绝客户端写入机器分析字段、状态、权限与账单。服务端 Admin SDK 同样实施所有权校验。
- **媒体上传与访问**：后端授权并初始化 GCS resumable upload，浏览器用 session URI 直传，支持断点继续。URI 视作凭证，通过 HTTPS 传输，避免记录到日志；上传完成由后端核验对象属性以及 generation，并冻结版本。阅读与播放使用短期 V4 GET 签名 URL 和 Range 支持，客户端可按需请求新 URL。CORS 只允许实际应用域、必要方法和标头。[GCS 续传上传](https://docs.cloud.google.com/storage/docs/resumable-uploads) · [签名 URL](https://docs.cloud.google.com/storage/docs/access-control/signed-urls)
- **服务账号**：`editear-api` 负责业务与调度，具备所需 GCS/Firestore/Cloud Tasks 操作权限、指定签名服务账号的 `signBlob` 权限，以及仅作用于 `editear-worker` Job 的 `roles/run.jobsExecutorWithOverrides` 权限。`editear-invoker` 为 Cloud Tasks 和 Cloud Scheduler 提供内部调用身份。独立 `editear-worker` 负责授权数据的读写和分析所需密钥。Secret Manager 管理 `OPENROUTER_API_KEY` 及必要的本地对齐权重下载凭证，按环境隔离、限制访问及轮换密钥。模型配置及镜像按版本发布。
- **保留策略**：默认原始音频及衍生音频资产上传后保留 90 天，届时明确标记音频不可用。为保证频繁返稿中的播放响应，活动音频使用 Standard；根据实际使用与读取费用再评估冷存储。转录、声学特征和结果默认随节目保留，仍属于用户私有数据。用户可主动删除版本或整个节目；关联比较媒体标记为不可用，版本衍生资产、转录和含该版本内容的结果/反馈按删除的实际范围一起清理。若保留无内容的版本历史，界面明确已删除状态。校验 GCS soft delete、备份等策略，产品公开说明最终删除及保留期限。
- **外部模型**：OpenRouter 作为统一外部模型供应商，将音频分块及必要文本传给已配置的承接模型端点。接入真实未发布录音前，逐端点核验数据保留、训练使用及处理区域，默认禁止用于训练，按第 5 节请求使用 `provider.data_collection: "deny"` 和 `provider.zdr: true`。在 OpenRouter 账户或 guardrail 配置 ZDR only，并关闭输入输出内容日志。无满足数据政策和能力要求的端点时停止该调用并显示可恢复状态。ZDR 适用范围与 OpenRouter 和承接方的实际条款、法定保留及安全审查机制一致。试验样本需取得授权，公开隐私说明及删除机制与实际配置一致。[OpenRouter ZDR](https://openrouter.ai/docs/guides/features/zdr)
- **数据最小化与日志**：转录仅传必要音频块，LLM 辅助仅传所需候选证据和请求片段。保存用户请求 ID、comparisonId、模型 ID、generation ID、实际 provider（如可获得）、用量、阶段耗时及错误码。避免在日志中记录原始音频、转录、修改意见、签名 URL、模型请求正文或密钥。通过审计和告警监控未授权访问、重试异常及资源消耗。

## 9. 部署、目录与 CI/CD

### 9.1 建议目录

```text
frontend/
  app/
  components/review/
  components/player/
  lib/api/
  messages/{en,es,pt,zh}.json
  apphosting.yaml
backend/
  editear/
    api.py                # FastAPI 业务 API 与内部路由挂载
    dispatch.py           # OIDC 鉴权、任务分发与恢复
    worker.py             # 独立分析 Job 与本地 worker
    transcription.py      # OpenRouter 转录与分析配置
    store.py              # 元数据与对象存储适配
    ...                   # 音频、对齐、差异、审核、额度和清理逻辑
  Dockerfile              # API 和 Worker 共用构建镜像，运行入口不同
  pyproject.toml
evaluation/               # 标注规范、固定集清单、评估脚本（授权媒体独立私有存储）
```

### 9.2 Firebase App Hosting

Next.js 前端接入 App Hosting 后端，连接相应 GitHub 分支，托管构建、CDN、SSR 与 SSL。配置示意如下。

```yaml
runConfig:
  minInstances: 0
  maxInstances: 10
  concurrency: 40
  cpu: 1
  memoryMiB: 512
env:
  - variable: NEXT_PUBLIC_API_BASE_URL
    value: https://api.example.com
    availability:
      - BUILD
      - RUNTIME
  - variable: NEXT_PUBLIC_FIREBASE_PROJECT_ID
    value: editear-prod
```

公开 Firebase Web 配置和 API 基址可通过环境配置进入客户端。私密 token 仅在负责调用的后端 Secret Manager 中设置。只维护本地开发和 Production：本地使用 SQLite、本地媒体目录、`demo-editear` Firebase Auth/Firestore Emulator 及 Stripe Sandbox；Production 使用独立 Firebase/GCP 项目 `editear-prod` 和 Stripe Live。唯一云端前端环境配置为 `frontend/apphosting.yaml`。[App Hosting 配置](https://firebase.google.com/docs/app-hosting/configure) · [多环境](https://firebase.google.com/docs/app-hosting/multiple-environments)

### 9.3 Cloud Run

- 构建共享后端镜像并按 digest 部署两个运行资源：`editear-api` Cloud Run 服务及 `editear-worker` Cloud Run Job。API 关闭 Cloud Run Invoker IAM 检查，业务路由在应用层严格验证 Firebase Token，内部路由验证 Google OIDC Token 与专用调用身份。Cloud Tasks 和 Cloud Scheduler 使用同一 API 地址及对应内部路径。已有独立 dispatcher 的环境在新链路通过验收、旧任务投递完毕后下线旧服务及其 IAM 权限，详见 [部署说明](../deploy/README.md)。
- Worker 默认使用 Cloud Run Jobs CPU 配置，按局部对齐等处理阶段的实测决定 GPU 配置，按阶段保存 checkpoint。镜像固定本地处理依赖、权重标识和配置版本，采用构建期权重或固定版本对象缓存。OpenRouter API 基址、各语种 STT/LLM 模型 ID 和路由配置通过版本化服务端配置提供，`OPENROUTER_API_KEY` 由 Secret Manager 注入 worker，按开发、测试和生产环境独立配置。
- 初期 region 选在支持所需资源的 GCP 区域，并使 GCS、Firestore、Jobs 等尽可能同区域；以 `us-central1` 为成本估算参考。四语发布前验证用户目标网络下的上传和播放可用性。
- 定期恢复任务检查排队、派发、运行及清理状态，Cloud Logging/Monitoring 记录失败率、排队延迟、处理分钟、OpenRouter 的调用延迟、错误、用量和费用预算，以及启用 GPU 时的使用率。

### 9.4 CI/CD

| 触发 | 动作 |
|---|---|
| PR | Schema 及单元测试、前后端集成、四语端到端核心流程，通过本地隔离测试数据验收 |
| 合并 frontend | 本地构建和前端回归通过后 rollout 至 Production App Hosting |
| 合并 backend | 构建并固定镜像 digest；本地运行回归后更新 Production Cloud Run Service 和 Job |
| 模型、OpenRouter 端点/路由配置或阈值变化 | 检查能力与隐私策略，固定四语测试集对比基线（§10）、记录运行成本与版本，达标后升级生产配置 |

生产发布保留可回滚的 API/worker 镜像和固定模型配置。新模型生成新结果，已审核历史继续对应原分析版本。迁移采用兼容性 schema 演进。

## 10. 验证方案与实施顺序

### 10.1 真实返稿评测

依照 PRD §9，每语至少 20 组真实返稿，两版语音及人工确认的具体改动作为 ground truth，覆盖不同编辑器、口音和制作流程。另设固定可控挑战集，包含每语 100 个以上关键编辑事件。真实样本与可控挑战集都保留单独报告。

标注至少包括：`episode/version pair`、变化类型、双轴时间范围、旧/新原文、是否关键、是否实际内容变化、是否非语音/纯音质变化、标注置信度。提供重复审阅及分歧解决，用节目级切分避免同一节目或相近版本泄漏到阈值调参与最终测试集两侧。

| 评测场景 | 重点 |
|---|---|
| 相同录音与转码、EQ、响度、降噪 | 无实际语义变化，统计误报及未决区间 |
| 删除片段、插入和替换 | 独立事件定位、截断后时间轴正确性 |
| 短词、否定、名称、金额及数字量级 | 关键变化召回与挑战集漏报 |
| 段落重排、重复话句、重录 | 非单调映射、重复候选及识别冲突 |
| 多人重叠、中间加入音乐 | 不确定区间、音频证据可用性及漏报 |
| 零内容改动 | 准确的无变化报告和整体覆盖 |
| V1→V2→V3 多轮返稿 | 缓存复用、修改要求延续、人工状态隔离、计费幂等 |
| OpenRouter 超时、限流、端点变更、部分分块返回 | 有界重试、精确时间映射、未知区间保留、费用核对及不同配置缓存隔离 |

实质和关键召回率为命中的人工真实事件数 / 对应真实事件总数；误报为没有真实事件对应但需用户排查的项数，以新版每 60 分钟归一化。可靠语音覆盖为两版分别具有可靠匹配或可判断具体变化的语音时长 / 人工确认的有效语音总时长，分别报告并使用较低值进行发布判定。按独立改动事件进行一对一匹配评估，使用双轴时间范围与语义标签（类型、文本、关键意义）确认命中。对零长锚点单独定义位置容差。冻结匹配规则后计算每语实质/关键召回率、误报数量、未知区间和有效语音覆盖。疑似项若确实包含对应证据并可定位，可计入可发现的召回，同时单列高可信召回和待复核成本。大范围「无法判断」只计入未决覆盖；不计为已发现具体改动。关键挑战集、真实样本、零改动样本分别给出结果。

PRD §9.2 定义全部门槛，其中每语实质改动召回率 ≥95%、关键改动召回率 ≥98%、关键数字/名称挑战集零漏报、平均误报 ≤3/60min、可靠语音覆盖 ≥95%，并测量 A/B 试听和人工审核时间。需要在所有四语的独立评测达到标准后统一发布。

### 10.2 实施顺序

1. **需求与数据**：收集真实返稿及修改要求，明确标注规范与真实验收耗时。并行准备四语对齐资源和评测集，验证 OpenRouter STT 模型的端点能力、路由及隐私配置。
2. **最小原型**：接入 OpenRouter，建立双版独立转录、文本 diff 与带时间码的试听清单，跑真实对比样本。测试声学指纹/局部验证及不确定分类，对照评估准确率、时间戳和每次转录成本。
3. **可用 MVP**：创建节目和版本资产、上传及任务调度、验收概览、改动卡片与 A/B 试听、修改请求核对、反馈、历史记录、本地化与数据删除。
4. **真实付费试点**：在可审阅的条件下试用，收集准确率、人工审核时间、重复使用、额度和付费，迭代 P0 质量与体验。
5. **公开发布**：四语质量及端到端验收通过，安全、任务恢复、媒体生命周期和单位成本实测，满足 PRD §9 的 Go 门槛。
6. **P1 演进**：协作与报告集成、MP4 音轨、音质/非语音检测，评估按变化区间增量识别、更多语言与本地处理。

## 11. 当前实现与发布验收状态

仓库包含 Next.js 工作台和营销页、FastAPI API、OpenRouter 独立分块转录、音频解码和双轴波形、时间戳文本差异、声学映射和局部复识别、可配置 CTC 强制对齐、修改要求关联、人工审核修订和验收快照、反馈报告、数据删除和 Cloud Run/Firebase 部署适配。前端采用 CSS Variables 与原生媒体元素，云端订阅自身 Firestore 比较状态，断开连接时通过 API 轮询，本地开发直接使用 API。

- **本地开发与测试**：SQLite 私有数据目录、与云端一致的路由契约、可续传上传和后台任务循环，支持不配置云端资源即可启动界面；真实转录需要 OpenRouter 凭证。
- **订阅与额度**：本地 Sandbox 验证 Checkout Session 创建、重复请求复用、真实测试订阅付款、签名 Webhook 发放套餐额度、周期末取消、立即取消后回到 Free、Portal Session 创建，以及首次音频真实转录结算、缓存重复比较零额外用量和超额请求 429。Studio 已通过 Stripe 托管 Checkout 测试卡支付与 Portal 实际双向切换及周期末取消；真实音频扣除 0.27 分钟后切换套餐仍保留该用量，缓存复用不重复扣除。远端应用支付尚未开放。
- **云端适配**：Firebase Admin 鉴权、Firestore 元数据、私有 Cloud Storage 直传及短期签名 URL、Cloud Tasks、Cloud Run Jobs、恢复调度；使用任务 attempt/执行 lease、版本配置级缓存 lease、全局执行槽位、用户分钟额度预留及幂等结算。
- **分析链路**：30 秒核心转录窗口与两侧 1 秒上下文、词/段时间戳校验、分块缓存、250 毫秒局部失配特征，以及独立的高分辨率锚点索引。索引使用 25 毫秒步长、100 毫秒平滑归一化频带特征，通过局部敏感哈希找出候选，验证 1 秒局部特征并进行有界单调序列搜索，在候选明确或有邻近一致支持时保留中心 500 毫秒的对应关系。只有双版中出现在相应区间且三词内容一致、词时间偏差不超过 250 毫秒的词锚点才约束文本 diff；证据过少时直接进行文本比较。移动候选由文本比较识别。支持保守数字等价规范化、关键内容局部复识别、可配置固定哈希 ONNX CTC 模型。已完成可疑差异与无法判断区域输出；检测置信等级、阈值、非单调声学映射和非相同录音的可靠语音覆盖率待独立评测校准。
- **审核工作台**：节目和不可变版本、语种设置及重分析、双版实际时间轴和选中片段缩放循环、完整转录、证据和备注、修改要求候选/关联与跨轮复用、人工确认和待修改结论、独立结果的验收与反馈快照，以及四语界面和报告。
- **隐私与恢复**：云端可续传会话凭证仅保存在受限后端记录，客户端仅保存版本提交标识和文件校验值。创建响应丢失时重放同一提交编号；浏览器会在会话丢失后查询本节目相同文件的未完成版本，按服务端实际接收的字节数续传。云端核验原始对象大小、完整内容与 generation，worker 下载原始文件时使用 generation 前置条件。过期版本无法继续上传，失效上传不会被作为分析输入。FFmpeg/ffprobe 限制为首发四种媒体格式对应的 demuxer。删除时取消上传、使任务失效、删除关联内容并调度复查；定期清理 90 天过期媒体，保留节目级转录直到主动删除。
- **发布交付**：锁定 Python/Node 依赖、CPU worker 容器、Production 部署脚本、CI、Firestore 规则和模拟器测试、四语自动化核心流程以及真实评测、商业验证的发布门禁。

### 11.1 已运行的工程验证

| 范围 | 验证状态 |
|---|---|
| 后端业务与数据 | 使用锁定依赖完成 API、实际音频解码/Range、四语数字规则、CTC 路径算法、版本复用、审核修订/结论、过期删除、额度及跨账户访问测试；Firestore Emulator 元数据事务路径通过。 |
| Firestore 规则 | 使用真实 Emulator 验证自有已验证账号单文档订阅、跨账户/匿名/未验证账号禁止、禁止客户端修改分析数据与内部用量/上传会话记录读取；生产 IAM 仍需在 Production 复核。 |
| 前端 | TypeScript 与 Next.js 生产构建通过，四语 Playwright 完整上传、分析、试听、修改确认和验收流程以及桌面/移动营销页测试通过。测试 STT 使用受控响应。 |
| 试听与反馈 | 浏览器测试覆盖实际音频删除锚点跳转、片段直达音频末尾后的循环、媒体 URL 续期后的播放位置及转录响应乱序；四语报告测试覆盖版本时间码、亚秒定位锚点、UTC 日期及遗留修改要求的关联证据。 |
| 可续传与用量 | 浏览器测试模拟创建响应丢失、已接收 4 MiB 后断网以及清空会话后恢复，服务端只建立一个版本；SQLite 与 Firestore Emulator 验证幂等提交、完整文件校验及重复完成；分析失败只结算已完整完成的版本，重复分析复用。 |
| 关键挑战集 | 已在本地生成并验证 40 对合成音频，共 400 个关键改动事件（每语 100 个）；完整挑战集的真实 OpenRouter 检测尚未运行。 |
| 本地真实模型接入 | 已使用本地 OpenRouter 凭证及 `openai/whisper-large-v3` 跑通四语短合成语音对比，均正确自动识别语种并检出预设金额替换（英/西/葡 2→20 百万，中文 200→2000 万元）。英文一次请求失败后复用已处理旧版重试成功；葡语额外输出两处待核听区域。所有样本使用真实模型转录及局部复识别。该结果仅验证集成链路，四语正式准确率仍需独立评测。 |
| 声学对齐专项诊断 | 40 对合成音频具有已知相同 PCM 片段边界。以时间偏移误差 ≤ 100 毫秒为准，英语、西语、葡语、中文共享片段时长的正确锚点覆盖率分别由 2.1%、0.9%、1.1%、4.0% 提升至 25.3%、23.1%、22.7%、32.4%；已输出锚点中偏离对应区间的时长占比分别由 69.3%、78.6%、78.4%、38.5% 降至 0.5%、1.2%、3.6%、1.5%。该诊断用于调参与回归，评估的是声学锚点局部对应关系。 |
| 长音频资源诊断 | 本机两版合成语音接近 180 分钟（旧版 179 分钟，新版延迟 375 毫秒），实际解码、波形、声学特征及对应区间计算共 114.1 秒；Python 进程峰值常驻内存约 680 MiB。该诊断未提交模型转录请求，云端执行时间及整体费用仍需 Production 实测。 |
| 发布容器 | Linux/amd64 完整镜像构建通过，使用非 root 用户验证 ffprobe 7.1.6、FastAPI 和 ONNX Runtime 1.32.0 导入；云端执行、权限及资源用量仍需 Production 验收。 |
| Production 基础设施 | `editear-prod`（`us-central1`）已部署 Firebase Auth、Firestore 规则、App Hosting、Cloud Run API 和 Worker Job、Cloud Tasks、Cloud Scheduler 及私有媒体存储。API 健康检查、鉴权、CORS、调度任务实际返回 200。Stripe Live 两档订阅、独立 Secret Manager 密钥及 Webhook 已配置，临时测试账号确认 Free 30 分钟额度，签名验证及无效签名拒绝均通过。正式自定义域名 DNS 已配置，TLS 状态需以实际 HTTPS 验收为准。历史 Staging 项目已关闭和解除计费。 |
| 历史云端核心流程 | 2026-12-21 在已关闭的预发布环境，使用临时 Firebase 测试账号和两段约 5 秒的英文合成语音成功运行 GCS 续传、任务分发、Cloud Run Job 真实 OpenRouter 转录及比较，准确识别 `12 million` → `13 million`。两个版本的签名媒体 Range 请求返回 206，人工审核、验收报告和删除节目成功。测试账号已删除；Production 完整云端工作流仍需实测。 |
| 本地后端架构合并 | 调度和恢复模块已接入 API，保留独立 Worker Job。本地以测试签名证书、模拟 Google Cloud 客户端及真实 Firestore Emulator 验证 OIDC 鉴权、确定名任务、重复/失效 attempt 去重、恢复派发及取消执行。后端全部 48 项测试通过，部署脚本的新建和现有环境迁移路径均通过模拟命令验证。合并版已部署 Production，自动恢复接口实际返回 200。 |
| 本地登录与交互体验 | 本地可选连接 `demo-editear` Auth Emulator，覆盖 Email Link 同浏览器自动完成、跨浏览器邮箱确认、账号资料、退出及首页登录状态；云端正常使用 Firebase Auth。模拟器仅在本地模式启用。Production Google 和 Email Link 登录已配置，实际邮件投递和真实 Google OAuth 仍需验收。 |
| 真实返稿、端点及试点 | 本地 OpenRouter 已接入，历史预发布环境英文合成语音核心任务链通过；真实四语返稿评测、授权真实返稿及商业试点仍需完整验收。未完成之前发布门禁维持不通过。 |

**当前验收边界**：受控转录和合成音频自动化可以验证端到端产品行为，真实语音的实质/关键改动召回、误报、语种准确率、可靠语音覆盖、试听定位和人工投入须使用 PRD §9.2 要求的授权样本独立测量。声学和 CTC 权重及阈值仍待与实际 OpenRouter 端点一起选定、校准。Production 需继续验证 IAM、认证、实际媒体生命周期、模型数据政策、安全、恢复及成本；试点付费与再次使用须实际验证。公开发布由 [四语评测门禁](../evaluation/README.md) 和 [部署验收](../deploy/README.md) 控制。

## 参考资料

- [OpenRouter Speech-to-Text](https://openrouter.ai/docs/guides/overview/multimodal/stt) · [Speech-to-Text 模型目录](https://openrouter.ai/collections/speech-to-text-models)
- [OpenRouter Provider Routing](https://openrouter.ai/docs/guides/routing/provider-selection) · [Structured Outputs](https://openrouter.ai/docs/guides/features/structured-outputs) · [Zero Data Retention](https://openrouter.ai/docs/guides/features/zdr)
- [WhisperX](https://github.com/m-bain/whisperX) · [FunASR](https://github.com/modelscope/FunASR)
- [鲁棒音频指纹研究](https://www.dafx14.fau.de/papers/dafx14_reinhard_sonnleitner_quad_based_audio_fingerpr.pdf)
- [Cloud Run Jobs](https://docs.cloud.google.com/run/docs/execute/jobs) · [Cloud Run Jobs GPU](https://docs.cloud.google.com/run/docs/configuring/jobs/gpu) · [Cloud Run 定价](https://cloud.google.com/run/pricing)
- [Cloud Run 终端用户鉴权](https://docs.cloud.google.com/run/docs/authenticating/end-users) · [GCS 续传](https://docs.cloud.google.com/storage/docs/resumable-uploads) · [GCS 签名 URL](https://docs.cloud.google.com/storage/docs/access-control/signed-urls)
- [Firebase App Hosting 配置](https://firebase.google.com/docs/app-hosting/configure) · [多环境](https://firebase.google.com/docs/app-hosting/multiple-environments)

## 12. 正式运营、账号与分析

- `/v1/account` 返回版本化条款状态，`/v1/account/terms` 保存版本与接受时间；业务 API 验证 Firebase 邮箱和条款状态。工作台在进入前展示四语政策和确认界面。
- `/v1/account/export` 导出账号、节目及版本元数据、修改要求、对比、审核、报告和转录。原始媒体在保留期内通过经鉴权的短时效签名 URL 下载。
- `/v1/account` DELETE 需要近期 Firebase 身份验证及明确确认。账户标记阻止新任务及 Firestore 直接读取，关闭 Stripe Checkout 并删除 Stripe Customer（终止订阅），清理 Storage 及 Firestore 子树，最后从 Firebase Auth 删除用户。重试由既有恢复调度器处理，保留短期最小删除标记以清理延迟产生的对象。API 服务账号仅新增 `firebaseauth.users.delete` 所需自定义角色。支付凭证及法定财务记录按 Stripe 与适用义务保留。
- GA4 使用 Firebase Production 项目关联的 VoyCrew 属性及专用 Web 流。前端标签仅在统计同意后加载，禁止广告用途及增强型衡量，手工发送已允许的产品事件和无查询串页面路径。拒绝时删除统计 Cookie，并撤销存储的统计客户端标识。Local Dev 事件仅写入本地 dataLayer。
- 付款统计通过 Stripe `invoice.paid` 与账单编号去重，在账单事务内记录待发送事件。恢复任务在再次检查已同意统计后，通过 GA4 Measurement Protocol 提交 `purchase`，重试与实际付款状态独立。`GA_API_SECRET` 仅存 Production Secret Manager，由 API 专用账号访问。
- 公共站以英语根路径及 `/es`、`/pt`、`/zh` 提供预渲染页面，公开政策与 `/compare-audio-files`、`/podcast-review-checklist` 指南独立路由，服务端按页面设置 HTML 语言。每页 canonical、互惠 hreflang 与各语 sitemap 指向主域名；`/en` 及对应英文路径永久重定向。Open Graph 生成品牌分享图，首页包含 Organization、WebSite、WebPage 与 SoftwareApplication JSON-LD，指南包含 Article JSON-LD；公开页脚使用可抓取的语言与指南链接。工作台和 Local Dev 使用禁止索引配置。已同意统计的访问可按公开落地页与指南 CTA 归因。
- Production Cloud Billing 按 HKD 390（约 USD 50）月预算设置 50%、90%、100% 实际支出告警；Cloud Monitoring 检查网站及 API HTTPS 可用性并跟踪 Cloud Run 服务 5xx、worker 失败及 Stripe Webhook 5xx，通过项目负责人邮箱通知。
