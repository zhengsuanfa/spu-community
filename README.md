# 数命 SPU 社区 PC 预览

市集开店（#30）、企业 AI 转型诊断（#31）、巴公房子住客助手（#32）、Mark印时间胶囊（#33）与机器人咖啡厅远程上岗（#34）共用同一个社区首页。各题的核心功能由 **SAIG 大模型（默认 qwen4-max）** 实时完成：页面只调用自己的后端 `/api/ai/*`，后端带着密钥调用模型。模型不可用时（离线单文件、没配密钥、接口报错）自动回到本机规则版本，并在页面上标明。数据均为虚构。

[导师演示导航](public/guide.html) · [五分钟演示路线](使用说明.md) · [关键截图](previews/) · [配图生成记录](生成提示词.md) · [Figma 设计文件](https://www.figma.com/design/o9pyJblk2NvUkRUOFDsgUY/数命科技?node-id=56-2)

![数命 SPU 社区首页](previews/00-1%20社区首页%20·%20服务大厅.png)

## 配置模型与语音密钥

复制 `.env.example` 为 `.env`，填入 `SAIG_API_KEY`（SAIG 大模型）和 `VOLC_TTS_API_KEY`（火山引擎豆包语音，控制台「API Key 管理」里创建的 Key）。`.env` 已被 .gitignore 忽略，不会提交：

```
SAIG_BASE_URL=https://llm.markyin.com/v1
SAIG_MODEL=qwen4-max
SAIG_API_KEY=sk-...
VOLC_TTS_API_KEY=...
```

密钥只在服务端（`server/`）读取。模型密钥的读取顺序：进程环境变量 → `.env` → macOS 钥匙串（`security find-generic-password -a qidu -s SAIG-2026-Claude-Code -w`）；语音密钥：进程环境变量 → `.env`。前端代码和构建产物里没有密钥，`npm run check:ai` 会检查这一点。

## 运行

在此目录用 `npm ci` 安装依赖（需要 Node 20.3 以上），然后任选一种方式启动：

- `npm run dev`：开发和现场演示都用它。固定端口 5180，同时监听本机和局域网：电脑上打开 http://127.0.0.1:5180/guide.html ，终端会打印「手机扫码地址」（例如 http://192.168.1.20:5180/）。店铺二维码（#30）和胶囊卡片二维码（#33）自动换成局域网地址，同一 Wi-Fi 下的手机扫码就能打开，手机上的店铺智能体也经这台电脑调用模型。换了 Wi-Fi 刷新页面即可，不用重启。模型接口由 Vite 中间件提供，改 `server/` 下的文件不用重启。注意：同一网络里的设备都能访问页面和业务模型接口（有每 IP 限流；通用对话接口 `/api/ai/chat` 只对本机开放）。
- `npm run serve`（= `npm run build && npm start`）：生产方式，一个 Node 进程同时提供 dist/ 页面和 `/api/ai/*`，同样默认监听局域网的 5180 端口并打印手机扫码地址；`PORT=8080 npm start` 改端口，`HOST=127.0.0.1 npm start` 只在本机访问（线上放在反向代理后面时用，此时二维码用访问时的域名）。

## 模型接入

```
浏览器页面 ──fetch /api/ai/task/<任务>──▶ server/api.mjs ──▶ server/tasks/<题>.mjs（提示词、校验、红线兜底）
                                              └──▶ server/saig.mjs（统一调用服务）──▶ SAIG https://llm.markyin.com/v1
浏览器页面 ──fetch /api/tts（文字）──────▶ server/api.mjs ──▶ server/tts.mjs ──▶ 火山引擎 豆包语音 Seed-TTS 3.0
           ◀── audio/mpeg 边合成边返回 ──┘                     （voice.cn-beijing.volces.com，X-Api-Key）
```

- `server/config.mjs`：集中管理供应商、模型、超时、并发、限流，全部来自环境变量（见 `.env.example`）。
- `server/saig.mjs`：统一调用服务。`chat()` 支持自定义系统提示词、多轮对话、图片理解（images）、JSON 结构化输出（json）、工具调用（tools）；`stream()` 流式输出；`image()` 文生图。带请求超时、并发上限与排队、错误分类（400/401/403/404/413/429/5xx/超时/网络），只对 429、5xx 和网络错误重试一次，不会无限重试。
- `server/api.mjs`：Web 标准的 `handle(Request) → Response`，开发服务器（Vite 中间件）、生产服务器（`server/index.mjs`）共用，也可以直接包成 Serverless 函数。接口：
  - `GET /api/ai/status`：是否已配置、当前模型（不含密钥）
  - `POST /api/ai/task/<任务名>`，body `{ "input": {...}, "stream": true? }`：业务任务，提示词在服务端，流式时返回 SSE
  - `POST /api/ai/chat`，body `{ system, messages, user, images, json, model, temperature, maxTokens, stream }`：通用对话，默认只对本机开放
- `src/ai.js`：前端客户端（`runTask`、`streamTask`、`withFallback`、`shrinkImage`）；`src/ai-ui.jsx`：来源徽标、思考中动画、流式文字、语音播报指示（`SpeechBadge`）和内容旁的「朗读」按钮（`SpeakButton`，#32 每条回答下用）。
- `server/tts.mjs`：语音播报，调用火山引擎豆包语音 **Seed-TTS 3.0** 单向流式 HTTP 接口（`POST …/text-to-speech/<音色>/streaming`，`X-Api-Key` 鉴权，返回 JSONL 音频块）。读到第一段音频才回给页面，所以鉴权、额度、音色错误都能如实报出；之后边合成边把 MP3 流给页面。错误分类 400/401/402/403/404/429/5xx/超时/网络，只对 429、5xx 和网络错误重试一次；并发上限与排队；同一句话缓存（「已暂停」这类短句不重复合成）；长串数字（电话、证件）不读出来。接口：
  - `GET /api/tts/status`：是否已配置、模型、音色（不含密钥）
  - `POST /api/tts`，body `{ "text": "…", "lang": "zh"|"en"|"auto", "speed": 0.5–2 }`：返回 `audio/mpeg`，响应头带 `x-tts-voice`、`x-tts-first-ms`、`x-tts-cache`
- `src/tts.js`：前端播放器 `speak(text)` / `stopSpeaking()`。Chrome、Edge、桌面 Safari 收到第一段音频就开始放（MediaSource），其他浏览器下载完再放；新播报打断旧的。**不使用浏览器或系统自带的语音合成**；语音服务不可用时页面只显示文字，并在播报指示里写明原因。

调用示例：

```bash
curl -s http://127.0.0.1:5180/api/ai/chat -H 'content-type: application/json' \
  -d '{"system":"你是一个专业的AI助手。","user":"只回复 SAIG OK"}'
```

```bash
curl -s http://127.0.0.1:5180/api/tts -H 'content-type: application/json' -d '{"text":"已开始计时。"}' -o say.mp3
```

切换模型：改 `.env`（或线上环境变量）里的 `SAIG_MODEL`，重启服务即可；图片理解、文生图、快速任务可分别用 `SAIG_VISION_MODEL`、`SAIG_IMAGE_MODEL`、`SAIG_FAST_MODEL` 单独指定。换成其他 OpenAI 兼容供应商：改 `SAIG_BASE_URL` 和 `SAIG_API_KEY`（也认通用的 `LLM_BASE_URL` / `LLM_MODEL` / `LLM_API_KEY`）。临时关闭模型：`SAIG_DISABLED=1`。

用到朗读的页面：#32 住客助手（每条回答，答完自动朗读，可关）、#34 咖啡厅（读屏播报与口令结果）、导航页顶栏的试听按钮。语音和模型的每 IP 每分钟上限分开计数（`VOLC_TTS_RATE_LIMIT_PER_MIN` 默认 120，`SAIG_RATE_LIMIT_PER_MIN` 默认 90），朗读不占模型的额度。

切换音色：改 `VOLC_TTS_VOICE`（中文，默认「暖阳女声 3.0」`multi_female_kefunvsheng_v3_uranus_bigtts`）和 `VOLC_TTS_VOICE_EN`（英文，默认「Sarah 3.0」），只能用 Seed-TTS 3.0 音色（ID 以 `_v3_uranus_bigtts` 结尾），否则火山返回 403。临时关闭语音：`VOLC_TTS_DISABLED=1`。

线上环境变量：不要上传 `.env` 文件到静态目录。用进程管理器注入，例如 systemd 的 `EnvironmentFile=`（示例见 [deploy/spu-community.service](deploy/spu-community.service)），或 Serverless 平台的环境变量设置里配置 `SAIG_BASE_URL`、`SAIG_MODEL`、`SAIG_API_KEY`、`VOLC_TTS_API_KEY`，并设 `SAIG_KEYCHAIN=off`。

现场演示时打开 http://127.0.0.1:5180/guide.html 。顶栏的「SAIG · qwen4-max 已连接」可以点击，会现场发送「只回复 SAIG OK」测试模型连接；旁边的「火山语音 · 暖阳女声」点一下会用火山语音读一句话。导航页左侧是任务单、验收标准、红线和逐步讲稿，右侧是网站画面。点步骤卡片，画面会自动跳到对应页面；「⟲ 重置本题数据」会清空本题的本机演示数据。快捷键：←/→ 切步骤，1–5 切题，T 计时，R 刷新，F 专注画面。

## 各题说明文档

| 题 | 说明 | 其他交付文档 |
| --- | --- | --- |
| #30 市集开店 | [说明](public/docs/30/说明.md) | [5 个样例店铺](public/docs/30/5个样例店铺.md) |
| #31 企业诊断 | [说明](public/docs/31/说明.md) | 3 份样例报告：public/docs/31/样例报告-*.html |
| #32 住客助手 | [说明](public/docs/32/说明.md) | [20 问测试记录](public/docs/32/20问测试记录.md)、[住宿须知（示例）](public/docs/32/住宿须知（示例）.md) |
| #33 时间胶囊 | [说明](public/docs/33/说明.md) | |
| #34 咖啡厅排班 | [说明](public/docs/34/说明.md) | [20 位员工设定](public/docs/34/20位员工设定.md)、[排班结果](public/docs/34/排班结果.md) |

每题的演示步骤写在 `public/docs/<题号>/guide.json` 里，导航页从这里读取。改完后执行 `npm run guide`，把这些步骤同步到 `public/guide-data.js`，直接双击打开导航页时用的就是这份。

## 检查与导出

以下命令都需要开发服务器在运行；如果不是默认地址，用 `BASE=http://127.0.0.1:5180/` 这样指定。

- `npm run check:ai`：模型与语音接入验收。模拟上游测 SAIG 和火山语音的错误分类、只重试一次、超时、并发限制、流式解析；再经页面后端真实调用 SAIG（只回复 SAIG OK、流式、JSON、图片理解）和火山语音（中英文合成、缓存）；最后检查两把密钥都没有出现在接口返回、前端源码、构建产物和 Git 跟踪的文件里，前端也不调用浏览器自带的语音合成。
- `npm run check`：依次运行模型接入验收、首页与导航页冒烟测试（scripts/check.mjs）和 #30–#34 的端到端检查（scripts/check-30.mjs … check-34.mjs）。这些检查会真实调用模型，并各测一遍模型不可用时的规则降级。
- `npm run shots`：按各题 guide.json 的 shots 导出 29 张关键截图。高清版 2880×1856 存到 previews/，导航页用的 1440×928 版存到 public/shots/<题号>/。用 `ONLY=30,32` 可以只导出部分题。
- `npm run build`：构建到 dist/。
- `npm run build && node scripts/offline.mjs`：生成离线包，默认导出到 ../output/saig-1218/T06-SPU社区-PC，可用 DELIVERY 改路径。离线包里有内联全部图片的单文件网站「数命SPU社区-PC.html」，还有「导航页.html」及它用到的文档和截图。离线包直接双击打开时没有后端，各题使用规则版本；要用模型请按上面的方式启动服务。

- `node scripts/video/q30.mjs`（q31 … q34 同理）：录本题的评审演示视频，输出到 `提交视频/SAIG-30-演示视频.mp4` 和同名 `.srt` 字幕（`提交视频/` 不进仓库），讲稿写到 `public/docs/30/视频讲稿.md`。按评委评分表 7 段：产品介绍 → 本地文件夹 → 前后端代码 → Git 与 GitHub → 完整演示 → 亮点 → AI 使用与引用，3–5 分钟。录制时用 `node server/index.mjs` 启动真实服务端、接真实 SAIG 模型、在真实 Chrome 里点击；讲到的数字和提交号都在录制时对照真实状态核对，不一致就中止、不出片；正式录制要求本地最新提交等于 GitHub 上同名分支的最新提交。旁白用豆包语音合成 3.0（`.env` 里的 `DOUBAO_TTS_*`），页面自己播放的火山语音按播放时刻放进音轨。加 `--dry` 是试录（跳过 GitHub 页面，输出到 `提交视频/预览/`）。方法和工具说明见 `scripts/video/README.md`。

截图和视频都依赖本机 Chrome（Playwright `channel: chrome`）；视频合成需要 macOS 自带的 swiftc。
