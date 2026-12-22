# 四语评测

依据 PRD §9.2，为英语、西语、葡语、中文分别准备至少 20 组经授权的真实返稿，以及包含至少 100 个关键事件的可控挑战集。只在本地隔离的评测环境处理已授权的录音。音频、真实转录和实际评测 manifest 保存于私有存储，不提交仓库。

`manifest.example.json` 是未通过验收的空模板。一个样本的标注结构如下（仅说明字段）：

```json
{
  "id": "episode-42-v2-v3",
  "language": "zh",
  "group": "real",
  "oldAudio": "private/episode-42-v2.m4a",
  "newAudio": "private/episode-42-v3.m4a",
  "groundTruth": [
    {
      "kind": "replaced",
      "critical": true,
      "oldSpan": {"startMs": 12340, "endMs": 12880, "text": "两百万"},
      "newSpan": {"startMs": 12310, "endMs": 12850, "text": "两千万"}
    }
  ],
  "speechCoverage": {
    "old": {"speechMs": 0, "reliableMs": 0},
    "new": {"speechMs": 0, "reliableMs": 0}
  },
  "listenVerifiedItemIds": [],
  "baselineReviewSeconds": 0,
  "assistedReviewSeconds": 0,
  "assistedQualityPassed": false
}
```

时间范围使用实际毫秒，新增/删除在缺失一侧填写真实零长锚点；关键事件单独标注。对同一节目使用共同数据切分，阈值调参与最终测试保持独立。人工审核标记实际双时间轴可靠语音覆盖、试听定位通过的检测项 ID、传统流程与 EditEar 耗时，确认相同审核质量要求。另应评估误报、无变化和非语音场景。

## 可控挑战集生成

在 macOS 安装首发四语系统语音并具备 `say` 与 ffmpeg 后，可运行：

```bash
python3 evaluation/generate_challenge.py evaluation/challenge-data --workers 4
```

默认每语 10 对音频，每对 10 个独立关键改动，共 40 对音频和 400 个事件。使用合成语音与完全相同的共享 PCM 片段，构造数字量级、货币单位、名称、否定词的替换、增加与删除；旧/新轴标签来自实际拼接边界，缺失侧为零长锚点。不同样本切换两种语音与语速，合成样本标记为 `challenge`，不计入真实返稿 20 对要求。已生成的样本可断点复用，音频目录被 Git 忽略。

`groundTruth` 关键片段可以提供 `alternatives`（等价书写）和 `requiredTerms`（必须命中的关键数值/名称/否定词），以免把只有通用上下文的候选计作关键变化命中。真实样本仍应由人工逐条核对语义和双轴定位。

使用生成的合成集检查声学锚点及亚秒级偏移，无需模型调用：

```bash
PYTHONPATH=backend backend/.venv/bin/python evaluation/acoustic_diagnostic.py evaluation/challenge-data/manifest.json
```

诊断使用已知的共享 PCM 区间及 100 毫秒偏移容差，报告锚点覆盖、偏离区间时长比例及中心位置精度，满足独立的调参与回归需求。实质内容召回和人工听审仍按完整门禁测量。

以下命令从同一个合成集构造两版接近 180 分钟的录音，执行实际解码、波形与声学特征提取、双版匹配，并报告用时及 Python 进程峰值常驻内存。执行时需预留约 2 GiB 临时磁盘空间。可通过 `--minutes 1` 快速验证命令；正式资源评估仍需使用 Production 对应的 CPU、内存及真实模型配置。

```bash
PYTHONPATH=backend backend/.venv/bin/python evaluation/long_audio_diagnostic.py evaluation/challenge-data/manifest.json
```

## 执行

1. 启动配置真实 OpenRouter STT 的本地 API（见主 README）。在专用评测环境将账户额度配置为样本所需范围。
2. 复制模板并在 `samples` 数组填入真实标注及音频路径。
3. 运行实际分析并保存检测输出：

```bash
python3 evaluation/run.py /path/to/private-manifest.json --output /path/to/private-results.json --resume
```

该脚本通过真实生产分析代码上传音频、提交自动语种比较并获取结果，可按 `--language en/es/pt/zh` 分语言运行。真实分析消耗 OpenRouter 用量。此脚本记录自动语种结果，识别失败或错误时按标注语种重新分析，以独立评估内容检测和语言纠正路径。通过 `--resume` 复用已成功完成、原始音频 SHA-256、标注、构建提交和分析模型配置均一致的样本；每对分析完成后原子保存已累计的结果。使用云端 API 时可在安全环境变量 `EDIT_EAR_EVAL_ID_TOKEN` 中提供测试用户的短期 Firebase ID Token。长评测使用专用环境并调整比较、上传与分钟额度。

人工补齐各样本测量值、运行和隐私验证、试点数据后，设置 `releaseConfig` 为本次固定发布配置（`buildRevision`、`pipelineVersion`、`modelVersions`，其中每个样本实际结果包含同样的版本信息）。正式发布门禁同时匹配镜像构建源提交和模型路由，避免把旧配置的测试成绩用于新版本。执行门禁：

```bash
python3 evaluation/gate.py /path/to/private-results.json
```

门禁按双轴时间重叠与文本证据独立匹配事件，零长锚点容差 2 秒，非零范围 IoU 至少 0.25。文本按完整词与数字序列匹配关键证据，优先匹配关键事件。统计每语召回、关键事件召回及挑战集漏报、每 60 分钟误报的均值/中位数/P90、双版人工测得的可靠语音覆盖率、试听定位、自动语种和审核人工时间。所有真实返稿样本均需提供两种流程的有效审核耗时及等质量确认。门禁核验实际上传文件的 SHA-256、比较 ID、检测项 ID 与标注的唯一性，同一录音对重命名或反转顺序不能重复计为独立样本；评测期间文件更改须重新核对标注后运行。无法判断区域不计为命中真实内容改动，也计入需检查项。记录人工一致性和审阅分歧，冻结匹配规则并保留评测数据及配置版本。任何一个语种、证据或运营/试点门槛未达标，门禁返回非零状态。
