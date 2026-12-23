# EditEar SEO / GEO 诊断与优化

日期：2026-12-22。对象：`https://editear.com/` 生产站及本地代码。GEO 指生成式搜索（如 Google AI Overviews、ChatGPT Search）的内容发现、理解及引用优化。

## 1. 主要发现

EditEar 已具备静态预渲染、独立语言 URL、canonical、hreflang 和 sitemap 等技术基础。当前最需要改善的是可索引的主题覆盖、品牌和产品描述、相关任务的专门落地页以及真实搜索数据的积累。产品定位应持续聚焦播客剪辑返稿的内容验收，兼顾对比两份录音时的语音内容差异。泛音频处理工具、播客编辑软件与听众寻找播客评价具有不同需求。

## 2. 搜索数据与关键词

### 2.1 Google Trends 实际数据

通过 Google Trends Explore 页面读取全球、过去 12 个月、Web Search、全部类别，检索类型为 Search term。图表周度时间从 2025-12-21 到 2026-12-20，最后一周可能不完整。以下数值为同一组归一化相对指数的页面显示均值，各组独立归一化至 0–100，低搜索量或取整可能显示为 0。数据不代表月搜索次数、市场规模、竞争程度或站点流量。

| 第 1 组搜索词 | 平均热度 | 观察 |
|---|---:|---|
| audio comparison | 49 | 2026-06-07 周达到 100，10 月之后明显低于前半年 |
| podcast editing | 9 | 5 月 10 日、24 日周达 15；秋季后回落，仍具内容引导价值 |
| podcast editing software | 1 | 2026-04-19 周达 4；泛编辑器需求，相关查询包括 best/free podcast editing software |
| audio diff | 1 | 3–6 月多周为 2–3，之后多为 0–1 |
| compare audio files | 0 | 部分周为 1–2；平均值显示 0，相关查询样本不足 |

