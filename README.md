<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.jpg">
  <img src="docs/readme/banner-light.jpg" width="880" alt="数命 SPU 社区 · 五个社区服务智能体的 PC 网站（题图插画为 AI 生成）">
</picture>

# 数命 SPU 社区 · 五个社区服务智能体的 PC 网站

A PC website with five AI community-service agents in Wuhan: market stalls, AI diagnosis, a bilingual guest assistant, a time capsule and remote shift scheduling.<br>
市集开店、企业诊断、住客问答、写信给十年后、远程上岗排班，由 SAIG 大模型在服务端协助 · SAIG 黑客松赛题 #30–#34

[![SAIG](https://img.shields.io/badge/SAIG-%E7%9C%9F%E5%AE%9E%E6%8E%A5%E5%85%A5-2ea44f?style=flat-square)](#真实接入-api-声明)
![模型](https://img.shields.io/badge/%E6%A8%A1%E5%9E%8B-qwen4--max%20%C2%B7%20qwen--image--2.0-2468f6?style=flat-square)
![语音](https://img.shields.io/badge/%E8%AF%AD%E9%9F%B3-%E7%81%AB%E5%B1%B1%20Seed--TTS%203.0-orange?style=flat-square)
[![线上演示](https://img.shields.io/badge/%E7%BA%BF%E4%B8%8A%E6%BC%94%E7%A4%BA-spu--community.netlify.app-0f766e?style=flat-square)](https://spu-community.netlify.app)
![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020.3-339933?style=flat-square&logo=nodedotjs&logoColor=white)
[![检查脚本](https://img.shields.io/badge/%E6%A3%80%E6%9F%A5%E8%84%9A%E6%9C%AC-check--ai%20%C2%B7%20check--30%E2%80%A634-blue?style=flat-square)](#测试)
![仓库](https://img.shields.io/badge/%E4%BB%93%E5%BA%93-%E4%B8%8D%E5%90%AB%E5%AF%86%E9%92%A5-lightgrey?style=flat-square)

[在线演示](https://spu-community.netlify.app) · [导师演示导航](https://spu-community.netlify.app/guide.html) · [演示视频](#赛题对应) · [界面预览](#界面预览) · [快速开始](#快速开始) · [真实接入声明](#真实接入-api-声明)

</div>

> [!IMPORTANT]
> **评委 3 分钟路线**
> 1. 打开[导师演示导航页](https://spu-community.netlify.app/guide.html)。左边是每题的任务、验收标准和讲稿，右边是网站画面，点步骤卡片画面自动跳转。线上顶栏显示「模型未配置 · 规则版本」，原因见下方说明。
> 2. 打开[#30 市集开店](https://spu-community.netlify.app/#market)，点「开一家新店」→「填入新摊位」→「生成店铺」。线上会标「规则版本 · 后端没有配置模型密钥」，价格核对和红线核对照常显示；再点「填入夸大说法」，页面提示「发现 2 处夸大用语：生成店铺时会自动拦截」。
> 3. 要看模型实时生成和语音朗读，按[快速开始](#快速开始)在本机配好密钥后 `npm run dev`，打开 http://127.0.0.1:5180/guide.html 。顶栏变成「SAIG · qwen4-max 已连接」，点一下会现场发送「只回复 SAIG OK」；#30 说三句话，实测模型 11.5 秒生成店铺页。

> [!NOTE]
> - 线上站没有配置密钥：2026-12-19 查看 `/api/ai/status` 和 `/api/tts/status`，都返回 `configured: false`。线上各题走规则版本并标「规则版本」，不冒充 AI；语音朗读不可用，只显示文字。
> - 线上构建早于仓库最新提交：2026-12-19 查看，线上样例店铺仍显示旧标签「SAIG 预生成」，仓库代码里已改为「快照 · 日期」。
> - 所有人物、店铺、企业、住客和员工都是虚构的，数据均为模拟。网站的 9 张配图是设计阶段用 imagegen 生成的（见 [生成提示词.md](生成提示词.md)），本页题图也用了其中的首页主视觉。

## 一眼看懂

- **解决什么**：把市集开店、企业 AI 转型诊断、老洋房住客问答、给十年后的自己写信、残障伙伴远程上岗排班这五个社区服务，放进同一个网站。
- **给谁用**：市集摊主、中小企业、巴公房子的住客和前台、社区居民、机器人咖啡厅的伙伴和店长。所有人物、店铺、企业和员工都是虚构的。
- **AI 做了什么**：SAIG qwen4-max 在服务端实时生成店铺页、主持诊断访谈并写报告、按资料用中英文作答、陪聊后用原话排成信、把一句话整理成可用时段；qwen-image-2.0 给信配图；火山引擎 Seed-TTS 3.0 朗读回答和播报。
- **最值得看的一处**：打开[导师演示导航页](https://spu-community.netlify.app/guide.html)。左边是每题的任务、验收标准和讲稿，右边是网站画面，点步骤卡片画面自动跳转。本地配好密钥后，#30 说三句话，模型 11.5 秒生成店铺页。
- **怎么保证可靠**：价格、排班、核验、计时结算由确定性代码计算；模型输出要先过服务端校验（原话核对、金额对账、红线扫描）才显示；每处内容都标来源：实时 SAIG、规则版本、快照或固定内容。

| 评审入口 | 地址 |
|---|---|
| 在线演示 | https://spu-community.netlify.app （线上暂未配置模型密钥，各题走规则版本，见「线上演示版」） |
| 代码仓库 | https://github.com/zhengsuanfa/spu-community |
| 演示视频 | 每题一段，见「赛题对应」 |
| 评委页面 | 导师演示导航 https://spu-community.netlify.app/guide.html （仓库文件 [public/guide.html](public/guide.html)） |

## 界面预览

先看全貌：社区首页（服务大厅）。下面五张每题一张，左边写这道题做什么、AI 用在哪，右边是本仓库 `public/shots/` 里的真实截图。截图拍于去掉硬编码之前，没有重拍。样例上的旧标签已经改了：「SAIG 预生成」现在是「快照 · 日期」，样例问法上的「SAIG · 秒数」现在是「快照」，自测历史的「SAIG 实测」现在是「历史记录 · 日期」。

<p align="center"><img src="previews/00-1%20社区首页%20·%20服务大厅.png" width="880" alt="数命 SPU 社区首页：豚豚和五个服务入口"></p>
<p align="center"><img src="docs/readme/preview-30.jpg" width="880" alt="#30 市集开店：说三句话，生成店铺页和商品卡"></p>
<p align="center"><img src="docs/readme/preview-31.jpg" width="880" alt="#31 企业诊断：≤10 问访谈，出诊断和工期价格"></p>
<p align="center"><img src="docs/readme/preview-32.jpg" width="880" alt="#32 住客助手：中英文问答，史实带出处角标"></p>
<p align="center"><img src="docs/readme/preview-33.jpg" width="880" alt="#33 时间胶囊：陪聊后用原话成信，只存密文"></p>
<p align="center"><img src="docs/readme/preview-34.jpg" width="880" alt="#34 远程上岗：确定性排班，独立核验，计时结算"></p>

配图由 [docs/readme/make_art.py](docs/readme/make_art.py) 生成，素材取自 `public/shots/` 和 `public/art/`；字体（马善政楷书、思源黑体）不放进仓库，运行时用 `--fonts` 指定。

## 真实接入 API 声明

> 本项目接入了真实的 SAIG 大模型 API（OpenAI 兼容接口，`/chat/completions`、`/images/generations`）和火山引擎豆包语音合成 API。界面上标渐变色「SAIG · 模型名 · 用时」徽标的内容，都是服务端拿 `.env` 里的密钥实时调用模型得到的，不是 mock，也不是预录。灰色「快照 · 日期」「历史记录 · 日期」是事先用同一流程真实调用 SAIG 后保存的结果，页面不把它们当作这次实时生成。模型不可用时界面标「规则版本」或「固定问题 / 固定问法 / 固定话术」，不会冒充 AI。仓库里不含任何密钥，只提供 [.env.example](.env.example) 里的变量名。

下表是当前代码里全部 18 个模型任务和语音合成。前端统一调 `POST /api/ai/task/<任务名>`，提示词都在服务端。

| AI 能力 | 模型 | 调用入口 | 代码位置 | 模型不可用时 |
|---|---|---|---|---|
| 连接测试「只回复 SAIG OK」（导航页、`check-ai`） | SAIG qwen4-max | `ping` | [`server/tasks/ping.mjs`](server/tasks/ping.mjs) | 导航页显示「连接失败 · 规则版本」 |
| 首页一句话导航 | SAIG qwen4-max | `home.route` | [`server/tasks/home.mjs#L11`](server/tasks/home.mjs#L11) | 按关键词跳转 |
| #30 三句话生成店铺页和商品卡（流式；带照片时先做图片理解） | SAIG qwen4-max | `market.build` | [`server/tasks/market.mjs#L342`](server/tasks/market.mjs#L342) | 规则版生成店铺，标「规则版本」 |
| #30 店铺智能体回答顾客（流式，答完逐个对账金额） | SAIG qwen4-max | `market.answer` | [`server/tasks/market.mjs#L351`](server/tasks/market.mjs#L351) | 按店铺资料规则回答，标「规则版本」 |
| #30 智能体自测 18 题 | SAIG qwen4-max | `market.exam` | [`server/tasks/market.mjs#L370`](server/tasks/market.mjs#L370) | 显示失败原因，规则版对照照常显示 |
| #31 访谈出题与追问（流式） | SAIG qwen4-max | `diagnosis.turn` | [`server/tasks/diagnosis.mjs#L407`](server/tasks/diagnosis.mjs#L407) | 改用固定问法，标原因 |
| #31 抽取企业画像 | SAIG qwen4-max | `diagnosis.profile` | [`server/tasks/diagnosis.mjs#L452`](server/tasks/diagnosis.mjs#L452) | 规则抽取 |
| #31 诊断报告（流式；只判复杂度，不报价） | SAIG qwen4-max | `diagnosis.report` | [`server/tasks/diagnosis.mjs#L460`](server/tasks/diagnosis.mjs#L460) | 规则版本报告，标原因 |
| #32 中英文问答（流式，带出处角标） | SAIG qwen4-max | `guest.answer` | [`server/tasks/guest.mjs#L219`](server/tasks/guest.mjs#L219) | 规则版本回答，标原因 |
| #32 回答互译（流式） | SAIG qwen4-max | `guest.translate` | [`server/tasks/guest.mjs#L262`](server/tasks/guest.mjs#L262) | 提示「翻译暂不可用」，不出译文 |
| #32 前台 AI 建议回复 | SAIG qwen4-max | `guest.suggest` | [`server/tasks/guest.mjs#L285`](server/tasks/guest.mjs#L285) | 规则模板回复，标题写「规则模板回复」 |
| #33 陪聊追问（流式） | SAIG qwen4-max | `capsule.chat` | [`server/tasks/capsule.mjs#L95`](server/tasks/capsule.mjs#L95) | 固定问题，标「规则版本」和原因 |
| #33 原话成信 | SAIG qwen4-max | `capsule.compose` | [`server/tasks/capsule.mjs#L147`](server/tasks/capsule.mjs#L147) | 原话直排 |
| #33 配图：先写画面描述，再画 512×512 图 | SAIG qwen4-max + qwen-image-2.0 | `capsule.art` | [`server/tasks/capsule.mjs#L166`](server/tasks/capsule.mjs#L166) | 保留预设封面 |
| #34 一句话整理可用时段 | SAIG qwen4-max | `coffee.availability` | [`server/tasks/coffee.mjs#L126`](server/tasks/coffee.mjs#L126) | 本机规则解析 |
| #34 理解语音和输入口令 | SAIG qwen4-max | `coffee.command` | [`server/tasks/coffee.mjs#L143`](server/tasks/coffee.mjs#L143) | 本机口令表 |
| #34 排班说明（数字与排班结果逐个核对） | SAIG qwen4-max | `coffee.explain` | [`server/tasks/coffee.mjs#L177`](server/tasks/coffee.mjs#L177) | 按排班结果套模板说明 |
| #34 培训答疑（只依据培训材料） | SAIG qwen4-max | `coffee.ask` | [`server/tasks/coffee.mjs#L197`](server/tasks/coffee.mjs#L197) | 本机检索培训要点 |
| 朗读：#32 回答、#34 播报、导航页试听 | 火山引擎 Seed-TTS 3.0 | `POST /api/tts` | [`server/tts.mjs`](server/tts.mjs) | 只显示文字，不用系统自带语音 |

所有 SAIG 调用都经过 [`server/saig.mjs`](server/saig.mjs)（超时、并发上限、错误分类、只重试一次）；任务注册表在 [`server/tasks/index.mjs`](server/tasks/index.mjs)；前端的降级逻辑在 [`src/ai.js`](src/ai.js)（`withFallback`）。

以下由代码确定性完成，不调用模型：#30 价格出自原话的校验、夸大用语剔除、智能体回答的金额对账、漏收商品提示；#31 工期和价格公式、原话逐字核对、收益数字红线扫描；#32 资料检索、证件号和手机号打码、索要证件句子的替换；#33 原话逐句校验、AES-256-GCM 加密、NFC 卡链接；#34 排班、独立核验、计时结算。

真实调用证据：
- [20问测试记录](public/docs/32/20问测试记录.md)：2026-12-19 18:10 经 `/api/ai/task/guest.answer` 实答 20/20，逐题记录用时。
- [#30 样例快照](src/pages/market/samples-ai.js)、[#31 样例快照](src/pages/diagnosis/sample-ai.json)、[#33 示例快照](src/pages/capsule/sample-ai.js)：同一流程真实调用 SAIG 后保存，记录了模型名、用时和生成日期，每家或每步取第一次成功的结果，不挑选。
- 「测试」一节记录了 2026-12-19 的真实联调结果，包括 SAIG 限流时没跑完的几项。

线上站当前状态：2026-12-19 查看时，https://spu-community.netlify.app/api/ai/status 和 `/api/tts/status` 都返回 `configured: false`，即线上没有配置模型和语音密钥。线上各题走规则版本并标明，样例快照照常显示（线上构建较旧，样例上还是旧标签「SAIG 预生成」）。要看实时生成和语音朗读，请按「快速开始」在本地配好密钥后运行。

## 赛题对应

| 赛题 | 做了什么 | 演示入口 | 演示视频 |
|---|---|---|---|
| #30 OPC 市集摊主一句话开店 | 摊主说三句话，SAIG 生成店铺页和商品卡，配一个店铺智能体，扫码分享 | [#market](https://spu-community.netlify.app/#market) | [观看](https://bcn0wztihsfk.feishu.cn/file/O3TKbOR15opMtzx9vEfcHlQ4nsb) |
| #31 企业 AI 转型快速诊断 | SAIG 主持 ≤10 问的访谈，出现状诊断、3 个智能体建议和按公式计算的工期价格 | [#diagnosis](https://spu-community.netlify.app/#diagnosis) | [观看](https://bcn0wztihsfk.feishu.cn/file/A321bkMndo9PJsxhSSVcqk66nLh) |
| #32 巴公房子中英文住客助手 | 中英文问答，史实带出处角标，需要人工时一键转前台，火山语音朗读 | [#guest](https://spu-community.netlify.app/#guest) | [观看](https://bcn0wztihsfk.feishu.cn/file/KtzFbgngeozHtYxPy3Mc3EJ1n8b) |
| #33 Mark印时间胶囊 · 写给十年后的自己 | SAIG 陪聊后用原话排成信并配图，本人确认后加密保存，生成 NFC 卡页面 | [#capsule](https://spu-community.netlify.app/#capsule) | [观看](https://bcn0wztihsfk.feishu.cn/file/Iw76bQM2ToNTBfxjabScRRCxnuh) |
| #34 助残机器人咖啡厅远程上岗排班 | 按可用时段确定性排班并独立核验，培训打卡、上岗计时结算，支持读屏、大字和语音 | [#coffee](https://spu-community.netlify.app/#coffee) | [观看](https://bcn0wztihsfk.feishu.cn/file/DQVEbaXvCoDAaAxzrMRcjox0n1e) |

每题的详细说明、验收对照和红线处理见「附录 · 各题说明文档」；每题的截图卡片见上方「[界面预览](#界面预览)」。

## 功能亮点

下面每题的 5 条与材料包说明一致，「补充」是说明里放不下的细节。

### 🏪 #30 OPC 市集摊主一句话开店
- 三句话开店：摊主说三句话，SAIG qwen4-max 流式生成店铺页和商品卡。实测从开口到上线 1 分 23 秒，其中模型 11.5 秒（标准 ≤10 分钟）。
- 价格只认原话：价格必须出自摊主原话里的数字（实测生肖糖画 15 元、名字糖画 20 元、大龙 30 元）；「全武汉最好吃」「纯天然」等夸大用语输入时即标红，服务端由确定性代码剔除。
- 店铺智能体逐个对账：顾客提问由 SAIG 流式回答，答完服务端核对每个金额能否由店铺资料算出；资料里没有的（如邮寄）如实说明。智能体自测 18 题，实答 18/18。
- 先核对再上线：摊主看完红线核对清单才确认上线，原话里有却漏收的商品会标出；样例店铺（截图 30-2、30-3、30-5）是 SAIG 事先生成的快照。
- 扫码即开：店铺资料压进链接生成二维码，手机扫码打开；模型不可用时退回规则版并标明，密钥只在服务端。
- 补充：店铺抬头先出、商品卡逐张浮现。样例快照每家取第一次成功的结果，不挑选，页面标「快照 · 日期」。

### 📊 #31 企业 AI 转型快速诊断
- 对话式访谈：8 个主题，每题最多追问 2 次，总数上限 10 问；第 2–8 问由 SAIG 现场写，先复述上一句的细节再追问，实测每问 5.5–11.2 秒。
- 20 分钟内出报告：报告按 6 步时间线流式点亮，3 个方案并行细化、方案卡先出名称和价格；实测从开始作答到出报告 5 分 47 秒，其中报告生成 38.1 秒。
- 价格每格可复算：模型只判定复杂度、不报价，价格由公式表计算（人天 × 1,000–1,500 元/人天），演示合计 39.5–53 人天，即 ¥39,500–¥79,500。
- 原话可核对：现状诊断 7 条、引用 7 句原话，服务端逐字核对都出自访谈回答；恰好给出 3 个落地智能体建议和按周试点顺序。
- 红线兜底：报告逐字段扫描无依据的收益数字并改写，下载打印前再扫一遍；截图 31-1～31-5 是样例企业快照（SAIG 事先生成，非实时）。
- 补充：附 3 份虚构企业样例报告，问法、画像和报告都标「快照」，不显示耗时；访谈和报告只存在本机浏览器。

### 🏨 #32 巴公房子中英文住客助手
- 中英双语问答：检索 73 条住宿、周边和建筑史资料，SAIG qwen4-max 用提问的语言作答，可一键互译；火山 Seed-TTS 朗读，中英文自动换音色。
- 资料卡先到、回答逐字流出：服务端先返回检索到的资料卡片，再用 SSE 逐字作答。
- 史实可溯源：复述建筑史时保留 [A]/[B] 角标，点开就是出处卡片；两个来源说法不一时并列说明（1901 年始建、1910 年建成 vs 1909 年出资修建）。
- 隐私红线：证件号在浏览器发送前打码、服务端再打码一次，实测发给模型的 5 个请求体和本机存储里都没有原始号码；模型输出里索要证件的句子由代码替换。
- 人工兜底与自测：需要人工时一键转前台生成工单（如 BG001），前台工作台给出 AI 建议回复，人工确认后才发送；自测 20 问（中英各 10）实答 20/20（32-5 为运行记录），要求 ≥17。
- 补充：回答可随时停止。自测页默认显示上次运行记录，标「历史记录 · 日期」；点「一键自测」才是实时运行。模型没给出可用回答时改用固定话术，并标「固定话术（模型没给出可用回答）」。

### ✉️ #33 Mark印时间胶囊 · 写给十年后的自己
- 三分钟陪聊：开场 1 问固定，之后最多 4 次 SAIG 追问，SSE 流式显示，没通过校验的追问换成固定问题并标注。
- 原话成信、不添油加醋：SAIG 只负责排版，信里每句都标出处（答1–答5），再由确定性代码逐句校验；实测逐句校验 5/5，新增内容 0。
- AI 配图：qwen-image-2.0 按信的内容生成 512×512 配图。截图 33-1～33-4 取自示例页，是预置示例（非实时生成）。
- 本人确认才保存、只存密文：确认弹窗勾选后才写入；本机只存 PBKDF2-SHA256（310,000 次迭代）派生密钥加 AES-256-GCM 加密后的胶囊，存储自检明文命中 0 处，服务端不落盘。
- NFC 卡页面：写卡链接只含密文（355 字符），NDEF 361 字节，NTAG215 即可写入；卡片页没有密码看不到正文，配图只加密存在本机。
- 补充：问满 5 问自动收尾，右侧信纸同步出现用户原话；画面描述只取原话里的意象；开启日是写信当天加 10 年。示例页 `#capsule/demo` 现在换成了用 5 段虚构回答真实调用 SAIG 生成的快照（`GEN=1 node scripts/check-33.mjs`），标「快照 · 日期」；截图 33-1～33-4 是换之前拍的。

### ☕ #34 助残机器人咖啡厅远程上岗排班
- 确定性排班：20 位虚构伙伴、一周 92 个岗位需求，难排的岗位先排、按已排时数公平分配；默认数据排出 91 个班次、缺口 1 个，全部在本人可用时段内。
- 独立核验：核验函数不复用排班过程，逐人逐班重算 5 条硬约束（可用时段、岗位技能、不重复、每周上限、每天 ≤4 小时），实时显示，0 处不符。
- 一句话改时段：员工说一句话，SAIG 整理成可用时段（实测 17.9 秒），预览增删的小时格，确认前数据不变；确认后重排，缺口 1 → 0，9 人班次调整。
- 计时结算不丢不重：按时间戳分段存本机，暂停不计；金额按整数「分」算（有效秒数 × 24 元 ÷ 3600），最后才四舍五入（实测 15 秒 → ¥0.10）。
- 无障碍与语音：必修培训未完成时不能上岗；aria-live 播报加火山语音朗读，大字、高对比会记住；语音和输入口令由 SAIG 映射到同一张动作表。
- 补充：排班周是打开页面当天所在的这一周。

## 快速开始

### ⅰ. 环境要求

- Node 20.3 以上（`package.json` 的 `engines`）和 npm。
- 能访问 `llm.markyin.com`（SAIG 模型）和 `voice.cn-beijing.volces.com`（火山语音）。访问不了时各题走规则版本，语音只显示文字。
- 跑检查脚本和导出截图：本机装有 Google Chrome（Playwright 用 `channel: chrome`）。
- 语音输入（#30、#33、#34 的 🎤）：Chrome 联网并允许麦克风。不支持时 #34 可以改用「输入口令」。
- 录评审视频（可选）：macOS 和 `swiftc`，见 [scripts/video/README.md](scripts/video/README.md)。

### ⅱ. 安装与启动

```bash
npm ci
cp .env.example .env      # 然后填入密钥，见下方「配置模型密钥」
npm run dev
```

- `npm run dev`：开发和现场演示都用它。固定端口 5180，同时监听本机和局域网。电脑上打开 http://127.0.0.1:5180/guide.html （导师演示导航）或 http://127.0.0.1:5180/ （社区首页）。
- 终端会打印「手机扫码地址」。店铺二维码（#30）和胶囊卡片二维码（#33）会自动换成局域网地址，同一 Wi-Fi 下的手机扫码就能打开，手机上的店铺智能体也经这台电脑调用模型。换了 Wi-Fi 刷新页面即可，不用重启。
- 模型接口由 Vite 中间件提供，改 `server/` 下的文件不用重启。
- 注意：同一网络里的设备都能访问页面和业务模型接口（每 IP 有限流）；通用对话接口 `/api/ai/chat` 默认只对本机开放。

生产方式：
- `npm run serve`（= `npm run build` + `node server/index.mjs`）：一个 Node 进程同时提供 `dist/` 页面和 `/api/*`，默认也监听局域网的 5180 端口。
- `PORT=8080 npm start` 改端口；`HOST=127.0.0.1 npm start` 只在本机访问（放在反向代理后面时用，此时二维码用访问时的域名）。
- systemd 部署示例见 [deploy/spu-community.service](deploy/spu-community.service)。

离线包（没有后端，各题都是规则版本）的导出方法见「附录 · 检查与导出」。

### ⅲ. 配置模型密钥

复制 [.env.example](.env.example) 为 `.env` 再填写。`.env` 已被 `.gitignore` 忽略，不会提交。必填的只有两个：`SAIG_API_KEY`（模型）和 `VOLC_TTS_API_KEY`（语音）；不填就走规则版本、只显示文字。

<details>
<summary>全部 38 个应用环境变量（只列变量名和用途，另附录视频用的配音变量）</summary>

| 变量 | 用途 |
|---|---|
| `SAIG_API_KEY` | SAIG 模型密钥（必填，不填则走规则版本） |
| `SAIG_BASE_URL`、`SAIG_MODEL` | 模型接口地址（OpenAI 兼容）和默认模型，`.env.example` 里是 SAIG 地址和 `qwen4-max` |
| `SAIG_FAST_MODEL`、`SAIG_VISION_MODEL`、`SAIG_IMAGE_MODEL` | 可选：快速任务、图片理解、文生图分别换模型 |
| `LLM_BASE_URL`、`LLM_MODEL`、`LLM_API_KEY` | 可选：换成其他 OpenAI 兼容供应商时的通用变量（`SAIG_*` 优先） |
| `SAIG_TIMEOUT_MS`、`SAIG_STREAM_TIMEOUT_MS`、`SAIG_VISION_TIMEOUT_MS`、`SAIG_IMAGE_TIMEOUT_MS` | 可选：各类请求的超时 |
| `SAIG_MAX_CONCURRENCY`、`SAIG_MAX_QUEUE`、`SAIG_RATE_LIMIT_PER_MIN` | 可选：并发上限、排队长度、每 IP 每分钟上限（默认 90） |
| `SAIG_MAX_BODY_BYTES` | 可选：单次请求体上限（默认 6 MB，见 `server/config.mjs`） |
| `SAIG_DISABLED` | 设为 1 时临时关闭模型，全部走规则版本 |
| `SAIG_KEYCHAIN` | 设为 off 时不读 macOS 钥匙串（线上部署要设） |
| `SAIG_KEYCHAIN_SERVICE`、`SAIG_KEYCHAIN_ACCOUNT` | 可选：本机没写 `SAIG_API_KEY` 时，按这里写的服务名查 macOS 钥匙串，不设服务名就不查；同名多条时用账户名指定。仓库里不写任何服务名和账户名 |
| `SAIG_ALLOW_REMOTE_CHAT` | 设为 1 时允许局域网访问通用对话接口（默认只对本机开放） |
| `SAIG_LOG` | 设为 off 时不打印调用日志（日志只有任务名、状态和耗时） |
| `VOLC_TTS_API_KEY` | 火山引擎豆包语音密钥（控制台「API Key 管理」里创建） |
| `VOLC_TTS_VOICE`、`VOLC_TTS_VOICE_EN` | 中文、英文音色，默认「暖阳女声 3.0」和「Sarah 3.0」；只能用 Seed-TTS 3.0 音色（ID 以 `_v3_uranus_bigtts` 结尾），否则火山返回 403 |
| `VOLC_TTS_MODEL`、`VOLC_TTS_BASE_URL`、`VOLC_TTS_SAMPLE_RATE` | 可选：语音模型、接口地址、采样率 |
| `VOLC_TTS_TIMEOUT_MS`、`VOLC_TTS_MAX_CONCURRENCY`、`VOLC_TTS_MAX_QUEUE`、`VOLC_TTS_MAX_CHARS` | 可选：首段音频等待上限、并发、排队、单次字数上限 |
| `VOLC_TTS_RATE_LIMIT_PER_MIN` | 每 IP 每分钟合成上限（默认 120，和模型分开计数） |
| `VOLC_TTS_DISABLED` | 设为 1 时临时关闭语音播报，页面只显示文字 |
| `HOST`、`PORT` | 生产服务器监听地址和端口（默认 0.0.0.0:5180） |
| `STATIC_DIR` | 可选：`npm start` 提供页面的目录（默认 `dist/`） |
| `DOUBAO_TTS_API`、`DOUBAO_TTS_API_KEY`、`DOUBAO_TTS_VOICE`、`DOUBAO_TTS_SPEED` | 只在录评审视频时用：旁白配音（其余配音变量见 [scripts/video/README.md](scripts/video/README.md)） |

</details>

密钥规则：
- 密钥只放本地 `.env` 或服务器的环境变量，不进 Git，不放进静态目录。
- 密钥只在服务端（`server/`）读取。模型密钥的读取顺序：进程环境变量 → `.env` → macOS 钥匙串（只在设置了 `SAIG_KEYCHAIN_SERVICE` 时读取，同名多条时用 `SAIG_KEYCHAIN_ACCOUNT` 指定）；语音密钥：进程环境变量 → `.env`。
- 前端代码和构建产物里没有密钥，`npm run check:ai` 会检查这一点。
- 线上用进程管理器注入环境变量（如 systemd 的 `EnvironmentFile=`），或在 Serverless 平台的环境变量设置里配置，并设 `SAIG_KEYCHAIN=off`。
- 切换模型：改 `SAIG_MODEL` 后重启服务。切换音色：改 `VOLC_TTS_VOICE` / `VOLC_TTS_VOICE_EN`。

### ⅳ. 停止与重置

- 停止：在运行 `npm run dev` 或 `npm start` 的终端按 Ctrl+C。用 systemd 部署时用 `systemctl` 停止或重启 `spu-community` 服务。
- 服务端不保存业务数据，没有数据库要清。
- 演示数据只存在当前浏览器的 localStorage 里。清空方法：
  - 导航页点「⟲ 重置本题数据」，清空本题的本机数据；
  - 或在地址里加 `?reset=<题>`，题名为 `market`、`diagnosis`、`guest`、`capsule`、`coffee`，例如 `http://127.0.0.1:5180/?reset=coffee#coffee/1`；只写 `?reset` 清空全部。

## 测试

本仓库没有 `npm test` 测试套件，验证靠下面这些检查脚本：`check-ai.mjs` 直接请求后端，其余用 Playwright 驱动本机 Chrome 点页面。以下命令都需要开发服务器在运行；地址不是默认的 `http://127.0.0.1:5180/` 时，用 `BASE=...` 指定。检查脚本会真实调用模型；#30–#34 的检查脚本一次运行的模型调用上限都是 40 次。

| 命令 | 内容 |
|---|---|
| `npm run check:ai` | 模型与语音接入验收：模拟上游测错误分类、只重试一次、超时、并发限制、流式解析；经后端真实调用 SAIG（只回复 SAIG OK、流式、JSON、图片理解）和火山语音（中英文合成、缓存）；检查两把密钥没有出现在接口返回、前端源码、构建产物和 Git 跟踪的文件里 |
| `npm run check` | 依次运行 `check:ai`、首页与导航页冒烟测试（`scripts/check.mjs`）和 #30–#34 的端到端检查（`scripts/check-30.mjs` … `check-34.mjs`），每题也测一遍模型不可用时的规则降级 |
| `node scripts/check-3x.mjs` | 单独跑一道题（x 为 0–4） |
| `ONLY=unit node scripts/check-31.mjs` | 只跑 #31 服务端兜底的单元检查，用模拟模型输出，不花额度 |
| `PACE=human node scripts/check-33.mjs` | 按真人速度输入，实测 #33 的 3 分钟要求 |
| `GEN=1 node scripts/check-30.mjs` | 重新生成 #30 五家样例店铺的 SAIG 快照（`src/pages/market/samples-ai.js`，5 次模型调用，每家取第一次成功的结果） |
| `GEN=1 node scripts/check-33.mjs` | 重新生成 #33 示例页的 SAIG 快照（`src/pages/capsule/sample-ai.js` 和 `sample-art.jpg`，约 7 次模型调用） |
| `node scripts/check-31.mjs --export` | 用同一流程让 SAIG 重新访谈 3 家样例企业，导出样例快照和样例报告 |

2026-12-19 去掉硬编码后重跑了一轮（18:00–18:36）。当时同一把 SAIG 密钥正被其他站点并发使用，网关多次返回 429（账户并发超限）、502、504，有三题没跑完：

| 检查 | 2026-12-19 结果 |
|---|---|
| `check-30.mjs` | 5 家样例快照页（标「快照 · 日期」）、商品卡、红线核对通过；小满陶作自测 SAIG 18/18；等 5 家自测汇总时 SAIG 限流，100 秒超时，没跑完 |
| `check-31.mjs` | 服务端兜底单元检查通过；访谈 9 问里 7 问由 SAIG 现场写；生成报告时 SAIG 返回 504/429，没跑完 |
| `check-32.mjs` | 全部通过；自测 20 问 20/20，用时 71.8 秒（见 [20问测试记录](public/docs/32/20问测试记录.md)）；本轮 15 次朗读全部走火山语音 |
| `check-33.mjs` | 全部通过，含新增的「追问没过校验 → 标固定问题」检查；应用内用时 1:12，模型任务请求 10 次 |
| `check-34.mjs` | 排班、核验、培训、计时、无障碍、口令直达、SAIG 一句话时段、注入防护、排班说明共 13 组通过；口令「我想歇一会儿」连续 3 次没拿到 SAIG 结果，没跑完 |
| `check.mjs` | 首页入口、顶部导航、模型一句话导航通过；导航页「只回复 SAIG OK」25 秒内没等到回复，没跑完 |

<details>
<summary>此前的结果（摘自各题说明文档）</summary>

| 检查 | 结果 | 日期 |
|---|---|---|
| `check-30.mjs` | 连续两次：5 家样例店铺共 85 道自测题，SAIG 实答 84/85、84/85；新摊位从输入到上线 22 秒、25 秒，新店自测 18/18 | 2026-12-18 |
| `check-31.mjs` | 连续两遍跑完：从开始作答到出报告 106.8 秒、132.0 秒 | 2026-12-18 |
| `check-32.mjs` | 连续两次全部通过；当时自测 20 问 20/20 | 2026-12-18 |
| `check-33.mjs` | 4 次快速输入运行，应用内用时 0:35–0:44；按真人速度 1:35 | 2026-12-18 |
| `check-34.mjs` | 18 组检查全部通过（导航页数据 `public/docs/34/guide.json` 记录，未写日期） | 未注明 |
| `check-ai.mjs`、`check.mjs` | 仓库里没有记录最近一次结果 | — |

</details>

## 架构与目录

前端是 React 19 + Vite 6 的单页应用，用 `#market`、`#diagnosis` 这样的 hash 路由切换五道题。后端是不依赖框架的 Node 模块：`server/api.mjs` 提供 Web 标准的 `handle(Request) → Response`，开发时挂在 Vite 中间件上，生产时由 `server/index.mjs` 提供，也可以包成 Serverless 函数。浏览器只调用本项目的 `/api/ai/*` 和 `/api/tts`，不直连模型。项目没有数据库：业务数据存在浏览器 localStorage，服务端不保存。

```
浏览器页面 ──fetch /api/ai/task/<任务>──▶ server/api.mjs ──▶ server/tasks/<题>.mjs（提示词、校验、红线兜底）
                                              └──▶ server/saig.mjs（统一调用服务）──▶ SAIG https://llm.markyin.com/v1
浏览器页面 ──fetch /api/tts（文字）──────▶ server/api.mjs ──▶ server/tts.mjs ──▶ 火山引擎 豆包语音 Seed-TTS 3.0
           ◀── audio/mpeg 边合成边返回 ──┘
```

```
spu-community/
├── index.html · vite.config.js   网站入口；开发服务器（端口 5180，挂载后端中间件）
├── src/                          前端
│   ├── main.jsx · ui.jsx         入口、路由、本机存储
│   ├── ai.js · ai-ui.jsx         调后端的客户端、来源徽标、流式文字
│   ├── tts.js                    语音播放器（只走 /api/tts）
│   └── pages/                    首页和五道题：market · diagnosis · guest · capsule · coffee
├── server/                       后端
│   ├── api.mjs                   /api/ai/* 与 /api/tts 路由、限流
│   ├── saig.mjs · tts.mjs        模型调用服务、火山语音
│   ├── config.mjs                环境变量与密钥读取
│   ├── index.mjs                 生产服务器（dist/ + /api）
│   └── tasks/                    各题提示词和服务端兜底
├── netlify/functions/api.mjs     线上云函数入口（同一份 server/api.mjs）
├── public/                       导航页 guide.html、各题文档 docs/、截图 shots/、配图 art/
├── previews/                     29 张高清关键截图（2880×1856）
├── docs/readme/                  本 README 的题图、预览卡和生成脚本 make_art.py
├── scripts/                      检查脚本、截图、离线包、评审视频录制工具 video/
└── deploy/                       systemd 示例
```

## SAIG 大模型与外部服务

每个模型任务的代码位置和降级方式见上方「[真实接入 API 声明](#真实接入-api-声明)」。

| 服务 | 用途 | 在哪一层调用 |
|---|---|---|
| SAIG 大模型 `qwen4-max`（OpenAI 兼容接口） | 各题的对话、生成、抽取、判断 | 后端 `server/saig.mjs`，由 `server/tasks/<题>.mjs` 发起 |
| SAIG `qwen-image-2.0` | #33 时间胶囊配图 | 同上 |
| 火山引擎豆包语音 Seed-TTS 3.0 | #32 每条回答朗读、#34 读屏播报与口令结果、导航页试听 | 后端 `server/tts.mjs`，前端只调 `/api/tts` |
| 浏览器语音识别（Chrome） | #30、#33、#34 的 🎤 语音输入 | 浏览器自带，Chrome 会把语音发到它自己的服务 |

调用方式：
- `server/saig.mjs` 支持系统提示词、多轮对话、图片理解、JSON 结构化输出、工具调用、流式输出和文生图。带请求超时、并发上限与排队、错误分类（400/401/403/404/413/429/5xx/超时/网络），只对 429、5xx 和网络错误重试一次，不会无限重试。
- `server/tts.mjs` 读到第一段音频才回给页面，所以鉴权、额度、音色错误都能如实报出；之后边合成边把 MP3 流给页面。同样只对 429、5xx 和网络错误重试一次；同一句话有缓存；长串数字（电话、证件）不读出来。

出错时怎么降级：
- SAIG 可用时各题默认走 SAIG。模型不可用（离线单文件、没配密钥、接口报错、限流）时，各题自动回到本机规则版本，流程照样能走完。页面调任务前先查 `/api/ai/status`，已知没配置就直接走规则版本，不会先闪一下「SAIG 正在生成…」。
- 页面上的来源徽标：
  - 渐变色「SAIG · 模型名 · 用时」：这次实时生成。模型名取自接口返回值（`SAIG_MODEL`，默认 `qwen4-max`），前端不写死。
  - 黄色「规则版本 · 原因」：已改用规则版本。
  - 灰色「快照 · 日期」「历史记录 · 日期」：事先用 SAIG 生成并保存的样例、示例或检查记录，不是这次实时生成，不显示耗时。
  - 米色「固定问题 / 固定问法 / 固定话术」：模型这次的输出没通过服务端校验，换成了固定内容。
- 语音服务不可用时，页面只显示文字，并在播报指示里写明原因。不使用浏览器或系统自带的语音合成。
- 价格、排班、核验、计时结算这些需要精确的地方由确定性代码计算，模型不参与，也不能改。

默认关闭或可以关闭的能力：
- 通用对话接口 `/api/ai/chat` 默认只对本机开放，`SAIG_ALLOW_REMOTE_CHAT=1` 才对局域网开放。
- `SAIG_DISABLED=1` 关闭模型，`VOLC_TTS_DISABLED=1` 关闭语音。
- #33 可以打开「仅本机」，不向模型发送任何内容。

## 线上演示版

https://spu-community.netlify.app 是部署在 Netlify 上的版本：

- 页面是 `npm run build` 构建的静态文件；`/api/*` 由 Netlify 云函数交给同一份 `server/api.mjs` 处理。构建配置是 [netlify.toml](netlify.toml)，函数入口是 [netlify/functions/api.mjs](netlify/functions/api.mjs)。
- 云函数时长：Netlify 文档写明同步和流式函数的执行上限都是 60 秒。本项目单次请求里最长的是 #31 报告生成（本地实测 27–38 秒），在上限内。函数入口把模型的流式、文生图超时默认收紧到 50 秒、45 秒，超时由服务端自己报出，页面回到规则版本并写明原因。#33 配图要先写画面描述、再画图，两步都慢时可能超时，这时保留预设封面。
- 2026-12-19 查看时，线上的 `/api/ai/status` 和 `/api/tts/status` 都返回 `configured: false`，也就是没有配置模型和语音密钥。所以线上各题都走规则版本，页面标「规则版本」；语音朗读不可用，只显示文字。可以随时打开 https://spu-community.netlify.app/api/ai/status 查看当前状态。
- 2026-12-19 在线上实际操作：导航页顶栏显示「模型未配置 · 规则版本」；#30「填入新摊位」后生成店铺，标「规则版本 · 后端没有配置模型密钥」。线上构建早于仓库最新提交，样例店铺仍显示旧标签「SAIG 预生成」。
- 通用对话接口 `/api/ai/chat` 只对本机开放，线上用不了。
- 线上二维码直接用线上域名，手机扫码可以打开。
- 演示数据存在访问者自己浏览器的 localStorage 里，互不影响。

要看模型实时生成和火山语音朗读，请按「快速开始」在本地配好密钥后用 `npm run dev` 启动。

## 安全、隐私与红线

- 密钥：只在服务端读取，不进前端、不进构建产物、不进 Git；`npm run check:ai` 会检查接口返回、前端源码、构建产物和 Git 跟踪的文件里都没有两把密钥。
- 发给模型的内容会先去掉证件号、手机号等。服务端不保存、不记录对话内容，日志里只有任务名、状态和耗时。
- 所有店铺、企业、住客、信件和员工都是虚构样例。不涉及真实支付，也不接入真实前台、NFC 写卡或薪资系统。本项目不涉及积分。
- 业务数据只存在当前浏览器，导航页可以一键清空。
- 限流：模型和语音按每 IP 每分钟分别限流；通用对话接口只对本机开放。

各题的红线：

| 题 | 红线 | 怎么守 |
|---|---|---|
| #30 | 不夸大、不编价格 | 价格必须出自摊主原话；夸大用语输入时标红，服务端由确定性代码剔除；智能体回答里的金额逐个核对 |
| #31 | 不承诺收益、模型不报价 | 服务端逐字段扫描收益数字并改写，下载或打印前再扫一遍；价格只由公式计算 |
| #32 | 不收集住客证件信息 | 证件号在浏览器发送前打码，服务端再打码一次；模型输出里索要证件的句子由代码替换；全站没有证件字段 |
| #33 | 内容只本人可见，公开须本人同意 | 确认前不落盘，确认后只存密文；卡片页没有密码看不到正文；公开必须本人勾选同意，可撤回 |
| #34 | 不使用真实员工信息，尊重每一位员工 | 20 位伙伴只有编号和昵称；不收集姓名、电话、证件、住址、健康信息；测试脚本检查不出现不当用语 |

## 依赖与许可

| 依赖 | `package.json` 版本 | 许可 | 用途 |
|---|---|---|---|
| react、react-dom | ^19.2.0 | MIT | 前端界面 |
| lucide-react | ^0.468.0 | ISC | 图标 |
| qrcode | ^1.5.4 | MIT | 扫码分享、NFC 卡页面二维码 |
| vite | ^6.4.1 | MIT | 开发服务器与构建（开发依赖） |
| @vitejs/plugin-react | ^4.7.0 | MIT | Vite 的 React 插件（开发依赖） |
| vite-plugin-singlefile | ^2.3.0 | MIT | 构建单文件离线网站（开发依赖） |
| playwright | ^1.56.0 | Apache-2.0 | 检查脚本和截图（开发依赖） |

许可信息取自 `node_modules` 里各包的 `package.json`。本仓库没有附带自己的许可证文件。

外部服务：SAIG 大模型、火山引擎豆包语音（Seed-TTS 3.0），需要各自的密钥。

素材与资料：
- 9 张配图用 imagegen 生成，提示词和参考图见 [生成提示词.md](生成提示词.md)；豚豚形象和用户头像沿用项目已有素材。
- #32 建筑历史资料出处：武汉市人民政府门户网站转载的[《巴公房子复活记》](https://www.wuhan.gov.cn/sy/whyw/202205/t20220525_1976737.shtml)和维基百科「巴公房子」词条。两处说法不一致的地方，页面上都已标明。

## 已知限制

- 线上演示版没有配置密钥，只能看规则版本；线上构建也早于仓库最新提交。
- 模型输出每次措辞不同，所以自测和检查脚本按要点判分。
- 样例、示例和检查记录是事先保存的快照，页面标「快照 · 日期」或「历史记录 · 日期」。快照每家取第一次成功的结果、不挑选，所以会带着模型当次的问题：#30 2026-12-19 的快照里，「半页书摊」原话说了「手绘地图 20 元」，SAIG 没整理进商品，核对页会标出「原话里说了、店铺没收录」。
- 同一把密钥大约能同时处理 5 个模型请求，后端最多同时发 4 个，其余排队；几个人同时操作时偶尔会慢几秒，遇到 429 会改用规则版本并写明原因。
- 业务数据只存在当前浏览器，不跨设备同步。
- 语音输入依赖 Chrome 的识别服务，需要联网并允许麦克风；Safari、Firefox 可能不支持。
- #31：原话核对是逐字匹配，模型改写过的引文会被丢掉；人天基础值、系数、单价都是示例参考值，不代表真实报价。
- #33：Web NFC 只在 Android 版 Chrome 且是 HTTPS（或 localhost）页面可用；NFC 卡放不下图片，配图只加密存在写信的设备上；开启密码是 4–6 位数字，懂技术的人可以离线穷举，忘了无法找回；撤回公开收不回已经发出去的链接。
- #34：模型理解口令偶尔会要求「请再说一次」，换个说法或用标准口令即可。
- `npm run dev` 监听局域网，同一网络里的设备都能访问页面和业务模型接口。

### 有意不做

- **真实支付、真实前台、NFC 写卡和薪资系统**：五道题都只用虚构样例，不接这些系统；本项目也不涉及积分。
- **让模型报价或改数字**：#31 模型只判复杂度，价格由公式计算；价格、排班、核验、计时结算都由确定性代码完成，模型不能改。
- **收集住客证件或员工真实信息**：#32 全站没有证件字段，证件号前后端两次打码；#34 只有编号和昵称，不收姓名、电话、证件、住址、健康信息。
- **服务端存业务数据或对话**：没有数据库，业务数据只在访问者自己的浏览器里，服务端日志只有任务名、状态和耗时；#33 服务端不落盘，只在本机存密文。
- **用浏览器或系统自带的语音合成兜底**：火山语音不可用时只显示文字，并写明原因。

## 鸣谢

- [马善政毛笔楷书 Ma Shan Zheng](https://github.com/googlefonts/mashanzheng)：本页题图和预览卡的标题用字，SIL Open Font License 1.1。
- [思源黑体 Noto Sans SC](https://github.com/notofonts/noto-cjk)：本页题图和预览卡的正文用字，SIL Open Font License 1.1。
- 武汉市人民政府门户网站转载的《巴公房子复活记》和维基百科「巴公房子」词条：#32 建筑历史资料。
- SAIG 黑客松提供的大模型接口（qwen4-max、qwen-image-2.0）；火山引擎豆包语音（Seed-TTS 3.0）。
- React、Vite、lucide-react、qrcode、vite-plugin-singlefile、Playwright 等开源项目，见「依赖与许可」。

## 附录

### 导师演示导航页怎么用

本地打开 http://127.0.0.1:5180/guide.html （线上 https://spu-community.netlify.app/guide.html ）。建议浏览器宽度 1440 像素以上。

- 左侧是任务单、验收标准、红线和逐步讲稿，右侧是网站画面。点步骤卡片，画面自动跳到对应页面。
- 顶栏「SAIG · qwen4-max 已连接」可以点击，会现场发送「只回复 SAIG OK」测试模型连接；旁边的「火山语音 · 暖阳女声」点一下会用火山语音读一句话。
- 每题开始前点「⟲ 重置本题数据」，再点「⏱ 开始 5 分钟计时」。
- 快捷键：←/→ 切步骤，1–5 切题，T 计时，R 刷新，F 专注画面。
- 每题的演示步骤写在 `public/docs/<题号>/guide.json` 里。改完后执行 `npm run guide`，同步到 `public/guide-data.js`，直接双击打开导航页时用的就是这份。

五分钟演示路线和现场验收建议见 [使用说明.md](使用说明.md)。

### 各题说明文档

| 题 | 说明 | 其他交付文档 |
|---|---|---|
| #30 市集开店 | [说明](public/docs/30/说明.md) | [5 个样例店铺](public/docs/30/5个样例店铺.md) |
| #31 企业诊断 | [说明](public/docs/31/说明.md) | 样例报告：[江城精工](public/docs/31/样例报告-江城精工.html)、[汉口花房](public/docs/31/样例报告-汉口花房.html)、[晴川会展](public/docs/31/样例报告-晴川会展.html) |
| #32 住客助手 | [说明](public/docs/32/说明.md) | [20 问测试记录](public/docs/32/20问测试记录.md)、[住宿须知（示例）](public/docs/32/住宿须知（示例）.md) |
| #33 时间胶囊 | [说明](public/docs/33/说明.md) | |
| #34 咖啡厅排班 | [说明](public/docs/34/说明.md) | [20 位员工设定](public/docs/34/20位员工设定.md)、[排班结果](public/docs/34/排班结果.md) |

每题目录下还有录屏用的视频讲稿 `public/docs/<题号>/视频讲稿.md`。

<details>
<summary>接口与调用示例</summary>

- `GET /api/ai/status`：是否已配置、当前模型、任务列表（不含密钥）
- `POST /api/ai/task/<任务名>`，body `{ "input": {...}, "stream": true? }`：业务任务，流式时返回 SSE
- `POST /api/ai/chat`，body `{ system, messages, user, images, json, model, temperature, maxTokens, stream }`：通用对话，默认只对本机开放
- `GET /api/tts/status`：语音是否已配置、模型、音色（不含密钥）
- `POST /api/tts`，body `{ "text": "…", "lang": "zh"|"en"|"auto", "speed": 0.5–2 }`：返回 `audio/mpeg`，响应头带 `x-tts-voice`、`x-tts-first-ms`、`x-tts-cache`

```bash
curl -s http://127.0.0.1:5180/api/ai/chat -H 'content-type: application/json' \
  -d '{"system":"你是一个专业的AI助手。","user":"只回复 SAIG OK"}'

curl -s http://127.0.0.1:5180/api/tts -H 'content-type: application/json' -d '{"text":"已开始计时。"}' -o say.mp3
```

前端对应的客户端：`src/ai.js`（`runTask`、`streamTask`、`withFallback`、`shrinkImage`），`src/ai-ui.jsx`（来源徽标、思考中动画、流式文字、`SpeechBadge`、`SpeakButton`），`src/tts.js`（`speak(text)` / `stopSpeaking()`：Chrome、Edge、桌面 Safari 收到第一段音频就开始放，其他浏览器下载完再放，新播报打断旧的）。

</details>

### 检查与导出

检查命令见「测试」。离线包：`npm run build && node scripts/offline.mjs`。里面有内联全部图片的单文件网站「数命SPU社区-PC.html」，以及「导航页.html」和它用到的文档、截图；默认导出到仓库外的 `../output/saig-1218/T06-SPU社区-PC`，可用 `DELIVERY` 改路径。离线包直接双击打开时没有后端，各题使用规则版本；要用模型请按「快速开始」启动服务。

截图：`npm run shots` 按各题 `guide.json` 的 shots 导出 29 张关键截图：高清版 2880×1856 存到 `previews/`，导航页用的 1440×928 版存到 `public/shots/<题号>/`。用 `ONLY=30,32` 可以只导出部分题。截图依赖本机 Chrome。

### 评审演示视频录制工具

`scripts/video/` 里是录评审视频用的工具：真实服务端、真实模型、真实 Chrome 点击录屏，豆包语音合成配音，最后合成 MP4。视频文件不进仓库。录制方法和要求见 [scripts/video/README.md](scripts/video/README.md)。

### 设计文件

[Figma 设计文件](https://www.figma.com/design/o9pyJblk2NvUkRUOFDsgUY/%E6%95%B0%E5%91%BD%E7%A7%91%E6%8A%80?node-id=56-2) 里保存的是最初的设计稿和生成素材。现在网页的界面以 `previews/` 里的 29 张截图为准，截图用 `npm run shots` 重新生成。
