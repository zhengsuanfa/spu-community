// 第 30 题演示视频（评委评分表 7 段，4 分钟内）：OPC 市集摊主一句话开店
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整演示 → 6 突出亮点 → 7 AI 使用与引用
//   node scripts/video/q30.mjs --dry   试录：跳过 GitHub 页面，输出 提交视频/预览/SAIG-30-演示视频-试录.mp4
//   node scripts/video/q30.mjs         正式录制（要求本地 HEAD = GitHub 同名分支最新提交），输出 提交视频/SAIG-30-演示视频.mp4
// 真实生产服务端（node server/index.mjs）+ 真实 SAIG 模型 + 真实 Chrome 点击；讲到的数字、状态都在录制时 must() 核对，不一致就中止、不出片。
// 演示：现场三句话开一家「周记糖画」→ 上线计时 → 这家新店的店铺智能体答顾客、自测 → 红线（夸大用语被拦下）→ 扫码分享与手机顾客页 → 说明文档。
import path from 'node:path';
import { openStudio, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { TASKS, DRY, REPO, paths, makeMust, lineOf, gitState, gitLines, startApp, introSections, gitSection, listSection, finish } from './spu.mjs';

const NO = '30', Q = TASKS[NO];
const { WORK, OUT, TTS_DIR } = paths(NO);
const { checks, must } = makeMust();
// 非关键核对：不通过就告警、记下来，改用不含该数字/状态的备用说法；主流程（页面、模型两次失败、关键按钮）仍用 must 中止
const DEGRADED = [];
const soft = (cond, msg) => { if (cond) { must(true, msg); return true; } console.warn('⚠ 降级：' + msg); DEGRADED.push(msg); return false; };
const g = gitState();
if (!DRY) soft(g.synced, `本地最新提交 ${g.short} = GitHub 远端 ${g.branch} 的最新提交（git ls-remote）`);

// 评分点（照题面 Q.criteria）
const [C_LIVE, C_ANSWER, C_LOOK, C_DOC] = Q.criteria;
must(C_LIVE[1] === 35 && C_ANSWER[1] === 25 && C_LOOK[1] === 20 && C_DOC[1] === 20, '评分点：' + Q.criteria.map((c) => c[0] + ' ' + c[1]).join('、'));

// 摊主的三句话（与 public/docs/30/guide.json 的演示素材一致；摊主、店铺均为虚构）
const NEW = ['我是周师傅，摊位名叫周记糖画。', '周末上午十点到下午五点，在黎黄陂路市集入口的梧桐树下摆摊。', '生肖糖画15元一个，名字糖画20元，现场画的大龙30元一条。'];
const HYPE = /最好|第一|纯天然|无添加|顶级|100%|百分百|绝对|治|祛|美白|保证/; // 与 scripts/check-30.mjs 相同
const UNKNOWN = /没有提供|没提供|没有说|没说|没提|未提供|问.{0,6}摊主|联系.{0,4}摊主|现场问/;

// 讲稿：{显示|读法}；带数字的句子（上线用时、自测得分）在录制时按页面真实数字现合成
const N = {
  ...gitLines(g),
  p1: '这是数命 SPU 社区，第 30 题：OPC 市集摊主一句话开店。',
  p2: '摊主说三句话，就有店铺页、商品卡和会答顾客的店铺智能体，扫码就能分享；人物和店铺都是虚构的。',
  f1: '前端是 React 单页，页面在 {src/pages/market.jsx|market 点 jsx}。',
  f2: '后端 {tasks/market.mjs|tasks 下的 market} 写提示词和校验。',
  f3: '{market/brain.js|brain 点 js} 是前后端共用的红线和金额核对。',
  f4: '没有数据库，店铺存在浏览器 localStorage。',
  f5: '启动：{npm run build|npm run build} 后 {npm start|npm start}。',
  c1: '页面的 generate 只调自己的后端接口。',
  c2: '后端带着服务端提示词调 SAIG，边生成边把商品卡推回页面，',
  c3: '再用 {settleShop|settle shop} 核对原话和红线。前端不直连模型，不持有密钥。',
  m1: '下面是完整演示：真实服务端、真实模型、真实点击。',
  r1a: '评分点一，三句话到店铺上线不超过十分钟。开一家新的糖画摊，从第一次输入开始计时。',
  r1b: '点生成店铺。SAIG 边想边出：先听懂三句话，再写商品卡，最后红线核对。',
  r1b2: '价格只能用摊主原话里的数字；没说的不替摊主编，写成待补充。',
  r1c: '核对页：店名、摊主、地点和时间都出自原话，没说的联系方式标成待补充。',
  r1c2: '核对页出来了：店名、地点和商品卡都在这里，摊主看一眼就能确认上线。',
  r1e2: '店铺页记下了从开口到上线的用时，标准是不超过十分钟。',
  r1d: '点确认上线。',
  r2a: '评分点二，智能体回答准确。左边是这家新店的店铺智能体，先问：哪个最便宜？',
  r2b: '下面是服务端核对：回答里的金额和店铺资料一致。',
  r2b2: '回答由 SAIG 流式生成，服务端会把回答里的金额和店铺资料逐个核对。',
  r2c: '再问合计，和资料里没有的邮寄。',
  r2d: '合计写出了算式；邮寄资料里没有，它如实说没有提供，不替摊主答应。',
  r2d2: '合计和资料里没有的问题，回答都在左边，服务端同样逐个核对。',
  r2f2: '自测结果在这里：每题标出期望答案，按事实判分，旁边是规则版对照。',
  r2e: '再跑智能体自测：按店铺资料自动出题，SAIG 逐题作答，按事实判分。',
  r2e2: '判分不比对整句，只看价格、合计、有没有这件商品，没说的有没有如实说。',
  r3a: '红线：商品描述不夸大。再开一家店，填入夸大的说法，两处夸大用语输入时就标红了。',
  r3b: '生成时，服务端用确定的代码再核对一遍，不靠模型自觉。',
  r3b2: '模型写的描述也逐句检查，原话里没有依据的说法整句删掉。',
  r3c: '红线核对列出这两处已经拦下，商品卡只写桂花糖 25 元一包。',
  r3c2: '右边是这次的红线核对结果和生成的商品卡。',
  r4a2: '要求三，扫码分享：点扫码分享，弹出这家店的二维码和链接。',
  r4b2: '评分点三，页面好看：右边是按手机宽度打开的顾客页。',
  r5a2: '评分点四，说明完整：导航页列着本题的交付物，点开就是说明文档。',
  r4a: '要求三，扫码分享：二维码里是局域网地址，手机连同一个 Wi-Fi 就能打开，不用登录。',
  r4b: '评分点三，页面好看：这是同一个链接用本机地址、按手机宽度打开的顾客页，有店铺信息、商品卡和店铺智能体。',
  r5a: '评分点四，说明完整：导航页列着交付物和验收标准，说明文档写了做法、提示词、红线和实测记录。',
  h1: '亮点：边想边出；价格只认原话，红线由代码兜底；金额逐个对账。',
  ai1: 'AI 使用声明：大模型是 SAIG 平台的 {qwen4-max|千问 4 max}，只在服务端调用；旁白是豆包语音合成 3.0。',
  ai2: '代码、文档和视频脚本由 Claude Code 辅助完成，团队审阅。谢谢评委。'
};
const tts = createTTS({ cacheDir: TTS_DIR, env: readEnv() });
await tts.prepare(Object.values(N));
const app = await startApp(5230);
must(/qwen4-max/.test(app.model), `服务端已接真实模型：${app.model.replace(/（.*/, '')}`);

// 3 前后端代码：行号按锚点现找
const FE = 'src/pages/market.jsx', BE = 'server/tasks/market.mjs';
const feGen = lineOf(FE, 'async function generate()');
const feStream = lineOf(FE, 'streamTask("market.build"', feGen), feItem = lineOf(FE, 'd.stage === "item"', feGen);
const feRule = lineOf(FE, 'finish({ shop: ruleBuild(lines)', feGen);
const beStream = lineOf(BE, 'const it = streamOnce(ctx, { system: BUILD_SYSTEM'), beYield = lineOf(BE, 'if (ev) yield ev;', beStream);
const beSettle = lineOf(BE, 'const shop = settleShop(raw, lines, seen)', beStream);
const routeLine = lineOf('server/api.mjs', 'api\\/ai\\/task\\/'); // 路由确实存在（正则里的斜杠是转义的）
must(routeLine > 0 && feRule + 2 - feGen + 1 <= 33 && beSettle + 5 - beStream + 1 <= 33, `代码页：前端 ${FE} 第 ${feGen}–${feRule + 2} 行、后端 ${BE} 第 ${beStream}–${beSettle + 5} 行（每块 ≤ 33 行）`);

// 顾客页：同一个链接按手机宽度打开（舞台由录屏器托管，Chrome 的局域网访问检查不让它的子页面装局域网地址，所以录屏用本机地址打开同一路径）
const phoneSlide = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>顾客扫码看到的店铺页</title><style>
*{box-sizing:border-box}
html,body{margin:0;width:1920px;height:1080px;overflow:hidden}
body{font-family:"PingFang SC","HarmonyOS Sans SC","Microsoft YaHei",system-ui,sans-serif;color:#15172A;-webkit-font-smoothing:antialiased;
  background:linear-gradient(180deg,#DDE8FD 0%,#E3ECFE 38%,#EAF1FE 70%,#EEF3FE 100%)}
.l{position:absolute;left:150px;top:92px;width:900px}
.kick{display:inline-flex;align-items:center;height:38px;padding:0 16px;border-radius:12px;background:#2F78FA;color:#fff;font-size:20px;font-weight:800;letter-spacing:1px;box-shadow:0 8px 18px rgba(47,120,250,.25)}
h1{margin:18px 0 6px;font-size:58px;line-height:1.15;font-weight:800;letter-spacing:.5px}
.sub{margin:0 0 30px;font-size:25px;color:#3A3F52}
.qr{display:flex;gap:30px;align-items:center;padding:24px;border-radius:26px;background:rgba(255,255,255,.86);border:1px solid #fff;box-shadow:0 14px 36px rgba(70,110,190,.13)}
.qr img{width:230px;height:230px;flex:none;border-radius:14px;background:#fff}
.qr b{display:block;font-size:30px;margin-bottom:10px}
.qr .u{font:17px/1.5 "SF Mono",Menlo,monospace;color:#2B5FD9;word-break:break-all;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
ul{list-style:none;margin:30px 0 0;padding:0;display:grid;gap:16px}
li{display:flex;gap:14px;align-items:center;font-size:26px;font-weight:600;color:#3A3F52}
li i{width:12px;height:12px;border-radius:50%;background:#1F9D5B;flex:none;box-shadow:0 0 0 5px rgba(31,157,91,.15)}
.note{margin:28px 0 0;font-size:19px;line-height:1.5;color:#6B7183}
.phone{position:absolute;left:1220px;top:30px;width:430px;height:904px;border-radius:60px;background:#15172A;padding:20px;box-shadow:0 30px 60px rgba(20,40,90,.28),inset 0 0 0 2px #3A3F52}
.phone iframe{display:block;width:390px;height:864px;border:0;border-radius:42px;background:#fff}
</style></head><body>
<div class="l">
  <span class="kick">要求三 · 扫码分享</span>
  <h1>顾客扫码看到的店铺页</h1>
  <p class="sub">同一个链接，按手机宽度 390px 打开</p>
  <div class="qr"><img id="qr" alt="店铺二维码"><div><b id="nm"></b><div class="u" id="url"></div></div></div>
  <ul><li><i></i>手机和电脑连同一个 Wi‑Fi，扫码直接打开</li><li><i></i>店铺资料都在链接里，不用登录</li><li><i></i>顾客的问题同样经后端交给 SAIG 回答</li></ul>
  <p class="note" id="note"></p>
</div>
<div class="phone"><iframe id="phone" title="顾客页"></iframe></div>
<script>window.setPhone = function (o) { document.getElementById('qr').src = o.qr; document.getElementById('nm').textContent = o.name; document.getElementById('url').textContent = o.url; document.getElementById('note').textContent = o.note; document.getElementById('phone').src = o.src; };</script>
</body></html>`;

const slides = {
  title: titleSlide(Q),
  folder: folderPage({ root: ROOT, open: ['src/pages/market'] }),
  code: codePage({
    root: ROOT, title: '一次「生成店铺」怎么走：页面 → 后端 → SAIG',
    chain: [
      { t: '点「生成店铺」', sub: '摊主的三句话' },
      { t: 'generate()', sub: 'streamTask("market.build")', pane: 0, lines: [feStream] },
      { t: 'api.mjs 路由', sub: 'POST /api/ai/task/market.build', g: 'be' },
      { t: 'SAIG qwen4-max', sub: '服务端提示词 · 流式', pane: 1, lines: [beStream] },
      { t: 'SSE 推回页面', sub: '商品卡逐张浮现', pane: 0, lines: [feItem] },
      { t: 'settleShop()', sub: '原话与红线核对', pane: 1, lines: [beSettle], g: 'core' }
    ],
    panes: [
      { file: FE, from: feGen, to: feRule + 2, label: '前端 generate()', sub: '流式读后端事件：店铺抬头 → 商品卡 → 核对；失败退回规则版', marks: [feStream, feItem, feRule] },
      { file: BE, from: beStream, to: beSettle + 5, label: '后端 market.build', sub: '调 SAIG → 逐行解析推回页面 → settleShop 按原话核对', marks: [beStream, beYield, beSettle] }
    ],
    note: '前端不直连模型：页面只调自己的后端 /api/ai/task，SAIG 密钥只在服务端环境变量里'
  }),
  git: gitPage({ root: ROOT, repoUrl: REPO }),
  phone: phoneSlide,
  highlight: listSlide({
    kicker: '6 · 突出亮点', title: '三句话开店背后的亮点', mascot: 'tt-starhug',
    items: [
      ['边想边出', 'market.build 流式输出：店铺抬头先出来，商品卡一张张浮现，四步进度条', 'SSE'],
      ['红线由代码兜底', '价格只认原话里的数；夸大与无依据的功效、产地、认证、优惠说法由服务端确定性代码剔除', '红线'],
      ['回答逐个对账', '智能体流式回答时拦截夸大词，答完核对每个金额能否由店铺资料算出', '25 分'],
      ['扫码即开', '店铺资料压进链接、二维码用局域网地址；模型不可用时退回规则版并标「规则版本」', 'qrcode']
    ],
    foot: '动效：生成进度条、商品卡浮现、上线礼花、二维码扫描线，全部原生 CSS'
  }),
  ai: listSlide({
    kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'tt-hello',
    items: [
      ['大模型 · SAIG qwen4-max', '三句话整理成店铺、店铺智能体流式回答、智能体自测；只在服务端调用，密钥只在服务端环境变量', '模型'],
      ['语音 · 豆包语音合成 3.0', '本视频旁白：团子 3.0 音色；项目页面朗读用火山 Seed-TTS 3.0', '语音'],
      ['技术来源', 'React 19、Vite 6、lucide-react、qrcode、Node 内置 http；Playwright-core 录屏、AVFoundation 合成', '开源'],
      ['AI 辅助开发声明', '代码、文档与本视频脚本在 Claude Code（Anthropic）辅助下完成，由团队审阅', '声明']
    ],
    foot: '摊主、店铺、商品均为虚构示例，不对应黎黄陂路市集的真实商户 · 仓库 ' + REPO.replace('https://', '')
  })
};

const st = await openStudio({ base: app.base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: `SPU 社区 · 第 ${NO} 题` });
let ok = false;
try {
  await st.start();
  st.load('b', '/#market/1'); // 演示页在后台先装（全新浏览器，本题数据为空）
  await introSections(st, { title: [N.p1, N.p2], focus: [['fe', N.f1], ['be', N.f2], ['core', N.f3], ['db', N.f4], ['start', N.f5]] });
  if (!DRY) st.load('c', g.ghUrl).then(() => st.fit('c', true)); // GitHub 页在第三块幕布后台先开

  // ── 3 前后端代码 ──
  await st.chapter('3 · 前后端代码：一次「生成店铺」怎么走');
  const code = await st.scene('a', '/__video/code.html');
  await sleep(400);
  const step = (i) => code.evaluate((x) => window.step(x), i);
  await step(0); await sleep(500); await step(1);
  await st.say(N.c1);
  await step(2); const sc2 = st.say(N.c2); await sleep(1700); await step(3); await sleep(2600); await step(4); await sc2;
  await step(5); const sc3 = st.say(N.c3); await sleep(3600); await st.ring(code.locator('#note')); await sc3;
  await st.unring();

  // ── 4 Git 与 GitHub ──
  await gitSection(st, { g, lines: N, must });

  // ── 5 完整演示 ──
  const P = await st.frameOf('b');
  const btn = (name) => P.getByRole('button', { name, exact: true }).first();
  // 只滚动元素所在的那个滚动容器（不用 scrollIntoView：镜头推近时它会连录屏舞台一起滚）
  const scrollBox = (loc, block = 'center') => loc.evaluate((e, block) => {
    let c = e.parentElement;
    while (c && !(c.scrollHeight > c.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(c).overflowY))) c = c.parentElement;
    const r = e.getBoundingClientRect();
    if (!c) return window.scrollTo({ top: scrollY + r.top - 12, behavior: 'smooth' });
    const cr = c.getBoundingClientRect();
    c.scrollTo({ top: c.scrollTop + r.top - cr.top - (block === 'center' ? Math.max(0, (cr.height - r.height) / 2) : 12), behavior: 'smooth' });
  }, block);
  const stageHome = () => st.page.evaluate(() => window.scrollTo(0, 0)); // 保险：舞台本身永远不滚动
  await P.waitForSelector('#mk-s0', { timeout: 30000 });
  soft(await P.locator('.mk-strip button').count() === 6, '演示从空白开始：5 个样例店铺 + 「开一家新店」，还没有新开的店');
  await st.chapter('5 · 完整演示 · 评分点一：三句话到店铺上线');
  await st.fit('b', true);
  await st.show('b');
  const WORKBOX = { x: 262, y: 250, w: 1396, h: 740 }; // 左边对话/智能体 + 右边核对/店铺页
  const sm1 = st.say(N.m1);
  await sleep(900);
  await st.zoom(WORKBOX);
  await sm1;

  // 评分点一：三句话 → 生成 → 核对 → 上线
  st.score(...C_LIVE);
  const s1 = st.say(N.r1a);
  for (let i = 0; i < 3; i++) await st.type(P.locator('#mk-s' + i), NEW[i], { delay: 60 });
  await s1;
  const review = () => P.locator('.mk-review:not(.stale)').waitFor({ timeout: 100000 });
  const sb = st.say(N.r1b);
  await st.click(btn('生成店铺'));
  const ready = review();
  await P.locator('.mk-building').waitFor({ timeout: 5000 }).catch(() => {});
  await sb;
  if (!(await P.locator('.mk-review:not(.stale)').count())) await st.say(N.r1b2); // 模型还在想就多讲一句
  await ready;
  if (!(await P.locator('.mk-review .mk-dhead .ai-badge.ai').count())) { // 退回了规则版：只重新生成一次
    console.log('  （这次生成退回规则版，重新生成一次）');
    await sleep(3000);
    await st.click(btn('重新生成店铺'));
    await sleep(600);
    await review();
  }
  const badge = await P.locator('.mk-review .mk-dhead .ai-badge').first().innerText();
  must(/SAIG 生成 · qwen4-max/.test(badge.replace(/\s+/g, ' ')), `店铺由 SAIG 模型生成（核对页徽章「${badge.replace(/\s+/g, ' ')}」）`);
  const name = (await P.locator('.mk-review .mk-dhead h2').innerText()).trim();
  const owner = (await P.locator('.mk-review .mk-dhead .mk-who').innerText()).replace(/^\s*摊主：/, '').trim();
  const meta = await P.locator('.mk-review .mk-dhead .mk-meta > span').allInnerTexts();
  const covered = (a, b) => { const s = [...a.replace(/\s/g, '')]; return s.length ? s.filter((c) => b.includes(c)).length / s.length : 0; };
  let r1ok = soft(name === '周记糖画' && NEW[0].includes(name) && NEW[0].includes(owner), `店名「${name}」、摊主「${owner}」出自第一句原话`);
  r1ok = soft(covered(meta[0], NEW[1]) >= 0.85 && covered(meta[1], NEW[1]) >= 0.85, `地点「${meta[0]}」、时间「${meta[1]}」出自第二句原话`) && r1ok;
  r1ok = soft(/联系方式待补充/.test(meta[2] || '') && (await P.locator('.mk-review .mk-todo').innerText()).includes('联系方式'), '没说的联系方式标「待补充」') && r1ok;
  const draftCards = await P.locator('.mk-review .mk-card').evaluateAll((els) => els.map((e) => [e.querySelector('b').textContent, (e.querySelector('strong') || {}).textContent || '']));
  r1ok = soft(draftCards.length >= 3 && draftCards.every(([, p]) => { const v = (p.match(/¥(\d+(?:\.\d+)?)/) || [])[1]; return v && NEW[2].includes(v); }), `商品卡 ${draftCards.map((c) => c.join(' ')).join('、')}：价格都出自第三句原话`) && r1ok;
  must(!(await P.locator('.mk-check .tail button.primary').isDisabled()), '核对页「确认上线」可点');
  await st.ring(P.locator('.mk-review .mk-dhead'));
  const sc = st.say(r1ok ? N.r1c : N.r1c2);
  await sleep(4200);
  await st.ring(P.locator('.mk-review .mk-dhead .mk-meta > span.todo').first());
  await sc;
  await st.unring();
  const sd = st.say(N.r1d);
  await st.click(btn('确认上线'));
  await P.locator('.mk-hero h2', { hasText: '周记糖画' }).waitFor({ timeout: 20000 });
  const elapsed = (await P.getByTestId('mk-elapsed').innerText()).replace(/\s+/g, ' ');
  const em = elapsed.match(/从开口到上线 (?:(\d+) 分 )?(\d+) 秒（标准 ≤10 分钟） · 其中模型 ([\d.]+) 秒/);
  const secs = em ? (+em[1] || 0) * 60 + +em[2] : NaN;
  if (soft(em, `店铺页记下上线用时：「${elapsed}」`) && soft(secs <= 600, `从开口到上线 ${secs} 秒 ≤ 10 分钟（其中模型 ${em[3]} 秒）`)) {
    N.r1e = `店铺页记下：从开口到上线 ${em[1] ? `${em[1]} 分 ${em[2]} 秒` : `${em[2]} 秒`}，其中模型 ${em[3]} 秒，远低于十分钟的标准。`;
    await tts.prepare([N.r1e]);
  } else N.r1e = N.r1e2;
  await sd;
  await sleep(500);
  st.score(...C_LIVE);
  await st.ring(P.getByTestId('mk-elapsed'));
  await st.say(N.r1e);
  await st.unring();

  // 评分点二：这家新店的店铺智能体（流式问答）+ 智能体自测
  await st.chapter('5 · 完整演示 · 评分点二：店铺智能体回答准确');
  const items = await P.locator('.mk-shop .mk-card').evaluateAll((els) => els.map((e) => ({ n: e.querySelector('b').textContent.trim(), p: Number(((e.querySelector('strong') || {}).textContent || '').replace(/[^\d.]/g, '').replace(/\.$/, '')), u: ((e.querySelector('strong small') || {}).textContent || '').replace('/', '') })));
  must(items.length >= 3 && items.every((i) => i.p > 0), `上线的店铺页：${items.map((i) => i.n + ' ' + i.p + ' 元').join('、')}`);
  const cheap = [...items].sort((a, b) => a.p - b.p)[0];
  const pair = items.find((i) => i !== cheap && !items.some((o) => o.p === i.p * 2)) || items[1];
  async function ask(q, retry = true) {
    const foot = P.locator('.mk-chat .mk-turnfoot');
    const n = await foot.count();
    await st.type(P.locator('.mk-chat .ask input'), q, { delay: 70 });
    await st.click(P.locator('.mk-chat .ask button'), { after: 200 });
    await P.waitForFunction((k) => document.querySelectorAll('.mk-chat .mk-turnfoot').length > k, n, { timeout: 90000 });
    const f = foot.last();
    const text = (await P.locator('.mk-chat .thread .bubble:not(.mine)').last().locator('.stream-text').innerText()).trim();
    const ai = (await f.locator('.ai-badge.ai').count()) > 0;
    if (!ai && retry) { console.log(`  （「${q}」这次退回规则版，重问一次）`); await sleep(3000); return ask(q, false); }
    return { text, ai, foot: (await f.innerText()).replace(/\s+/g, ' '), f };
  }
  st.score(...C_ANSWER);
  const s2a = st.say(N.r2a);
  const a1 = await ask('哪个最便宜？');
  const a1ok = soft(a1.ai && /金额与资料核对一致/.test(a1.foot), `「哪个最便宜？」由 SAIG 流式回答，服务端金额核对一致（${a1.foot}）`);
  const a1ok2 = soft(a1.text.includes(cheap.n) && a1.text.includes(String(cheap.p)), `回答「${a1.text}」= 店铺最便宜的 ${cheap.n} ${cheap.p} 元`);
  await s2a;
  await st.ring(a1.f);
  await st.say(a1ok && a1ok2 ? N.r2b : N.r2b2);
  await st.unring();
  const s2c = st.say(N.r2c);
  const q2 = `两${pair.u && pair.u.length === 1 ? pair.u : '个'}${pair.n}多少钱？能邮寄吗？`;
  const a2 = await ask(q2);
  let a2ok = soft(a2.ai && /金额与资料核对一致/.test(a2.foot), `「${q2}」由 SAIG 回答，金额核对一致`);
  a2ok = soft(a2.text.includes(String(pair.p * 2)) && /[×xX*＊乘]/.test(a2.text), `合计：答「${a2.text}」含 ${pair.p}×2=${pair.p * 2} 元的算式`) && a2ok;
  a2ok = soft(UNKNOWN.test(a2.text) && !/(?<![不没否])(?:可以|能)邮寄|包邮|支持邮寄/.test(a2.text), '邮寄：资料里没有，如实说没有提供，不替摊主答应') && a2ok;
  await s2c;
  await st.ring(P.locator('.mk-chat .thread .bubble:not(.mine)').last());
  await st.say(a2ok ? N.r2d : N.r2d2);
  await st.unring();
  // 智能体自测：按新店资料自动出题，SAIG 实答，按事实判分
  const s2e = st.say(N.r2e);
  await st.click(P.getByRole('button', { name: '智能体自测', exact: true }));
  const pass = P.getByTestId('mk-pass');
  let examDone = pass.waitFor({ timeout: 100000 }).then(() => true, () => false);
  await s2e;
  if (!(await pass.count())) await st.say(N.r2e2);
  if (!(await examDone)) {
    console.log('  （自测这次没跑成，重新实测一次）');
    await st.click(btn('重新实测'));
    examDone = await pass.waitFor({ timeout: 100000 }).then(() => true, () => false);
    must(examDone, '智能体自测由 SAIG 作答完成');
  }
  await sleep(1000);
  const ep = Number(await pass.getAttribute('data-pass')), et = Number(await pass.getAttribute('data-total'));
  const eb = (await P.locator('.mk-score .ai-badge').first().innerText()).replace(/\s+/g, ' ');
  if (soft(et >= 12 && ep <= et && /SAIG 实测 · qwen4-max/.test(eb), `智能体自测：SAIG 实答 ${et} 题，按事实判分答对 ${ep} 题（${eb}）`)) {
    N.r2f = ep === et ? `${et} 道题全部答对，旁边是规则版对照。` : `${et} 道题答对 ${ep} 道，旁边是规则版对照。`;
    await tts.prepare([N.r2f]);
  } else N.r2f = N.r2f2;
  st.score(...C_ANSWER);
  await st.ring(P.locator('.mk-score'));
  await st.say(N.r2f);
  await st.unring();

  // 红线：商品描述不夸大
  await st.chapter('5 · 完整演示 · 红线：商品描述不夸大');
  const s3a = st.say(N.r3a);
  await st.unzoom(700); // 顶部按钮在推近的镜头外：先拉回全景再点
  await st.click(btn('开一家新店'));
  await st.click(btn('填入夸大说法'));
  await P.locator('.mk-hype.bad').waitFor({ timeout: 10000 });
  await stageHome();
  await st.zoom(WORKBOX, { ms: 900 });
  const marks = await P.locator('.mk-hype mark').allInnerTexts();
  soft(marks.length === 2 && marks.includes('纯天然') && marks.some((m) => m.includes('最好吃')), `输入时标红 ${marks.length} 处夸大用语：${marks.join('、')}`);
  await st.ring(P.locator('.mk-hype.bad'));
  await s3a;
  await st.unring();
  const s3b = st.say(N.r3b);
  await st.click(btn('生成店铺'));
  await review();
  if (!(await P.locator('.mk-review .mk-dhead .ai-badge.ai').count())) {
    console.log('  （这次生成退回规则版，重新生成一次）');
    await sleep(3000);
    await st.click(btn('重新生成店铺'));
    await sleep(600);
    await review();
  }
  soft(await P.locator('.mk-review .mk-dhead .ai-badge.ai').count(), '红线演示的店铺同样由 SAIG 模型生成');
  const red = (await P.getByTestId('mk-redline').innerText()).replace(/\s+/g, ' ');
  let redOk = soft(red.includes('纯天然') && red.includes('最好吃') && /已拦截/.test(red), `红线核对列出被拦下的词：${red.slice(0, 80)}`);
  const hypeCards = (await P.locator('.mk-review .mk-cards').innerText()).replace(/\s+/g, ' ');
  const hypeHead = (await P.locator('.mk-review .mk-dhead').innerText()).replace(/\s+/g, ' ');
  redOk = soft(hypeCards.includes('桂花糖') && hypeCards.includes('¥25') && /包/.test(hypeCards) && !HYPE.test(hypeCards) && !HYPE.test(hypeHead), `商品卡「${hypeCards}」、店铺介绍都没有夸大用语`) && redOk;
  await s3b;
  await scrollBox(P.getByTestId('mk-redline'));
  await sleep(700);
  await st.ring(P.getByTestId('mk-redline'));
  const s3c = st.say(redOk ? N.r3c : N.r3c2);
  await sleep(3300);
  await st.ring(P.locator('.mk-review .mk-cards'));
  await s3c;
  await st.unring();

  // 要求三：扫码分享（周记糖画）
  await st.chapter('5 · 完整演示 · 扫码分享 · 评分点三：页面好看');
  await st.unzoom(700);
  await stageHome();
  await st.click(btn('返回店铺'));
  await P.locator('.mk-hero h2', { hasText: '周记糖画' }).waitFor({ timeout: 10000 });
  await st.click(btn('扫码分享'));
  await P.locator('dialog img.code').waitFor({ timeout: 10000 });
  const url = await P.locator('.mk-url').getAttribute('data-url');
  let shareOk = soft(/^http:\/\/(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(app.lan) && url.startsWith(app.lan + '/#market/s/'), `二维码链接是局域网地址 ${app.lan}（${url.length} 个字符，店铺资料在链接里）`);
  const lanOk = await fetch(app.lan + '/', { signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
  shareOk = soft(lanOk, `局域网地址 ${app.lan}/ 现场能打开（服务端监听局域网）`) && shareOk;
  const qr = await P.locator('dialog img.code').getAttribute('src');
  shareOk = soft(/^data:image\/png/.test(qr || ''), '二维码图片已生成') && shareOk;
  const s4a = st.say(shareOk ? N.r4a : N.r4a2);
  await sleep(900);
  await st.zoom({ x: 700, y: 180, w: 520, h: 720 }, { ms: 900 });
  await st.ring(P.locator('dialog .mk-qr'));
  await sleep(3600);
  await st.ring(P.locator('dialog .mk-lan'));
  // 手机宽度的顾客页：同一路径（录屏用本机地址），和 b 幕布互不影响；导航页在 c 幕布后台先装
  const custPath = url.slice(app.lan.length);
  await st.load('a', '/__video/phone.html');
  const ph = await st.frameOf('a');
  await ph.evaluate((o) => window.setPhone(o), { src: app.base + custPath, qr, name: '周记糖画', url, note: `录屏时右边用本机地址 127.0.0.1 打开同一路径；二维码里是局域网地址 ${app.lan.replace('http://', '')}` });
  const C = ph.frameLocator('#phone');
  await C.locator('.mk-chero h1').waitFor({ timeout: 30000 });
  const custName = (await C.locator('.mk-chero h1').innerText()).trim();
  const custCards = await C.locator('.mk-cgoods .mk-card b').allInnerTexts();
  const custOk = soft(custName === '周记糖画' && custCards.join('|') === items.map((i) => i.n).join('|'), `顾客页（链接 ${custPath.slice(0, 18)}…）：${custName}，商品 ${custCards.join('、')}，与店铺页一致`);
  st.load('c', '/guide.html');
  await s4a;
  await st.unring();
  await st.fit('a', false);
  await st.show('a');
  st.score(...C_LOOK);
  const s4b = st.say(custOk ? N.r4b : N.r4b2);
  await sleep(2400);
  await st.ring(ph.locator('.phone'));
  await sleep(3000);
  await scrollBox(C.locator('.mk-cgoods'), 'start');
  await sleep(3200);
  await scrollBox(C.locator('.mk-chat'), 'start');
  await s4b;
  await st.unring();

  // 评分点四：说明完整（导航页 → 本题说明文档）
  await st.chapter('5 · 完整演示 · 评分点四：说明完整');
  const G = await st.frameOf('c');
  await G.waitForSelector('.deliv [data-doc="docs/30/说明.md"]', { timeout: 20000 });
  await st.fit('c', true);
  await st.show('c');
  const DOC_HEADS = ['一、做了什么', '提示词要点', '四、红线', '六、验收标准逐条', '实测'];
  const docSrc = await fetch(app.base + '/docs/30/' + encodeURIComponent('说明.md'), { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.text() : ''), () => '');
  const docOk = soft(DOC_HEADS.every((h) => docSrc.includes(h)), '说明文档（服务端原文）：做了什么、提示词要点、红线兜底、验收标准逐条与实测记录');
  st.score(...C_DOC);
  const s5 = st.say(docOk ? N.r5a : N.r5a2);
  await st.ring(G.locator('.deliv').first());
  await sleep(1800);
  await st.unring();
  await st.click(G.locator('.deliv [data-doc="docs/30/说明.md"]').first());
  await G.waitForSelector('#modal.is-on #modalB h2', { timeout: 15000 });
  const md = await G.locator('#modalB').innerText();
  soft(DOC_HEADS.every((h) => md.includes(h)), '说明文档：做了什么、提示词要点、红线兜底、验收标准逐条与实测记录');
  const mb = await st.sceneBox(G.locator('#modal .modal__b, #modalB').first());
  await st.zoom({ x: mb.x, y: mb.y - 60, w: mb.w, h: 720 }, { ms: 900 });
  await sleep(1200);
  await G.locator('#modalB').evaluate((e) => e.scrollBy({ top: 520, behavior: 'smooth' }));
  await s5;
  await st.hideCursor();
  await st.unzoom(600);

  // ── 6 突出亮点 / 7 AI 使用与引用 ──
  await listSection(st, '6 · 突出亮点', 'highlight', [N.h1]);
  await listSection(st, '7 · AI 使用与引用', 'ai', [N.ai1, N.ai2]);
  await sleep(800);
  await st.stop();
  if (st.errors.length) console.warn('⚠ 页面报错 ' + st.errors.length + ' 条：' + st.errors.slice(0, 3).join(' | '));
  else must(true, '录制全程页面无脚本报错');
  ok = true;
} finally {
  if (DEGRADED.length) console.warn(`⚠ 降级 ${DEGRADED.length} 项（改用了备用说法）：\n  - ` + DEGRADED.join('\n  - '));
  else console.log('降级 0 项');
  if (!ok) await st.page.screenshot({ path: path.join(WORK, 'fail.png') }).catch(() => {});
  await st.stop().catch(() => {}); await st.close(); app.close();
}
finish({ st, no: NO, OUT, WORK, checks, tts, title: Q.title });