[Google Trends 第 1 组](https://trends.google.com/trends/explore?date=today%2012-m&q=podcast%20editing,compare%20audio%20files,podcast%20editing%20software,audio%20comparison,audio%20diff&hl=en)

| 第 2 组搜索词 | 平均热度 | 观察 |
|---|---:|---|
| audio review | 41 | 2026-06-07 周达 100，含混音、音频评价及听审等多种意图 |
| compare audio | 3 | 2026-02-01 周达 17；其余多数周为 1–6 |
| podcast approval | 1 | 多数周为 0–1，小语义范围 |
| compare audio files | 0 | 在此组尺度下低于可靠显示量级 |
| audio diff | 0 | 在此组尺度下低于可靠显示量级 |

[Google Trends 第 2 组](https://trends.google.com/trends/explore?date=today%2012-m&q=compare%20audio%20files,audio%20diff,compare%20audio,audio%20review,podcast%20approval&hl=en)

`podcast editing software` 的组内相关查询以 `best podcast editing software`（100）、`video editing software`（65）、`free podcast editing software`（56）为主。`podcast editing` 的上升相关查询包含 `adobe podcast enhance`（+90%）和 `how to start a podcast on spotify`（Breakout）。这反映相关词存在编辑器、录制、美化和节目入门等不同任务。不要凭该趋势预估返稿审核市场的增长，两个宽泛音频关键词在同一时间段的下降也需要更长历史和细分地区验证。

数据口径见 [Google Trends 数据说明](https://support.google.com/trends/answer/4365533)。本次未指定国家市场，使用全球同组英文词进行方向性研究。包含 `podcast quality control` 与 `podcast edit review` 的进一步比较未正常返回图表，因此没有为这些词提供趋势指数。各语言市场的绝对搜索量、趋势和地域优先级仍需后续独立数据验证。

### 2.2 搜索结果与内容机会

本次使用公开搜索引擎结果进行意图抽样。`site:editear.com` 查询无结果，不能据此判定 Google 是否已收录全部页面。正式索引状态须以 Search Console 检查为准。

| 关键词方向 | 结果中常见需求 | 产品内容决策 |
|---|---|---|
| compare audio files / audio comparison / audio diff | 两份混音或母带的 A/B 比较、音质、波形、匹配与差异区间 | 优先建设音频内容差异指南，明确对应语句和双时间码，提供可听示例。 [MKDiff](https://mkdiff.com/en/compare-audio-files)、[SyncMuse](https://syncmuse.co/tools/diff) |
| compare audio transcripts / compare recordings | 转录、语音信息比较与检索 | 强调增删、替换、移动、原新证据及人工确认。 [Speak AI](https://speakai.co/how-to-compare-audio-files/) |
| podcast review and approval / podcast quality control / podcast editing revisions | 时间戳反馈、返稿流程、最终批准 | 建设质量审核清单，展示已有修改要求如何核对、如何记录结论。 [Soneam](https://www.soneam.com/podcast-review-approval/)、[SceneNote](https://scenenote.app/guides/for/podcasters) |
| podcast editing software | 录制、剪辑、降噪、发布工具的发现或购买 | 首页解释在制作流程中的角色。低优先级投入泛软件词专题。 |

西语、葡语公开结果抽样也出现音质、波形比较以及转录相似度分析等任务，分别参考 [Audio Comparer Español](https://audiocomparer.com/es/articles/compare-two-audio-files.html)、[Speak AI Português](https://speakai.co/pt/como-comparar-arquivos-de-audio/)；中文语义内容对比场景可通过「播客返稿验收」「音频内容差异」「剪辑审核」「发布前质量检查」覆盖。这些为搜索意图假设，未取得本地市场搜索量。

### 2.3 四语内容映射

| 页面 | English | Español | Português | 中文 |
|---|---|---|---|---|
| 首页 | podcast edit review, audio comparison | revisión de pódcasts, comparación de audio | revisão de podcasts, comparação de áudio | 播客剪辑返稿验收、音频对比工具 |
| `/compare-audio-files` | compare two audio files, compare spoken content, audio diff | comparar dos archivos de audio, diferencias de contenido hablado | comparar dois arquivos de áudio, diferenças na fala | 对比两份音频文件、语音内容差异 |
| `/podcast-review-checklist` | podcast review checklist, quality control, revision approval | lista de revisión, control de calidad de pódcasts | checklist de revisão, controle de qualidade de podcasts | 播客审核清单、发布前质检、修改要求核对 |

各页面承接独立任务，共用现有试听示例与审核工作台。首页新增直接回答产品能力、可识别差异、免费额度、支持格式和留存期限的问题，减少潜在客户及生成式搜索理解产品所需的跳转。

### 2.4 生成式检索的初始抽样

使用自然语言检索 “What tool can compare an edited podcast episode with the previous audio version to identify changes in what was said and review revisions?”、“Which tools help podcast producers verify requested edits before approval with transcript differences and timecodes?” 和 “How do I compare two audio recordings and find changes in spoken content when edits shift the timestamps?”。返回的公开检索样本出现 [MKDiff 指南](https://mkdiff.com/en/guides/compare-audio-files-in-browser)、[SceneNote](https://scenenote.app/guides/for/podcasters) 及 [Diffio](https://diffio.ai/compare-audio/) 等工具内容，未发现 EditEar 官方页面。这说明目前缺少可被这类查询直接检索到的自有内容证据。该抽样衡量公开检索可见性，尚未独立测量各 AI 搜索产品的最终答案引用。

## 3. 生产站技术基线

### 3.1 HTTP 与索引基础

| 检查项 | 实测结果 | 本次处理 |
|---|---|---|
| HTTPS 主域名及语言首页 | `/`、`/es`、`/pt`、`/zh` 均 200，HTTP → HTTPS 301 | 基础正常 |
| robots.txt | 200；通用 `Allow: /`，指向 Sitemap | 搜索爬虫包括 OAI-SearchBot 可按通用规则访问 |
| sitemap.xml | 20 个 URL，覆盖四语首页及四类政策，有语言 alternate | 扩充至 28 个正式 URL，含 8 个指南页 |
| canonical / hreflang | 四语言首页均有自引用、全部语言及 `x-default` | 新增指南同样设置；英语根路径保持一致 |
| `/en`、`/en/terms` | 307 临时重定向至根路径及对应英文页 | 改为 308 永久重定向 |
| 非英文 HTML | `/es`、`/pt`、`/zh` 初始 `<html lang="en">`，客户端随后纠正 | 按语言在服务端渲染正确的 `<html lang>` |
| `/workspace` | 200，HTML 有 `noindex, nofollow`，未进入 sitemap | 保持可抓取 noindex，避免把私有工作台作为搜索落地页 |
| 不存在的随机路径 | 404 | 保持实际 404 状态 |
| 社交分享图与图标 | `/opengraph-image`、`/icon.svg` 均 200 | 分享标题跟随产品定位，OG 语言及 alternate 更完整 |
| `https://www.editear.com/` | TLS 握手未成功；主域正常 | 后续确认域名配置，若将 www 作为入口，需要 TLS 和主域 301/308 |
| 搜索分析 | HYPD Search Console 已连接但未选择站点；关键词研究工具当前套餐不可用 | 无站点级关键词曝光、点击、CTR、索引及外链数量数据，待选站点后补充 |

生产测得的 TTFB（单次请求、无额外缓存控制）为首页 0.49s，三种非英文首页约 0.14–0.16s；首页原始 HTML 约 42.8 KB。单次 HTTP 请求无法代表真实用户性能或地域表现。

### 3.2 PageSpeed Insights 测试

2026-12-22 14:59（GMT+8），Lighthouse 13.9.0 实测正式首页，移动端模拟 Moto G Power / Slow 4G。桌面和移动端均未提供真实用户 CrUX 数据。

| 指标 | 移动端 | 桌面端 |
|---|---:|---:|
| Performance | 100 | 100 |
| SEO | 100 | 100 |
| Accessibility | 97 | 97 |
| Best Practices | 100 | 100 |
| FCP | 0.9s | 0.3s |
| LCP | 0.9s | 0.3s |
| TBT | 10ms | 0ms |
| CLS | 0.008 | 0.004 |
| Speed Index | 0.9s | 0.4s |

[生产移动端报告](https://pagespeed.web.dev/analysis/https-editear-com/5q3gchkit9aq3xn47uz90m?form_factor=mobile) · [生产桌面端报告](https://pagespeed.web.dev/analysis/https-editear-com/5q3gchkit9aq3xn47uz90m?form_factor=desktop)

- 基础技术评分已很高，Lighthouse SEO 评分仅覆盖部分基础检查，不能作为关键词排名或 GEO 引用结果。
- 移动端还报告渲染阻塞约 100ms、未使用 JavaScript 107 KiB、旧版 JavaScript 14 KiB，以及 Firebase Auth iframe 94 KiB/30 分钟缓存（估计可节省 81 KiB）。Firebase 的认证资源由服务商控制，暂不改变登录初始化及供应商缓存配置。后续有充分真实用户数据时再评估按需加载。
- 可访问性失败项已定位到统计同意提示中的隐私政策链接，和周边文字仅依赖颜色区分。本次增加常驻下划线。
- 未取得真实用户的 LCP、INP、CLS 分布；上线后继续通过 PageSpeed/CrUX 与 Search Console 核对。Lighthouse 分值及实验室数据可能随网络、缓存、加载状态波动。

## 4. GEO、站内信息结构与信任

| 优先级 | 诊断 | 已落实的变化 |
|---|---|---|
| P0 | 首页只提供很短的品牌文案和交互预览，搜索引擎较难确定工具能力及适用任务 | 四语标题、描述和主文案包含播客返稿、音频内容比较、试听与反馈 |
| P0 | 除首页、政策外缺少公开且可独立满足检索意图的页面 | 新增两个四语指南，覆盖实际操作步骤、典型例子、质检清单、支持格式、限制与收费规则 |
| P0 | 语言选择器通过 JS 路由，站内语言版本缺少常规实际链接 | 页脚加入本页面各语言版本链接，指南也在首页和公共页脚中直接链接 |
| P1 | 仅有简单 SoftwareApplication JSON-LD，缺少明确的网站、发布者和内容关系 | 首页使用 Organization、WebSite、WebPage、SoftwareApplication/WebApplication 实体，指南使用 Article；稳定实体 ID 互相引用 |
| P1 | 交互示例可验证，缺少便于检索引用的文字说明 | 指南给出真实产品能力的示例、双版本独立时间码及人工复核流程；将演示链接与相应文字指引互联 |
| P1 | 转录及对齐的适用边界、文件处理、价格需用户自行寻找 | 首页问答与指南明确格式、时长、语种、一次性免费额度、保留期限和人工决策。示例为说明性案例，未将其作为实测准确率或客户证言 |
| P1 | 所有网页的 GA4 `page_view` 标题曾统一为 EditEar，路径白名单不包含指南 | 新指南路径加入白名单，页面标题区分，指南 CTA 沿用 `start_review` 并标记 `source=guide` |

Google 的 AI 搜索使用搜索索引与常规排名基础，强调原创、有用、可访问内容。通过自然语言问题、具体核对步骤、试听证据和事实明确的产品参数建设内容，而非为同义词批量生成页面。Google 软件富结果通常还需要真实用户评价或评分，当前仅提供客观结构化产品信息，无虚构评分。通用 robots 许可满足 ChatGPT Search 的爬虫访问条件之一，仍须确保网络和 CDN 不拒绝实际爬虫请求。

- [Google 生成式搜索优化官方指南](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide)
- [Google 多语言网站 hreflang 指南](https://developers.google.com/search/docs/specialty/international/localized-versions)
- [Google 软件应用结构化数据](https://developers.google.com/search/docs/appearance/structured-data/software-app)
- [OpenAI ChatGPT Search](https://help.openai.com/en/articles/9237897-searching-the-web-with-chatgpt)

## 5. 后续数据闭环与验收

目前以 Google Trends 的相对搜索需求、公开搜索结果、HTTP、页面源码与 Lighthouse 作为基线。尚未取得站点专属搜索表现、索引覆盖、外链数及绝对关键词搜索量，不能量化预计流量和提升幅度。

| 周期 | 数据和动作 | 验收口径 |
|---|---|---|
| 上线当天 | 验证正式 28 个 URL、canonical、互惠 hreflang、robots/noindex、公开演示、真实响应与分享图；在 Search Console 提交 sitemap 并检查三类页面代表 URL | 200 正常可索引、无误指向、重定向 308；工作台仍 noindex；索引提交已记录 |
| 第 1–2 周 | 获取 GSC Page Indexing 与搜索表现，按国家、设备、页面、查询建立基线 | 记录发现/索引状态、曝光、点击、CTR、平均位置，按品牌及非品牌查询分开 |
| 第 4 周 | 对比相同长度周期，检查新增指南的曝光、查询和 GA4 合格对比启动 | 使用 GSC 自然搜索数据，GA4 按 Organic Search 和已同意统计的用户衡量 `start_review`、`comparison_started`、`comparison_completed` |
| 第 8–12 周 | 根据真实查询迭代首屏标题、指南内容；向播客制作社群和合作方分享可试听的实例及质量审核清单；补充授权真实案例 | 追踪新引用域/真实相关外链、非品牌曝光和有效对比；没有足够数据的分组不计算提升比例 |

生成式搜索可建立固定四语查询样本，例如 “How do I compare an edited podcast with the previous cut?”, “How can podcast producers confirm revision requests?”, “What tools detect spoken content changes between two audio files?” 及同语种等价问题。每月在 ChatGPT Search 和 Google 可用 AI 搜索模式中记录是否出现 EditEar、引用 URL、回答是否准确地说明人工审核及支持边界。搜索生成内容具有随机性与地区差异，记录日期、语言和重复实验；同时观察 GA4 中可识别的外部 AI 引荐来源及 GSC 提供的 AI 搜索报告。真实授权案例和经评测的客观结果是后续提升可引用性和品牌可信度的重要内容来源。

## 6. 本地实现验收

- Production 模式 Next.js 构建、TypeScript 检查、Prettier 检查及 14 个静态公开资源验证通过。
- 读取构建实际 HTML 和 sitemap，28 个正式 URL 均有正确的语言标记、唯一 H1、自引用 canonical、五个 hreflang（四语及 `x-default`）、描述及品牌分享图地址。四语首页和八个指南的 JSON-LD 均可解析。七个英文别名均输出 308 和正确的目标路径。工作台输出 `noindex, nofollow`。分享图实际生成 PNG。
- 全部 17 项前端 Playwright 测试均已通过（常规回归 16 项，独立 Firebase Auth Emulator 补跑登录测试及新增指南统计测试 2 项）。覆盖原有营销和法律页、统计同意及新页面路径去查询串、示例媒体、四语导航、八个新增指南、移动端宽度、真实页面链接及重定向，以及原有四语审核、上传续传、试听和账号操作流程。

## 7. 生产发布验收（2026-12-22）

已通过 Firebase App Hosting 从经过验证的前端源码发布至 `editear-prod` / `editear-web`（`us-central1`，构建 `build-2026-12-22-006`），rollout 成功。生产域名实测结果如下。

- 28/28 个正式公开页面返回 HTTP 200，包括 8 个新增指南。检查了唯一 H1、标题、描述、服务端 HTML 语言、canonical、自引用与四语互惠 hreflang、分享图片、指南及页脚语言链接。首页产品实体及指南 Article JSON-LD 验证通过。在浏览器内打开并成功切换两篇中文指南。
- `robots.txt` 返回 HTTP 200，允许通用搜索爬虫访问并引用正式 Sitemap；`sitemap.xml` 返回 HTTP 200，含 28 个不重复正式 URL，且每个 URL 均包含四语及 `x-default` 关联。七个英文别名返回 308 并指向对应正式 URL。
- `/workspace` 返回 `noindex, nofollow` 且未进入 Sitemap，不存在的 URL 返回 404，品牌分享图返回有效 PNG。使用 Googlebot 及 OAI-SearchBot User-Agent 请求新增指南均返回可访问的 HTTP 200 HTML；此请求验证不代表搜索引擎已经实际抓取或收录。
- 在 Google Search Console 的 `editear.com` 域名属性重新提交正式 Sitemap，系统确认提交成功，状态为 `Success`，已发现页面数从 20 更新为 28。页面实际索引及自然搜索表现仍需依照 §5 进行持续观察。

[生产站](https://editear.com/) · [Sitemap](https://editear.com/sitemap.xml) · [Google Search Console](https://search.google.com/search-console/sitemaps?resource_id=sc-domain%3Aeditear.com)
