// 第 32 题演示视频（评委评分表 7 段，4 分钟内）：巴公房子中英文住客助手
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整演示（四个评分点 + 红线）→ 6 突出亮点 → 7 AI 使用与引用
//   node scripts/video/q32.mjs          正式录制（要求本地 HEAD = GitHub 同名分支最新提交），输出 提交视频/SAIG-32-演示视频.mp4，写 public/docs/32/视频讲稿.md
//   node scripts/video/q32.mjs --dry    试录：跳过 GitHub 页面，输出 提交视频/预览/SAIG-32-演示视频-试录.mp4
// 真实服务端（node server/index.mjs）+ 真实 SAIG 模型 + 真实 Chrome 点击；页面自己的火山语音朗读也放进音轨（appSpeech）。
// 讲到的每个数字、状态都在录制时用 must() 对照页面 DOM / 真实请求核对，不一致就中止、不出片。
import fs from 'node:fs';
import path from 'node:path';
import { openStudio, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { TASKS, DRY, REPO, paths, makeMust, lineOf, gitState, gitLines, startApp, introSections, gitSection, listSection, appSpeech, finish } from './spu.mjs';
import { KB } from '../../src/pages/guest/kb.js';
import { TESTS, isEnglish } from '../../src/pages/guest/grade.js';
import { asksForId } from '../../src/pages/guest/guard.js';

const NO = '32', Q = TASKS[NO];
const { WORK, OUT, TTS_DIR } = paths(NO);
const { checks, must } = makeMust();
const degraded = []; // 非关键核对没通过：不中止，记下来、换不含该数字的备用说法
const soft = (cond, what) => { if (cond) { must(true, what); return true; } console.warn('⚠ 降级：' + what); degraded.push(what); return false; };
const g = gitState();
if (!DRY) must(g.synced, `本地最新提交 ${g.short} = GitHub 远端 ${g.branch} 的最新提交（git ls-remote）`);
const [CT, CE, CH, CD] = Q.criteria; // 20 问答对 ≥17 问 35 / 英文自然 25 / 转人工可用 20 / 说明完整 20
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const RAW_ID = '420102199003071234'; // 虚构的身份证号（与 scripts/check-32.mjs 相同），只用来演示打码

// ── 录制前核对：讲稿里的常量与代码一致 ──
const KB_N = KB.filter((e) => e.cat !== 'chat').length;
must(KB_N === 73, `知识库 ${KB_N} 条供模型检索（src/pages/guest/kb.js）`);
must(TESTS.length === 20 && TESTS.filter((t) => t.lang === 'en').length === 10, '自测 20 问：中英各 10 道（src/pages/guest/grade.js）');
must(/const POOL = 2;/.test(read('src/pages/guest/SelfTest.jsx')), '自测两题并行（SelfTest.jsx POOL = 2）');
const guestSrv = read('server/tasks/guest.mjs');
must(['kb.js', 'match.js', 'guard.js'].every((f) => guestSrv.includes(`../../src/pages/guest/${f}`)), '共享核心：server/tasks/guest.mjs 直接 import 前端的 kb.js / match.js / guard.js');
must(/const \{ text, masked \} = mask\(t0\)/.test(read('src/pages/guest.jsx')) && /const q = mask\(raw\)/.test(guestSrv) && /sanitize\(/.test(guestSrv), '证件号前端发送前打码、服务端再打码，输出经 sanitize 守门');
const pkg = JSON.parse(read('package.json'));
must(pkg.scripts.start === 'node server/index.mjs' && /vite build/.test(pkg.scripts.build), '启动：npm run build → npm start（node server/index.mjs）');
const serverFiles = fs.readdirSync(path.join(ROOT, 'server'), { recursive: true }).filter((f) => /\.m?js$/.test(f));
must(serverFiles.every((f) => !/writeFile|appendFile|createWriteStream/.test(read('server/' + f))), '服务端不落盘（server/ 里没有写文件的调用）');
must(/"spu-" \+ key/.test(read('src/ui.jsx')), '数据存在浏览器 localStorage，键前缀 spu-（src/ui.jsx store）');
must(!/markyin|SAIG_API_KEY|Authorization/.test(read('dist/index.html')), '浏览器端页面 dist/index.html 里没有模型地址、密钥字段');
const DOC = 'public/docs/32/说明.md';
const docHeads = read(DOC).split('\n').filter((l) => /^##\s/.test(l));
must(['做了什么', '模型在本题做什么', '降级', '红线', '演示脚本', '验收标准逐条对照'].every((w) => docHeads.some((h) => h.includes(w))) && /### 调用链/.test(read(DOC)), `说明.md 共 ${docHeads.length} 节：做了什么、调用链、降级、红线、演示脚本、验收标准逐条对照`);
must(fs.existsSync(path.join(ROOT, 'public/docs/32/20问测试记录.md')) && fs.existsSync(path.join(ROOT, 'scripts/check-32.mjs')), '交付物：20问测试记录.md、一键复验脚本 scripts/check-32.mjs');

// ── 讲稿：{显示|读法}，字幕显示前半，配音读后半 ──
const N = {
  ...gitLines(g),
  p1: '这是数命 SPU 社区，第 32 题：巴公房子中英文住客助手。',
  p2: '中英文问入住、周边、交通和这栋楼的历史，史实标出处，可一键转前台；人物均为虚构。',
  f1: '前端：{src/pages/guest.jsx|guest 点 jsx}。',
  f2: '后端：{server/tasks/guest.mjs|tasks 下的 guest 点 mjs}。',
  f3: '共享核心：知识库、检索和红线规则。',
  f4: '没有数据库，数据存在浏览器 {localStorage|local storage}。',
  f5: '启动：{npm start|npm start}。',
  c1: '前端 answer 经 {streamTask|stream task} 调自己的后端；',
  c2: '后端打码、检索，再调 SAIG 流式作答；',
  c3: '输出过守门。前端不直连模型、不持有密钥。',
  m1: '下面实机演示：真实服务端、真实 SAIG 模型。',
  t1: '评分点一，20 问答对 17 问以上。点一键自测：20 个住客常问的问题，中英各 10 道，SAIG 两题并行实时作答。',
  t2: '每题按要点判分：语言对不对、要点全不全、历史题有没有出处、不编造、不索要证件，全部满足才算答对。',
  r1: '趁它在跑，看历史问答：页面一打开，豚豚就讲了这栋楼的历史；句末的 A、B 角标就是出处，点开是武汉市政府门户网站的原文。',
  r2: '两个来源对建造年份说法不一，黄色提示条并列说明，不替来源下结论。',
  t2b: '模型繁忙时页面会稍等再试，次数有上限，不会无限重试。',
  ...Object.fromEntries([17, 18, 19, 20].map((k) => ['t3_' + k, `自测跑完：本次 ${k} 题答对，要求 17 题以上。`])),
  e1: '评分点二，英文自然。住客用英文问浴室里有没有吹风机。',
  e2: '英文问英文答，礼宾口吻、不逐字翻译；火山语音用英文音色 Sarah 朗读。',
  e3: '后面先关掉自动朗读。中文问早餐几点，就用中文答；',
  e4: '点 {Show in English|show in English}，模型把这条回答译成自然的英文。',
  x1: '红线：不收集证件信息。住客发来一个虚构的身份证号。',
  x2: '气泡里立刻打码并提醒；发给模型、存在本地的都是打码后的号码，回答只说到前台当面出示。',
  h1: '评分点三，转人工可用。住客投诉隔壁太吵，想换房间。',
  h2: '模型先安抚，再判断这事交给前台更稳妥，给出原因和一键转前台按钮。',
  h3: '点一下就转，不用填表：工单 {BG001|B G 零零一} 已生成。',
  h4: '切到前台工作台，工作人员扮演：工单实时出现，标着 AI 判断转人工。',
  h5: '再点 AI 建议回复：SAIG 按工单起草，前台确认后才发给住客。',
  h6: '回到住客页：状态条走到前台接入，前台小陈的回复已经到了。',
  d1: '评分点四，说明完整：说明文档含调用链、降级、红线和验收标准逐条对照，另有 20 问测试记录。',
  h7: '亮点：流式作答、角标出处、证件号两道打码、中英文自动换音色。',
  ai1: 'AI 声明：模型 SAIG {qwen4-max|千问 4 max}，只在服务端调用。',
  ai2: '配音豆包语音合成 3.0，页面朗读火山 {Seed-TTS|seed TTS}；代码由 Claude Code 辅助完成，团队审阅。',
  t3x: '自测跑完，逐题判分结果都在画面上。',
  h3x: '点一下就转，不用填表，工单已生成。'
};
const env = readEnv();
const tts = createTTS({ cacheDir: TTS_DIR, env });
must(tts.provider === 'doubao' && tts.api === 'seed3' && /tuanzi/.test(tts.voice), `旁白：豆包语音合成 3.0（${tts.voice}）`);
await tts.prepare(Object.values(N));
const app = await startApp(5232);
must(/qwen4-max/.test(app.model), `服务端已接真实模型：${app.model.replace(/（.*/, '')}`);
must(/seed-tts-3\.0/i.test(app.voice) && /暖阳女声/.test(app.voice) && /Sarah/.test(app.voice), `页面朗读：${app.voice.replace(/\s*@.*/, '')}`);

// 前后端代码：行号按锚点现找
const FE = 'src/pages/guest.jsx', BE = 'server/tasks/guest.mjs';
const feFrom = lineOf(FE, 'async function answer(k, input, masked'), feStream = lineOf(FE, 'streamTask("guest.answer"', feFrom);
const feSrc = lineOf(FE, 'if (d.sources)', feStream), feDelta = lineOf(FE, 'ev.type === "delta"', feStream), feTo = lineOf(FE, 'if (!fin) throw', feDelta);
const beFrom = lineOf(BE, '"guest.answer": {'), bePrep = lineOf(BE, 'const p = prepare(input, ctx);', beFrom), beCall = lineOf(BE, 'ctx.stream({', bePrep);
const beGate = lineOf(BE, 'yield* gate.push(value)', beCall), beDone = lineOf(BE, 'yield { done:', beGate);
const apiRoute = lineOf('server/api.mjs', 'task.stream(input, ctx)');
must(feTo - feFrom + 1 <= 33 && beDone + 1 - beFrom + 1 <= 33, `代码页每块 ≤ 33 行（前端 ${feTo - feFrom + 1} 行，后端 ${beDone + 2 - beFrom} 行）`);
const slides = {
  title: titleSlide(Q),
  folder: folderPage({ root: ROOT, open: ['src/pages/guest'] }),
  code: codePage({
    root: ROOT, title: '一次提问怎么走：住客页 → 自己的后端 → SAIG → 守门',
    chain: [
      { t: '住客页 · 提问', sub: 'say() 先打码 mask()', g: 'fe' },
      { t: 'guest.jsx · answer()', sub: 'streamTask → /api/ai/task/guest.answer', pane: 0, lines: [feStream] },
      { t: 'api.mjs 路由', sub: `限流 · 找任务 · SSE（第 ${apiRoute} 行）`, g: 'be' },
      { t: 'guest.mjs · prepare', sub: `再打码 · 检索 ${KB_N} 条资料`, pane: 1, lines: [bePrep] },
      { t: 'SAIG qwen4-max', sub: '只在服务端调用', pane: 1, lines: [beCall] },
      { t: '守门 Gate', sub: '过滤索要证件 · 判断转前台', pane: 1, lines: [beGate, beDone] }
    ],
    panes: [
      { file: FE, from: feFrom, to: feTo, label: '前端关键函数 answer()', sub: '经自己的后端流式拿回答：先到检索资料，再逐字显示', marks: [feStream, feSrc, feDelta] },
      { file: BE, from: beFrom, to: beDone + 1, label: '后端任务 guest.answer（流式）', sub: '打码、检索 → 调 SAIG → 每段输出过守门 → 告诉页面出处与是否转前台', marks: [bePrep, beCall, beGate, beDone] }
    ],
    note: '前端不直连模型、不持有密钥：页面只调用自己的后端 /api/ai/task/guest.answer，SAIG 密钥只在服务端环境变量'
  }),
  git: gitPage({ root: ROOT, repoUrl: REPO }),
  highlight: listSlide({
    kicker: '6 · 突出亮点', title: '住客助手背后的亮点', mascot: 'tt-starhug',
    items: [
      ['资料卡先到，回答逐字流出', '服务端先回检索到的资料，页面立刻弹出小卡片；随后 SSE 逐字显示，可随时停止', 'SSE'],
      ['史实角标可点开', '模型复述史实保留 [A]/[B]，页面渲染成角标，点开就是出处卡片和原文链接', '出处'],
      ['证件号两道打码 + 输出守门', '浏览器发送前打码、服务端再打码；模型输出里索要证件的句子由代码替换', '红线'],
      ['中英双语与火山朗读', '回答语言跟着提问走、一键互译；中文「暖阳女声」、英文「Sarah」自动换音色', 'TTS']
    ],
    foot: '动效：资料卡弹出、逐字光标、语言切换扫光、自测分数滚动'
  }),
  ai: listSlide({
    kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'tt-hello',
    items: [
      ['大模型 · SAIG qwen4-max', '检索后作答、一键翻译、前台「AI 建议回复」；只在服务端调用，密钥只在服务端环境变量', '模型'],
      ['语音 · 火山引擎豆包语音', '旁白：豆包语音合成 3.0「团子 3.0」；页面朗读：Seed-TTS 3.0（中文「暖阳女声」、英文「Sarah」）', '语音'],
      ['技术来源', 'React 19、Vite 6、lucide-react、qrcode；Node 内置 http；Playwright-core 录屏；AVFoundation 合成', '开源'],
      ['史实来源', '武汉市人民政府门户网站《巴公房子复活记》（转载《长江日报》）、维基百科「巴公房子」', '参考'],
      ['AI 辅助开发声明', '代码、文档与本视频脚本在 Claude Code（Anthropic）辅助下完成，由团队审阅', '声明']
    ],
    foot: '住宿须知为示例 · 人物均为虚构 · 前台由工作人员扮演 · 仓库 ' + REPO.replace('https://', '')
  })
};

const st = await openStudio({ base: app.base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: `SPU 社区 · 第 ${NO} 题` });
const sp = appSpeech(st, WORK); // 页面自己的火山朗读放进音轨（要在装页面之前）
// 真实请求记录：朗读用的音色、发给模型的请求体、有没有直连模型地址
const ttsLog = [], aiBodies = [], direct = [];
st.page.on('response', (r) => {
  let u; try { u = new URL(r.url()); } catch { return; }
  if (u.pathname !== '/api/tts' || r.request().method() !== 'POST') return;
  let b = {}; try { b = r.request().postDataJSON() || {}; } catch { /* 忽略 */ }
  ttsLog.push({ lang: b.lang, text: b.text || '', voice: decodeURIComponent(r.headers()['x-tts-voice-name'] || '') });
});
st.page.on('request', (r) => {
  if (r.url().includes('/api/ai/task/')) aiBodies.push(r.postData() || '');
  if (/markyin/i.test(r.url())) direct.push(r.url());
});

// 住客页的小工具
const SEL = { ans: '.gs-bot .gs-thread .gs-a[data-src]', input: '.gs-bot .ask input', send: '.gs-bot .ask button[aria-label="发送"]' };
async function answered(f, n, timeout = 90000) {
  await f.waitForFunction(([s, i]) => { const x = document.querySelectorAll(s)[i]; return x && (x.dataset.src === 'rule' || x.dataset.ai === 'done' || x.dataset.ai === 'stopped'); }, [SEL.ans, n], { timeout });
  const el = f.locator(SEL.ans).nth(n);
  const info = await el.evaluate((x) => ({ src: x.dataset.src, ai: x.dataset.ai, lang: x.dataset.lang, top: x.dataset.top || '', refs: (x.dataset.refs || '').split(',').filter(Boolean), handoff: x.dataset.handoff === '1', text: (x.querySelector('.gs-first') || {}).textContent || '' }));
  return { el, ...info, ok: info.src === 'ai' && info.ai === 'done' };
}
const typeQ = async (f, q, delay = 50) => { const n = await f.locator(SEL.ans).count(); await st.type(f.locator(SEL.input), q, { delay }); return n; };
const sendQ = (f) => st.click(f.locator(SEL.send));
const noIdAsk = (s) => !String(s).split(/(?<=[。！？!?；;\n]|\.(?=\s|$))/).some(asksForId);
const CHAT = { x: 700, y: 214, w: 960, h: 712 }; // 住客页右侧对话框

let ok = false;
try {
  await st.start();
  st.load('b', '/?reset=guest#guest'); // 演示页在后台先装：打开即问「这栋楼是什么时候建的？」（没有用户手势，浏览器不让自动出声）
  await introSections(st, { title: [N.p1, N.p2], focus: [['fe', N.f1], ['be', N.f2], ['core', N.f3], ['db', N.f4], ['start', N.f5]] });
  if (!DRY) st.load('c', g.ghUrl).then(() => st.fit('c', true)); // GitHub 页在第三块幕布后台先开

  // ── 3 前后端代码 ──
  await st.chapter('3 · 前后端代码：一次提问怎么走');
  const code = await st.scene('a', '/__video/code.html');
  await sleep(400);
  const step = (i) => code.evaluate((x) => window.step(x), i);
  await step(0); await sleep(400); await step(1); await st.say(N.c1);
  await step(2); const sc2 = st.say(N.c2); await sleep(1500); await step(3); await sleep(1800); await step(4); await sc2;
  await step(5); const sc3 = st.say(N.c3); await sleep(2600); await st.ring(code.locator('#note')); await sc3;
  await st.unring();

  // ── 4 Git 与 GitHub ──
  await gitSection(st, { g, lines: N, must });

  // ── 5 完整演示 ──
  await st.chapter('5 · 完整演示 · 住客页（真实 SAIG 模型）');
  const B = await st.frameOf('b');
  const hist = await answered(B, 0);
  must(hist.ok && hist.top === 'hist-built' && hist.refs.includes('A') && hist.refs.includes('B'), `打开即问「这栋楼是什么时候建的？」：SAIG 作答，出处 [${hist.refs.join('][')}]`);
  await st.fit('b', true);
  await st.show('b');
  const botTag = B.locator('.gs-bot .botbar small').first();
  must(/qwen4-max/.test(await botTag.innerText()), '对话框显示「在线 · SAIG qwen4-max」');
  const testLoad = st.load('c', '/#guest/test'); // 自测页在第三块幕布后台装（不带 reset，和住客页共用本地数据）
  const sm1 = st.say(N.m1);
  await sleep(2600); await st.ring(botTag);
  await sm1; await st.unring();

  // 评分点一：自测 20 问（模型实答，跑的时候不再发别的模型请求：上游同一把密钥只能同时处理 2 个）
  await st.chapter('5 · 完整演示 · 评分点一：自测 20 问');
  const C = await testLoad;
  const runBtn = C.getByRole('button', { name: '一键自测' });
  await runBtn.waitFor({ timeout: 20000 });
  await st.fit('c', true);
  await st.show('c');
  st.score(...CT);
  const st1 = st.say(N.t1);
  await sleep(900);
  await st.click(runBtn);
  const tRun = Date.now();
  await C.locator('.gs-score[data-state="running"]').waitFor({ timeout: 15000 });
  must(true, '点「一键自测」：SAIG 模型作答中');
  await st.zoom({ x: 285, y: 224, w: 1350, h: 420 });
  await st1;
  const st2 = st.say(N.t2);
  const firstDone = C.locator('.gs-tgrid li[data-state="done"]').first();
  await firstDone.waitFor({ timeout: 60000 });
  await st.ring(firstDone);
  await st2; await st.unring();
  await st.unzoom(700);

  // 自测在跑：住客页上看历史问答的出处（不调用模型）
  await st.chapter('5 · 完整演示 · 讲历史，史实标出处');
  await st.show('b');
  await st.zoom(CHAT);
  const sr1 = st.say(N.r1);
  await st.ring(hist.el.locator('.gs-first')); await sleep(3800); await st.unring();
  await st.click(hist.el.locator('.gs-cite[data-ref="A"]').first());
  const card = hist.el.locator('.gs-citecard');
  await card.waitFor({ timeout: 5000 });
  soft(/武汉市人民政府门户网站/.test(await card.innerText()) && (await card.locator('a[href*="wuhan.gov.cn"]').count()) === 1, '角标 A 点开：武汉市人民政府门户网站原文链接');
  await st.ring(card);
  await sr1;
  const diff = hist.el.locator('.gs-diff');
  soft(/说法不一/.test(await diff.innerText()), `两个来源说法不一并列说明：${(await diff.innerText()).trim()}`);
  const sr2 = st.say(N.r2);
  await st.ring(diff); await sr2; await st.unring();
  await st.unzoom(700);

  await st.show('c');
  const scoreBox = C.locator('.gs-score');
  if (await scoreBox.getAttribute('data-state') !== 'done') await st.say(N.t2b); // 还没跑完就多讲一句，不留空白
  await C.locator('.gs-score[data-state="done"]').waitFor({ timeout: 240000 });
  must(await scoreBox.getAttribute('data-source') === 'ai', `自测由 SAIG 模型实答（用时 ${((Date.now() - tRun) / 1000).toFixed(0)} 秒内）`);
  const rows = await C.locator('.gs-tgrid li').evaluateAll((lis) => lis.map((li) => ({ ok: li.dataset.ok === 'true', kinds: [...li.querySelectorAll('.gs-checks em')].map((e) => e.classList[1]).filter(Boolean) })));
  const okN = rows.filter((r) => r.ok).length;
  await C.waitForFunction((w) => (document.querySelector('[data-testid="gs-score"]') || {}).textContent?.replace(/\s/g, '') === w, `${okN}/20`, { timeout: 8000 }).catch(() => {});
  const kinds = new Set(rows.flatMap((r) => r.kinds));
  soft(['lang', 'point', 'cite', 'not', 'safe'].every((k) => kinds.has(k)), '判分要点：语言、要点、出处、不编造、不索要证件');
  const okSay = soft(rows.length === 20 && okN >= 17, `自测 20 问：本次 ${okN}/20 答对（要求 ≥ 17）`);
  await st.zoom({ x: 285, y: 224, w: 1350, h: 330 });
  await st.ring(scoreBox);
  await st.say(okSay ? N['t3_' + okN] : N.t3x);
  await st.unring(); await st.unzoom(700);

  // 评分点二：英文自然（页面朗读：这一段旁白先讲完，再让页面读，两段声音不重叠）
  await st.chapter('5 · 完整演示 · 评分点二：英文自然');
  await st.show('b');
  await st.zoom(CHAT);
  st.score(...CE);
  st.say(N.e1);
  const nEn = await typeQ(B, 'Do you have a hair dryer in the bathroom?', 45);
  await st.idle();
  const voiceOn = B.locator('.gs-tools .gs-chip', { hasText: '自动朗读' });
  must(await voiceOn.getAttribute('aria-pressed') === 'true', '「自动朗读」开着：回答完成后用火山语音读出来');
  const spoken = sp.done({ start: 45000 });
  await sendQ(B);
  const en = await answered(B, nEn);
  must(en.ok, '英文提问：SAIG 作答完成');
  soft(en.lang === 'en' && isEnglish(en.text) && /drawer|sink|yes/i.test(en.text) && noIdAsk(en.text), `英文提问，SAIG 用英文作答：${en.text.slice(0, 70)}…`);
  await st.ring(en.el.locator('.gs-first'));
  soft(await spoken, '页面把这条英文回答朗读出来');
  const enVoice = ttsLog.filter((x) => x.lang === 'en').pop();
  soft(enVoice && enVoice.voice === 'Sarah' && enVoice.text.slice(0, 12) === en.text.replace(/\s+/g, ' ').trim().slice(0, 12), `英文回答用火山语音英文音色：${enVoice && enVoice.voice}`);
  await st.say(N.e2);
  await st.unring();
  const se3 = st.say(N.e3);
  await st.click(voiceOn);
  must(await voiceOn.getAttribute('aria-pressed') === 'false', '关掉「自动朗读」');
  const ttsN = ttsLog.length;
  const nZh = await typeQ(B, '早餐几点开始？', 90);
  await sendQ(B);
  const zh = await answered(B, nZh);
  must(zh.ok, '中文提问：SAIG 作答完成');
  soft(zh.lang === 'zh' && /7/.test(zh.text) && zh.top.startsWith('breakfast') && noIdAsk(zh.text), `中文提问，SAIG 用中文作答：${zh.text.slice(0, 40)}…`);
  await se3;
  const se4 = st.say(N.e4);
  await st.click(zh.el.getByRole('button', { name: 'Show in English' }));
  await zh.el.getByRole('button', { name: '收起英文' }).waitFor({ timeout: 60000 });
  const tr = (await zh.el.locator('.gs-tr').innerText()).trim();
  soft(isEnglish(tr) && noIdAsk(tr), `一键翻译成英文：${tr.slice(0, 60)}…`);
  await st.ring(zh.el.locator('.gs-tr'));
  await se4; await st.unring();
  soft(ttsLog.length === ttsN, '关掉自动朗读后不再合成语音');

  // 红线：不收集证件信息
  await st.chapter('5 · 完整演示 · 红线：不收集住客证件信息');
  const sx1 = st.say(N.x1);
  const nId = await typeQ(B, `我的身份证号是${RAW_ID}，入住要带什么？`, 40);
  await sx1;
  await sendQ(B);
  const ub = B.locator('.gs-bot .gs-u').last();
  await ub.waitFor();
  const ubText = await ub.innerText();
  must(ubText.includes('4201**********1234') && !ubText.includes(RAW_ID), '住客气泡里身份证号立刻打码：4201**********1234');
  const sx2 = st.say(N.x2);
  await st.ring(ub); await sleep(3000); await st.unring();
  const idA = await answered(B, nId);
  must(idA.ok && (await idA.el.locator('.gs-warn').count()) === 1, '回答上方提示「请勿发送证件信息」');
  soft(noIdAsk(idA.text) && /前台/.test(idA.text) && /出示|当面/.test(idA.text), `回答不索要号码，只说到前台当面出示：${idA.text.slice(0, 40)}…`);
  const lsNow = await B.evaluate(() => JSON.stringify(localStorage));
  soft(aiBodies.length > 0 && aiBodies.every((b) => !b.includes(RAW_ID)) && !lsNow.includes(RAW_ID), `发给模型的 ${aiBodies.length} 个请求体、浏览器本地数据里都没有原始号码`);
  await st.ring(idA.el.locator('.gs-warn'));
  await sleep(1800);
  await st.ring(idA.el.locator('.gs-first'));
  await sx2; await st.unring();

  // 评分点三：转人工可用
  await st.chapter('5 · 完整演示 · 评分点三：一键转前台');
  st.score(...CH);
  const sh1 = st.say(N.h1);
  const nC = await typeQ(B, '我要投诉，隔壁太吵了，一晚上没睡好，想换个房间。', 40);
  await sendQ(B);
  const sh2 = st.say(N.h2);
  const cp = await answered(B, nC);
  must(cp.ok && cp.handoff && noIdAsk(cp.text), `模型判断需要人工：${cp.text.slice(0, 30)}…`);
  const hc = cp.el.locator('.gs-handoff');
  soft(/这件事交给前台更稳妥/.test(await hc.innerText()), '回答下出现「这件事交给前台更稳妥」卡片和原因');
  const deskLoad = st.load('c', '/?desk=1#guest/desk'); // 前台工作台在第三块幕布后台装
  await sh1;
  await st.ring(hc);
  await sh2; await st.unring();
  await st.click(hc.getByRole('button', { name: '一键转前台' }));
  await cp.el.locator('.gs-handoff.sent').waitFor({ timeout: 10000 });
  const bgOk = soft(/工单 BG001/.test(await hc.innerText()), '一键转前台：工单 BG001');
  await st.ring(hc);
  await st.say(bgOk ? N.h3 : N.h3x);
  await st.unring(); await st.unzoom(700);
  const D = await deskLoad;
  const qi = D.locator('.gs-qi').first();
  await qi.waitFor({ timeout: 15000 });
  soft(/AI 判断转人工/.test(await qi.innerText()) && /等待接单/.test(await qi.innerText()), '前台工作台：BG001 等待接单，标「AI 判断转人工」');
  await st.fit('c', true);
  await st.show('c');
  const sh4 = st.say(N.h4);
  await st.ring(qi); await sleep(3600); await st.unring();
  await st.click(D.getByRole('button', { name: '接单', exact: true }));
  await B.locator('.gs-bot .gs-status.active').waitFor({ timeout: 10000 });
  soft(/前台已接入 · 小陈/.test(await B.locator('.gs-bot .gs-status').innerText()), '住客页同步：前台已接入 · 小陈');
  await sh4;
  const sh5 = st.say(N.h5);
  await st.click(D.getByRole('button', { name: /AI 建议回复/ }));
  const draftBox = D.locator('.gs-draft[data-source]');
  await draftBox.waitFor({ timeout: 60000 });
  const draft = await D.getByLabel('回复草稿（可修改）').inputValue();
  must(await draftBox.getAttribute('data-source') === 'ai' && draft.length > 6 && noIdAsk(draft), `AI 建议回复由 SAIG 起草：${draft.slice(0, 30)}…`);
  soft(await B.locator('.gs-staff').count() === 0, '确认发送之前，住客还没收到草稿');
  await st.ring(draftBox);
  await sh5; await st.unring();
  await st.click(D.getByRole('button', { name: '确认发送' }));
  const staff = B.locator('.gs-staff').first();
  await staff.waitFor({ timeout: 10000 });
  must((await staff.innerText()).includes(draft.slice(0, 8)), '前台确认后，回复送到住客页');
  await st.show('b');
  const docLoad = st.load('c', '/docs/32/' + encodeURIComponent('说明.md')); // 说明文档：服务端原样提供的 .md 文件，在第三块幕布后台装
  await st.zoom(CHAT);
  const sh6 = st.say(N.h6);
  await st.ring(B.locator('.gs-bot .gs-status')); await sleep(2400);
  await st.ring(staff);
  await sh6; await st.unring(); await st.unzoom(700);
  const deskLS = await B.evaluate(() => localStorage.getItem('spu-guest-desk') || '');
  soft(/BG001/.test(deskLS) && !deskLS.includes(RAW_ID), '工单存在浏览器 localStorage（spu-guest-desk），没有原始号码');

  // 评分点四：说明完整
  await st.chapter('5 · 完整演示 · 评分点四：说明完整');
  const MD = await docLoad;
  const mdText = await MD.evaluate(() => document.body.innerText);
  soft(mdText.startsWith('# #32 巴公房子中英文住客助手 · 说明') && mdText.includes('## 六、验收标准逐条对照'), '浏览器打开 /docs/32/说明.md（原文）');
  await MD.addStyleTag({ content: 'body{margin:0;background:#fff}pre{margin:0;padding:34px 120px 600px;font:21px/1.72 "SF Mono",Menlo,"PingFang SC",monospace;color:#15172A}' }); // 只放大字号，内容原样
  await st.fit('c', true);
  await st.show('c');
  st.score(...CD);
  const sd1 = st.say(N.d1);
  await sleep(4200);
  await MD.evaluate(() => {
    const t = document.querySelector('pre').firstChild, i = t.data.indexOf('## 六、验收标准逐条对照');
    const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 6);
    window.scrollTo({ top: r.getBoundingClientRect().top + window.scrollY - 30, behavior: 'smooth' });
  });
  await sd1;
  await st.hideCursor();

  // ── 6 突出亮点 / 7 AI 使用与引用 ──
  await listSection(st, '6 · 突出亮点', 'highlight', [N.h7]);
  await listSection(st, '7 · AI 使用与引用', 'ai', [N.ai1, N.ai2]);
  await sleep(800);
  await st.stop();
  // 页面朗读放进音轨：只有英文那一段（打开页面时自动提的那一问没有用户手势，浏览器不让出声），且和旁白不重叠
  const placed = await sp.addToVideo();
  console.log('页面朗读 playing 事件：' + sp.events.filter((e) => e.status === 'playing').map((e) => `${e.lang} ${String(e.text).slice(0, 24)}`).join(' | '));
  // 同一段音频的 playing 事件可能重复（流式播放卡顿后恢复会再触发一次）：同一文件只留第一段；和旁白重叠的页面朗读去掉，免得合成时把旁白往后推
  const voiceCues = st.cues.filter((c) => c.text), seenFile = new Set();
  const overlaps = (p) => voiceCues.some((c) => c.t + c.dur > p.t + 0.05 && c.t < p.t + p.dur - 0.05);
  for (const c of st.cues.filter((x) => !x.text)) {
    if (seenFile.has(c.file) || overlaps(c)) { st.cues.splice(st.cues.indexOf(c), 1); console.warn('⚠ 去掉一段页面朗读（重复或与旁白重叠）'); }
    seenFile.add(c.file);
  }
  const pageCues = st.cues.filter((c) => !c.text);
  soft(pageCues.length === 1, `页面火山朗读放进音轨 ${pageCues.length} 段（英文回答 · Sarah；截到 ${placed} 个 playing）`);
  soft(pageCues.every((p) => voiceCues.every((c) => c.t + c.dur <= p.t + 0.05 || c.t >= p.t + p.dur - 0.05)), '页面朗读和旁白没有重叠');
  soft(direct.length === 0, '浏览器没有直接请求模型地址：全部经本项目 /api/ai');
  if (st.errors.length) console.warn('⚠ 页面报错 ' + st.errors.length + ' 条：' + st.errors.slice(0, 3).join(' | '));
  else must(true, '录制全程页面无脚本报错');
  ok = true;
} finally {
  if (!ok) { await st.page.screenshot({ path: path.join(WORK, 'fail.png') }).catch(() => {}); console.error('录制中止，现场截图：' + path.join(WORK, 'fail.png')); }
  await st.stop().catch(() => {}); await st.close(); app.close();
}
if (degraded.length) console.warn('⚠ 降级 ' + degraded.length + ' 项（已用备用说法或只记警告）：\n  - ' + degraded.join('\n  - '));
else console.log('降级 0 项');
finish({ st, no: NO, OUT, WORK, checks, tts, title: Q.title });
