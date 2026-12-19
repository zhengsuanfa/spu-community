// 第 31 题演示视频：企业 AI 转型快速诊断（评委评分表 7 段）
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整演示 → 6 突出亮点 → 7 AI 使用与引用
//   cd spu-community && npm run build                     先出 dist/（录的是生产服务端）
//   node scripts/video/q31.mjs --dry                     试录：跳过 GitHub 页面，输出 提交视频/预览/SAIG-31-演示视频-试录.mp4
//   node scripts/video/q31.mjs                           正式录制（要求本地 HEAD = GitHub 上同名分支的最新提交），写 public/docs/31/视频讲稿.md
// 真实服务端（node server/index.mjs）+ 真实 SAIG 模型 + 真实 Chrome 点击：现场访谈一家虚构的社区连锁药店，
// 8 个主题由模型现场出题，答完生成报告；讲到的每个数字（问题数、出报告用时、人天、价格区间）都在录制时核对，
// 价格区间用 engine.js 的公式在本脚本里重算一遍，与页面逐项比对；不一致就中止，不出片。
import fs from 'node:fs';
import path from 'node:path';
import { openStudio, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { TASKS, DRY, REPO, paths, makeMust, lineOf, gitState, gitLines, startApp, introSections, gitSection, listSection, finish } from './spu.mjs';
import { costOf, totals, TEMPLATES, RATE, DAYS_PER_WEEK, PHASES, range, yuanRange, fmtDuration } from '../../src/pages/diagnosis/engine.js';
import { MAX_TOTAL, MAX_CLARIFY, MAIN_COUNT } from '../../src/pages/diagnosis/ai-report.js';
import { prepare } from '../../server/tasks/diagnosis.mjs';

const NO = '31', Q = TASKS[NO];
const { WORK, OUT, TTS_DIR } = paths(NO);
const { checks, must } = makeMust();
// 非关键核对不通过：警告 + 记进 degraded，口播改用不含该数字的备用句；只有主流程失败才中止
const degraded = [];
const soft = (cond, what) => { if (cond) { must(true, what); return true; } console.warn('⚠ 降级：' + what); degraded.push(what); return false; };
const g = gitState();
if (!DRY) must(g.synced, `本地最新提交 ${g.short} = GitHub 远端 ${g.branch} 的最新提交（git ls-remote）`);

// 现场扮演的新企业（虚构，不在 3 家样例里）：社区连锁药店，按访谈主题作答（同 scripts/check-31.mjs）
const ANS = {
  base: { name: '康邻大药房', text: '社区连锁药店，6 家门店，一共 45 人' },
  flow: { text: '每天门店收银卖药、会员登记，晚上店长盘点库存，每周向总部报补货，总部统一采购后配送到各店' },
  pain: { text: '最费时间的是每周各店盘点和补货单汇总，经常漏报临近效期的药；其次是顾客总在企业微信群里问有没有某个药、医保能不能用' },
  data: { text: '库存在进销存系统里，补货单是各店店长发的 Excel，顾客咨询都在企业微信群' },
  sys: { text: '用的是药店进销存系统，还有企业微信' },
  guard: { text: '处方药必须由药师审核，不能让 AI 给用药建议；顾客的电话和购药记录属于个人信息，不能外传' },
  plan: { text: '预算 3 到 5 万，希望 2 个月内先上线一项' },
  first: { text: '先解决补货单汇总和效期提醒，希望 ROI 达到 200%，节省 50% 人力' }
};
// 红线：独立于页面和服务端再写一份规则（比服务端更严：任何「数字 + %」都算），照 scripts/check-31.mjs
const RED = [
  /(节省|节约|减少|降低|提升|提高|增加|增长|缩短|提效|增收|省下|多赚)[^。；，\n]{0,10}\d+(\.\d+)?\s*(%|％|倍|成)/g,
  /\d+(\.\d+)?\s*(%|％)/g,
  /ROI|投资回报|回报率|收益率|回本|收回成本|稳赚|包赚/gi,
  /(保证|确保|一定能)[^。；\n]{0,8}(收益|增收|盈利|增长|回报|赚)/g,
  /(节省|节约|省下|省出)\s*\d+(\.\d+)?\s*(万|千|元|小时|工时|人)/g,
  /翻倍|翻一番|翻番/g
];
const redHits = (t) => RED.flatMap((re) => t.match(re) || []);
const htmlText = (h) => h.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 整数 → 中文读法（配音读价格用）：40500 → 四万零五百
function cnInt(n) {
  const d = '零一二三四五六七八九', u = ['', '十', '百', '千'];
  const four = (x) => {
    let s = '', zero = false;
    for (let i = 3; i >= 0; i--) {
      const v = Math.floor(x / 10 ** i) % 10;
      if (!v) { if (s) zero = true; continue; }
      if (zero) { s += '零'; zero = false; }
      s += d[v] + u[i];
    }
    return s;
  };
  if (!n) return '零';
  const hi = Math.floor(n / 10000), lo = n % 10000;
  const s = (hi ? four(hi) + '万' : '') + (lo ? (hi && lo < 1000 ? '零' : '') + four(lo) : '');
  return s.replace(/^一十/, '十').replace(/^二(?=[万千])/, '两');
}
const numSay = (x) => String(x); // 人天带 .5，豆包按数字读「四十点五」

// ── 代码里的事实：讲到的常量、文件、接口都先对照源码 ──
const srcOf = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
soft(MAIN_COUNT === 8 && MAX_TOTAL === 10 && MAX_CLARIFY === 2, `访谈提纲 ${MAIN_COUNT} 个主题、追问最多 ${MAX_CLARIFY} 次、总数上限 ${MAX_TOTAL} 问（ai-report.js 常量）`);
soft(same(RATE, [1000, 1500]) && DAYS_PER_WEEK === 4 && PHASES.length === 5, '计价公式：5 个阶段人天，单价 1,000–1,500 元/人天（engine.js）');
const BE_TASK = 'server/tasks/diagnosis.mjs';
soft(/from "\.\.\/\.\.\/src\/pages\/diagnosis\/engine\.js"/.test(srcOf(BE_TASK)) && /from "\.\.\/\.\.\/src\/pages\/diagnosis\/ai-report\.js"/.test(srcOf(BE_TASK)), '共享核心：服务端任务 import 前端同一份 engine.js、ai-report.js');
const serverSrc = fs.readdirSync(path.join(ROOT, 'server'), { recursive: true }).filter((f) => /\.m?js$/.test(f)).map((f) => srcOf(path.join('server', f)));
soft(serverSrc.length > 3 && !serverSrc.some((s) => /writeFile|appendFile|createWriteStream/.test(s)), '服务端代码没有写文件（访谈内容不落盘）');
soft(/localStorage\.setItem\("spu-" \+ key/.test(srcOf('src/ui.jsx')) && /useStored\("diagnosis-session"/.test(srcOf('src/pages/diagnosis.jsx')), '数据存储：浏览器 localStorage，键名前缀 spu-（src/ui.jsx）');
const pkg = JSON.parse(srcOf('package.json'));
soft(pkg.scripts.start === 'node server/index.mjs' && /vite build/.test(pkg.scripts.build), '启动：npm run build → npm start = node server/index.mjs');
const feFiles = [...fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }).filter((f) => /\.(m?js|jsx)$/.test(f)).map((f) => path.join('src', f)), 'dist/index.html'];
soft(feFiles.length > 10 && !feFiles.some((f) => /SAIG_API_KEY|Authorization|Bearer /.test(srcOf(f))), `前端源码与构建产物 dist/index.html 不含模型密钥、不带鉴权头：只调自己的后端`);
soft(/call\("task\/" \+ name, \{ input, stream: true \}/.test(srcOf('src/ai.js')) && /\^\\\/api\\\/ai\\\/task\\\//.test(srcOf('server/api.mjs')), '请求链路：src/ai.js streamTask → POST /api/ai/task/<任务名> → server/api.mjs 分发');
const DOCS = path.join(ROOT, 'public', 'docs', NO);
const SAMPLES = ['江城精工', '汉口花房', '晴川会展'];
soft(fs.statSync(path.join(DOCS, '说明.md')).size > 5000 && SAMPLES.every((n) => fs.statSync(path.join(DOCS, `样例报告-${n}.html`)).size > 5000), `交付物：说明.md + 3 份样例报告（${SAMPLES.join('、')}，均为虚构企业）`);

// 讲稿：{显示|读法}
const N = {
  ...gitLines(g),
  p1: '数命 SPU 社区，第 31 题：企业 AI 转型快速诊断。',
  p2: '豚豚顾问用对话问 10 个以内的问题，20 分钟内出报告：现状、3 个智能体建议、工期和价格。',
  f1: '前端：{pages/diagnosis.jsx|pages 下的 diagnosis 点 jsx}。',
  f2: '后端：{tasks/diagnosis.mjs|tasks 下的 diagnosis 点 mjs}。',
  f3: '共享核心：计价公式和红线规则，前后端共用。',
  f4: '没有数据库：数据存在浏览器 localStorage，服务端不落盘。',
  f5: '启动：{npm run build|npm run build}，再 {npm start|npm start}。',
  c1: '页面的 generate 用 {streamTask|stream task} 请求自己的后端，{api.mjs|api 点 mjs} 按任务名分发。',
  c2: '后端并行调 SAIG 写现状和方案；价格由 {priced()|priced} 按公式算。',
  c3: '前端不直连模型，密钥只在服务端。',
  m1: '实机演示：真实服务端和 SAIG 模型，我扮演一家虚构的药店。',
  r1a: '评分点一，20 分钟内出报告：开始作答就计时。',
  r1b: '从第二题起，问题由 SAIG 现场写，先复述我刚说的细节。',
  r1c: '8 个主题，最多追问 2 次，总数不超过 10 问。',
  r1d: '右边画像随答随记，每轮由模型抽取，痛点保留原话。',
  r1f: '这题我说了合规要求：处方药必须药师审核。',
  r1h: '最后一题我故意提了收益比例，看报告怎么守红线。',
  b1: '问题旁的紫色徽标，是模型出题用时。',
  b2: '模型写的问题带报价或收益数字，会换成固定问法。',
  b3: '回答发给模型前，手机号、证件号先打码。',
  b4: '顶部 8 格进度条就是 8 个主题。',
  b5: '模型每一问只问当前主题。',
  r2a8: '8 个问题问完，开始生成报告。',
  r2a9: '9 个问题问完，开始生成报告。',
  r2a10: '10 个问题问完，开始生成报告。',
  r2c: '3 个方案正在并行细化。',
  r2d: '最后一步是红线扫描。',
  r2e: '生成中途可以取消，先给规则版本。',
  r3b: '现状诊断每条都带受访者原话。',
  r4a: '评分点二，建议具体可落地：3 个智能体，各写清环节、谁在用、输入输出和接哪些系统，',
  r4b: '还有人工复核点、第一周试点和 3 条过程验收指标。',
  r5: '公式表每一格都能复算：五个阶段人天，加系统集成、合规、规模和复杂度，小计乘单价。',
  r6: '红线自检通过：收益期望已改写成「待试点验证」，报告里没有收益数字。',
  r7: '报告可下载成单个 HTML 文件，离线能打开。',
  r8: '评分点四，说明完整：导航页有本题说明，逐条对照评分标准，还有三份虚构企业的样例报告。',
  h1: '亮点：问题逐字流出，报告分节点亮，价格每格可复算，红线服务端兜底。',
  ai1: 'AI 声明：模型用 SAIG 的 {qwen4-max|千问 4 max}，只在服务端调用；旁白是豆包语音合成 3.0。',
  ai2: '代码和视频脚本由 Claude Code 辅助完成，团队审阅。谢谢评委。',
  r2bF: '方案卡先出价格，评分点三：价格由公式算，模型不报价。',
  r3aF: '报告出来了，远在 20 分钟以内。',
  r6F: '最后是红线自检分页：报告逐字段扫描收益数字。'
};
const tts = createTTS({ cacheDir: TTS_DIR, env: readEnv() });
console.log(`配音：${tts.provider}${tts.api ? ' ' + tts.api : ''}（${tts.voice}）`);
await tts.prepare(Object.values(N));
const app = await startApp(5231);
must(/qwen4-max/.test(app.model), `服务端已接真实模型：${app.model.replace(/（.*/, '')}`);

// 前后端代码：按锚点找真实行号
const FE = 'src/pages/diagnosis.jsx';
const feGen = lineOf(FE, 'async function generate(');
const feTry = lineOf(FE, 'try {', feGen), feStatus = lineOf(FE, 'const status = await aiStatus();', feGen);
const feStream = lineOf(FE, 'streamTask("diagnosis.report"', feGen), fePlan = lineOf(FE, 'd.ev === "plan"', feStream);
const feReport = lineOf(FE, 'd.ev === "report"', feStream), feEnd = lineOf(FE, 'if (!report) throw', feStream);
const BE = BE_TASK;
const beFn = lineOf(BE, 'async function* reportStream'), beDiag = lineOf(BE, 'P.add("diag"', beFn), bePlan = lineOf(BE, 'P.add("plan"', beFn);
const beClean = lineOf(BE, 'diag = cleanDiag(r.v.data', beFn), bePriced = lineOf(BE, 'costs = picks.map((p) => priced(p, S.f))', beFn);
for (const [a, b] of [[feTry, feEnd], [beFn, bePriced]]) if (b - a + 1 > 33) console.warn(`⚠ 代码块 ${b - a + 1} 行，超过 33 行`);

const slides = {
  title: titleSlide(Q),
  folder: folderPage({ root: ROOT, open: ['src/pages/diagnosis'] }),
  code: codePage({
    root: ROOT, title: '一份诊断报告怎么生成：前端 → 后端 → 模型 → 公式',
    chain: [
      { t: '答完第 8 题', sub: '自动开始生成报告' },
      { t: 'generate()', sub: 'streamTask() · SSE 流式', pane: 0, lines: [feStream] },
      { t: 'server/api.mjs', sub: 'POST /api/ai/task/diagnosis.report', g: 'be' },
      { t: 'SAIG qwen4-max', sub: '现状 ∥ 选型 → 3 个方案并行', pane: 1, lines: [beDiag, bePlan] },
      { t: 'engine.js 公式', sub: 'priced()：人天 × 单价', pane: 1, lines: [bePriced], g: 'core' },
      { t: '分节推回页面', sub: 'plan → 方案卡先出价格', pane: 0, lines: [fePlan, feReport] }
    ],
    panes: [
      { file: FE, from: feTry, to: feEnd, label: '前端 generate()', sub: '先查后端状态，再流式请求 diagnosis.report，按事件分节更新', marks: [feStatus, feStream, fePlan, feReport] },
      { file: BE, from: beFn, to: bePriced, label: '后端 reportStream()', sub: '现状与选型并行调模型 → 原话核对、红线改写 → 公式计价', marks: [beDiag, bePlan, beClean, bePriced] }
    ],
    note: '前端不直连模型：页面只请求自己的后端 /api/ai/task/…，SAIG 密钥只在服务端环境变量'
  }),
  git: gitPage({ root: ROOT, repoUrl: REPO }),
  highlight: listSlide({
    kicker: '6 · 突出亮点', title: '20 分钟出报告背后的设计', mascot: 'tt-starhug',
    items: [
      ['问题逐字流出', '模型边写边显示，先复述上一句的细节再往下问；右侧画像每轮由模型抽取', '流式'],
      ['报告分节点亮', '六步时间线：现状 ∥ 选型 → 3 个方案并行细化，方案卡先出名字和价格', 'SSE'],
      ['价格每格可复算', '公式表 9 行：人天 × 1,000–1,500 元/人天；模型只判定复杂度，不报价', '公式'],
      ['原话核对 · 红线兜底', '引用的原话服务端逐字核对；收益数字逐字段扫描改写，下载前再扫一遍', '红线']
    ],
    foot: '动效：问题打字流、时间线点亮、价格数字滚动、红线自检扫描光带'
  }),
  ai: listSlide({
    kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'tt-hello',
    items: [
      ['大模型 · SAIG qwen4-max', '主持访谈（现场写问题）、每轮抽取企业画像、写现状诊断和 3 个方案；只在服务端调用，密钥只在服务端环境变量', '模型'],
      ['价格与红线 · 规则引擎', '人天和价格由 engine.js 公式计算，模型不报价；收益数字由服务端规则扫描改写', '确定性'],
      ['配音 · 豆包语音合成 3.0', '本视频旁白：火山引擎豆包语音「团子 3.0」音色', '语音'],
      ['技术来源', 'React 19、Vite 6、lucide-react、qrcode；Node 内置 http；Playwright-core 录屏；AVFoundation 合成', '开源'],
      ['AI 辅助开发声明', '代码、文档与本视频脚本在 Claude Code（Anthropic）辅助下完成，由团队审阅', '声明']
    ],
    foot: '文中企业（康邻大药房与 3 家样例企业）全部虚构 · 不承诺收益数字 · 仓库 ' + REPO.replace('https://', '')
  })
};
const st = await openStudio({ base: app.base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: `SPU 社区 · 第 ${NO} 题` });

// 旁白排队：pend = 还没播完的句数；agenda = 等模型时轮流讲的句子（安静了才讲下一句，模型好了就停）
let pend = 0;
const said = new Set();
const say = (line) => { said.add(line); pend++; const p = st.say(line); p.then(() => { pend--; }); return p; };
const agenda = [];
async function talkUntil(p) {
  let done = false;
  p.then(() => { done = true; }, () => { done = true; });
  while (!done) {
    if (pend === 0 && agenda.length && !done) { const it = agenda.shift(); const l = typeof it === 'function' ? await it() : it; if (l && !done && !said.has(l)) say(l); }
    await sleep(120);
  }
  return p;
}
async function quietFor(ms) { const t = Date.now(); while (pend > 0 && Date.now() - t < ms) await sleep(100); }
// 动态讲稿（真实用时、真实价格）：现场合成，合成期间 agenda 里有备用句就先讲；返回时这句已经讲完
async function sayLive(line) {
  await talkUntil(tts.prepare([line]));
  await say(line);
}

let ok = false;
try {
  await st.start();
  st.load('b', '/?reset=diagnosis#diagnosis'); // 演示页在后台先装
  await introSections(st, { title: [N.p1, N.p2], focus: [['fe', N.f1], ['be', N.f2], ['core', N.f3], ['db', N.f4], ['start', N.f5]] });
  if (!DRY) st.load('c', g.ghUrl).then(() => st.fit('c', true));

  // ── 3 前后端代码 ──
  await st.chapter('3 · 前后端代码：一份报告怎么生成');
  const code = await st.scene('a', '/__video/code.html');
  await sleep(400);
  const step = (i) => code.evaluate((x) => window.step(x), i);
  await step(0); await sleep(500);
  const sc1 = st.say(N.c1); await step(1); await sleep(2200); await step(2); await sc1;
  const sc2 = st.say(N.c2); await step(3); await sleep(2200); await step(4); await sc2;
  const sc3 = st.say(N.c3); await step(5); await sleep(1800); await st.ring(code.locator('#note')); await sc3;
  await st.unring();

  await gitSection(st, { g, lines: N, must });

  // ── 5 完整演示 ──
  await st.chapter('5 · 完整演示：现场访谈一家虚构药店');
  const demo = await st.frameOf('b');
  await demo.locator('.dg-current[data-topic="base"]').waitFor({ timeout: 30000 });
  await st.fit('b', true);
  await st.show('b');
  const guideLoad = st.load('c', '/guide.html'); // 「说明完整」用的导航页在第三块幕布后台先开
  const pill = demo.locator('.ai-pill.on').first();
  soft(/SAIG · qwen4-max/.test(await pill.innerText()), '页面顶栏显示后端已接 SAIG · qwen4-max');
  soft((await demo.getByTestId('qcount').innerText()).trim() === `第 1 / ${MAIN_COUNT} 题`, `访谈从第 1 / ${MAIN_COUNT} 题开始`);
  const sm1 = say(N.m1);
  await st.ring(pill); await sleep(2600); await st.unring();
  const name = demo.getByLabel('公司名称（选填）'), ta = demo.getByLabel('用自己的话回答'), submit = demo.locator('.dg-foot button[type=submit]');
  await sm1;
  st.score('20 分钟内出报告', 30);
  say(N.r1a);
  await st.type(name, ANS.base.name, { delay: 60 });
  await st.ring(demo.locator('.dg-clock'));
  await st.type(ta, ANS.base.text, { delay: 24 });
  await st.unring();
  await st.click(submit);
  const ms0 = await demo.locator('.dg-clock').getAttribute('data-ms');
  soft(ms0 !== null && +ms0 > 0, `开始作答后计时：${(await demo.locator('.dg-clock').innerText()).trim()}`);

  // 逐题：等模型出下一题（期间讲解不断），按主题作答；第 8 题之后自动生成报告
  const nextReady = (answered) => demo.waitForFunction((k) => {
    if (document.querySelector('.dg-gen, .dg-report')) return { gen: true };
    const c = document.querySelector('.dg-current[data-topic]'), q = document.querySelector('[data-testid=qcount]');
    if (!c || !q || +q.dataset.asked !== k) return false;
    return { topic: c.dataset.topic, kind: c.dataset.kind, src: (c.querySelector('.dg-src') || {}).textContent || '', ask: (c.querySelector('[data-testid=ask]') || {}).textContent || '' };
  }, answered, { timeout: 150000, polling: 150 }).then((h) => h.jsonValue());
  const asked = [{ topic: 'base', kind: 'main', src: '', ask: '' }];
  const ringNotes = async () => { await st.ring(demo.locator('.dg-notes')); setTimeout(() => st.unring().catch(() => {}), 7000); return N.r1d; };
  const PLAN = { 2: [N.r1b], 3: [N.r1c], 4: [ringNotes] };
  const ON_SHOW = { guard: N.r1f, first: N.r1h };
  agenda.push(N.b1, N.b4, N.b5, N.b2, N.b3);
  for (;;) {
    const k = asked.length;
    if (PLAN[k + 1]) agenda.unshift(...PLAN[k + 1]);
    const r = await talkUntil(nextReady(k));
    if (r.gen) break;
    asked.push(r);
    soft(asked.length <= MAX_TOTAL, `第 ${asked.length} 问（≤${MAX_TOTAL}）：${r.topic}${r.kind === 'clarify' ? ' · 追问' : ''} · ${r.src.trim()}`);
    if (asked.length === 4) soft(/SAIG 每轮抽取/.test(await demo.locator('.dg-notes').innerText()), '右侧诊断画像由 SAIG 每轮抽取');
    if (ON_SHOW[r.topic] && r.kind === 'main') { await quietFor(800); say(ON_SHOW[r.topic]); }
    const a = ANS[r.topic];
    await st.type(ta, a.text, { delay: 12 });
    if (r.topic === 'first' && r.kind === 'main') {
      soft(/生成报告/.test(await submit.innerText()), '最后一题的按钮是「生成报告」');
      await st.click(submit);
    } else {
      await ta.press('Enter'); // 页面提示「Enter 发送」
      await sleep(300);
    }
  }
  const nQ = asked.length;
  const mains = asked.filter((x) => x.kind === 'main').map((x) => x.topic);
  soft(nQ <= MAX_TOTAL && mains.length === MAIN_COUNT && new Set(mains).size === MAIN_COUNT, `访谈共 ${nQ} 问：${MAIN_COUNT} 个主题各一次${nQ > MAIN_COUNT ? `，含 ${nQ - MAIN_COUNT} 次追问` : ''}，不超过 ${MAX_TOTAL} 问`);
  soft(asked.slice(1).every((x) => /SAIG/.test(x.src)), `第 2–${nQ} 问都由 SAIG 现场写（问题旁的紫色徽标）`);

  // 报告分节生成：六步时间线 → 方案卡先出价格（公式）→ 细化 → 红线扫描
  await st.chapter('5 · 完整演示：SAIG 分节生成报告');
  say(N['r2a' + nQ]);
  agenda.length = 0;
  agenda.push(N.r2e);
  await talkUntil(demo.locator('.dg-gen').waitFor({ timeout: 60000 }));
  soft((await demo.getByTestId('gen-steps').locator('li').count()) === 6 && /红线扫描$/.test((await demo.getByTestId('gen-steps').locator('li').last().innerText()).trim()), '报告生成时间线 6 步，最后一步是红线扫描');
  await st.zoom({ x: 860, y: 225, w: 785, h: 660 });
  await talkUntil(demo.locator('.dg-gcard.in').first().waitFor({ timeout: 150000 }));
  const gtotal = demo.locator('.dg-gtotal');
  await gtotal.waitFor({ timeout: 10000 }).catch(() => {});
  const gDays = String(await gtotal.locator('b').first().innerText({ timeout: 3000 }).catch(() => '')).trim().split('–').map(Number);
  if (gDays.length === 1) gDays.push(gDays[0]);
  const gPrice = [gDays[0] * RATE[0], gDays[1] * RATE[1]];
  const gPriceText = '¥' + gPrice[0].toLocaleString('en-US') + '–¥' + gPrice[1].toLocaleString('en-US');
  await demo.waitForFunction((t) => document.querySelector('.dg-gtotal')?.textContent.replace(/\s/g, '').includes(t), gPriceText, { timeout: 8000 }).catch(() => {}); // 等数字滚动结束
  const gOk = soft(/价格由公式计算，模型不报价/.test(await gtotal.innerText()) && gDays.every((x) => x > 0), `方案卡先出价格：三项合计 ${range(gDays)} 人天 × ${RATE.map((x) => x.toLocaleString('en-US')).join('–')} 元/人天 = ${gPriceText}`);
  st.score('价格区间有依据', 15);
  await st.ring(gtotal);
  const lineGen = !gOk ? N.r2bF : `{评分点三，方案卡先出价格：三项合计 ${range(gDays)} 人天 × ${RATE.map((x) => x.toLocaleString('en-US')).join('–')} 元/人天 = ${gPriceText}。|三张方案卡先出价格：三项合计 ${numSay(gDays[0])} 到 ${numSay(gDays[1])} 人天，乘每人天 1000 到 1500 元，得 ${cnInt(gPrice[0])} 到 ${cnInt(gPrice[1])} 元。}模型不报价，数字由公式算。`;
  agenda.length = 0;
  if (gOk) await sayLive(lineGen); else await say(lineGen); // 等这句讲完（报告还在后台生成）
  await st.unring();
  const stillDetailing = async () => ((await demo.locator('.dg-gcard.ok').count()) < 3 ? N.r2c : null);
  agenda.push(stillDetailing, N.r2d, N.r2e);
  await talkUntil(demo.locator('.dg-report:not(.dg-gen)').waitFor({ timeout: 240000 }));
  let src = await demo.getByTestId('report-src').getAttribute('data-src');
  if (src !== 'ai') { // 模型偶发失败：页面先给规则版本；只重试一次
    console.warn('报告降级：' + (await demo.getByTestId('report-src').innerText()) + '，用 SAIG 重新生成一次');
    await st.unzoom(600);
    await st.click(demo.getByRole('button', { name: '用 SAIG 重新生成' }));
    await demo.locator('.dg-gen').waitFor({ timeout: 20000 });
    agenda.push(N.r2c, N.r2d);
    await talkUntil(demo.locator('.dg-report:not(.dg-gen)').waitFor({ timeout: 240000 }));
    src = await demo.getByTestId('report-src').getAttribute('data-src');
  }
  must(src === 'ai', `报告由 SAIG 现场生成（${(await demo.getByTestId('report-src').innerText()).replace(/\s+/g, ' ').trim()}）`);
  agenda.length = 0;
  await st.unring();
  await st.unzoom(700);

  // 评分点一：出报告用时
  const clock = demo.locator('.dg-clock');
  const ms = Number(await clock.getAttribute('data-ms'));
  const clockText = (await clock.innerText()).replace(/\s+/g, ' ').trim();
  const sess = await demo.evaluate(() => JSON.parse(localStorage.getItem('spu-diagnosis-session')));
  const r = sess.report;
  const S = prepare({ turns: sess.turns, profile: sess.profile || {} }, { fail: (m) => { throw new Error(m); } }); // 与服务端出报告时同一份输入整理
  const clockOk = soft(ms > 0 && ms < 20 * 60000 && clockText.includes('出报告用时 ' + fmtDuration(ms) + ' · 标准 ≤20 分钟 ✓'), `20 分钟内出报告：${clockText}（data-ms=${ms}）`);
  soft(sess.turns.length === nQ && r.meta.engine === 'ai' && r.meta.questions === nQ, `本机 localStorage「spu-diagnosis-session」存着这次访谈 ${nQ} 问和报告`);
  const secs = Math.round(ms / 1000), mm = Math.floor(secs / 60), ss = secs % 60;
  const lineClock = `报告出来了：访谈 ${nQ} 问，出报告用时 ${mm} 分 ${ss} 秒，标准是 20 分钟以内。`;
  st.score('20 分钟内出报告', 30);
  await st.ring(clock);
  if (clockOk) await sayLive(lineClock); else await say(N.r3aF);
  const s3 = Promise.resolve();
  await st.ring(demo.getByTestId('status').locator('q').first());
  // 原话核对：现状诊断里引用的每一句都出自刚才的回答
  const corpus = [...Object.values(ANS), ...Object.values(S.answers)].map((a) => (a.name || '') + a.text).join('\n').replace(/\s/g, '');
  const quotes = r.diag.items.map((x) => x.quote).filter(Boolean);
  soft(r.diag.items.length >= 6 && quotes.length >= 3 && quotes.every((q) => q.split(/…+/).every((part) => corpus.includes(part.replace(/\s/g, '')))), `现状诊断 ${r.diag.items.length} 条，引用 ${quotes.length} 句原话，逐句出自刚才的回答`);
  await s3;
  await st.unring();

  // 评分点二：3 个智能体建议
  const tab = (t) => demo.locator('.dg-tabbar .seg button', { hasText: t });
  await st.chapter('5 · 完整演示：报告四个分页');
  await st.click(tab('智能体建议'));
  st.score('建议具体可落地', 35);
  const s4 = say(N.r4a);
  const sugs = demo.locator('.dg-sug');
  soft((await sugs.count()) === 3 && r.sugs.length === 3, '恰好 3 个落地智能体建议');
  const FIELDS = ['解决环节', '谁在用', '为什么推荐它', '做什么', '输入', '输出', '接哪些系统', '人工复核点', '第一周试点怎么做', '按周推进', '验收指标（过程指标）', '风险与前提'];
  await st.ring(demo.locator('.dg-facts'));
  for (let i = 0; i < 3; i++) {
    if (i) await st.click(sugs.nth(i), { pause: 200 });
    const s = r.sugs[i];
    const small = (await sugs.nth(i).locator('small').innerText()).trim();
    const d = await demo.getByTestId('agent-detail').innerText();
    soft(small === `${range(s.weeks)} 周 · ${yuanRange(s.price)}`, `建议${'①②③'[i]}「${s.name}」：工期 ${range(s.weeks)} 周、价格区间 ${yuanRange(s.price)}`);
    soft(FIELDS.every((w) => d.includes(w)) && (await demo.locator('.dg-why q').count()) > 0 && (await demo.locator('.dg-w1 li').count()) >= 2 && (await demo.locator('.dg-metrics li').count()) === 3 && !redHits(d).length,
      `建议${'①②③'[i]}写全 ${FIELDS.length} 个栏目、推荐理由引原话、第一周 ${await demo.locator('.dg-w1 li').count()} 个动作、3 条过程验收指标、无收益数字`);
    if (!i) await sleep(400);
  }
  await st.unring();
  const iPh = r.sugs.findIndex((s) => /药师/.test(s.review));
  soft(iPh >= 0, `药师审核写进了建议${'①②③'[iPh]}的人工复核点`);
  await s4;
  await st.click(sugs.nth(Math.max(iPh, 0)), { pause: 200 });
  const s4b = say(N.r4b);
  await demo.locator('.dg-body').evaluate((b) => {
    const w = b.querySelector('.dg-block.warn');
    b.scrollTo({ top: b.scrollTop + w.getBoundingClientRect().top - b.getBoundingClientRect().top - 12, behavior: 'smooth' });
  });
  await sleep(900);
  await st.ring(demo.locator('.dg-block.warn'));
  await sleep(1200);
  await st.ring(demo.locator('.dg-w1'));
  await sleep(1500);
  await st.ring(demo.locator('.dg-metrics'));
  await s4b;
  await st.unring();

  // 评分点三：价格区间有依据（页面公式表 = 本脚本用 engine.js 重算的结果）
  await st.click(tab('工期与价格'));
  st.score('价格区间有依据', 15);
  const s5 = say(N.r5);
  await st.zoom({ x: 870, y: 326, w: 765, h: 500 }, { ms: 900 });
  for (const s of r.sugs) {
    const k = costOf(TEMPLATES.find((t) => t.id === s.id), S.f, s.cx ? { uses: s.srcs, sys: s.sys, cx: s.cx } : {});
    soft(same(k.days, s.days) && same(k.price, s.price) && same(k.weeks, s.weeks) && same(k.rows.map((x) => [x.k, x.lo, x.hi]), s.rows.map((x) => [x.k, x.lo, x.hi])),
      `「${s.name}」${range(s.days)} 人天 → ${yuanRange(s.price)}：与 engine.js 公式重算一致（复杂度 ${s.cx?.level || '标准'}，模型判定）`);
  }
  const T = totals(S.f, r.sugs);
  const sugSum = [0, 1].map((j) => r.sugs.reduce((a, s) => a + s.price[j], 0));
  soft(same(T.days, r.days) && same(T.price, r.price) && same(r.price, [r.days[0] * RATE[0], r.days[1] * RATE[1]]) && same(sugSum, gPrice), `合计 ${range(r.days)} 人天 × ${RATE.join('–')} = ${yuanRange(r.price)}，与公式重算一致；三项价格之和 = 生成时方案卡上的 ${gPriceText}`);
  const table = await demo.getByTestId('formula').evaluate((t) => [...t.querySelectorAll('tbody tr')].map((tr) => ({ k: tr.dataset.row, cells: [...tr.querySelectorAll('td[data-lo]')].map((td) => [+td.dataset.lo, +td.dataset.hi]) })));
  const parts = table.filter((x) => !['小计', '价格区间', '工期', 'common'].includes(x.k));
  const sub = table.find((x) => x.k === '小计').cells, price = table.find((x) => x.k === '价格区间').cells;
  soft(parts.length === 9 && [0, 1, 2].every((c) => same(sub[c], [0, 1].map((j) => parts.reduce((s2, x) => s2 + x.cells[c][j], 0))) && same(price[c], [sub[c][0] * RATE[0], sub[c][1] * RATE[1]])) && same(price[3], r.price),
    '页面公式表 9 行逐格复算：每项小计 = 各行相加，价格 = 小计 × 单价，合计一致');
  const eq = demo.getByTestId('equation');
  await demo.waitForFunction((t) => document.querySelector('[data-testid=equation]').textContent.replace(/\s/g, '').includes(t), '¥' + r.price[0].toLocaleString('en-US') + '–¥' + r.price[1].toLocaleString('en-US'), { timeout: 8000 }).catch(() => {});
  soft(same([+(await eq.getAttribute('data-lo')), +(await eq.getAttribute('data-hi'))], r.price), `公式行：合计 ${range(r.days)} 人天 × 单价 = ${yuanRange(r.price)}`);
  await st.ring(demo.getByTestId('formula').locator('tr.cx'));
  await sleep(2400);
  await st.ring(eq);
  await s5;
  await st.unring();

  // 红线：不承诺收益数字
  await st.unzoom(600);
  await st.click(tab('运行成本与自检'));
  const red = demo.getByTestId('redline');
  await red.waitFor();
  await st.zoom({ x: 870, y: 326, w: 765, h: 300 }, { ms: 800 });
  const redText = await red.innerText();
  const full = await demo.locator('.dg-print > div').evaluate((e) => e.textContent);
  const redOk = soft(/红线自检：未出现收益承诺 ✓/.test(redText) && /已改写为「待试点验证」/.test(redText), '红线自检：未出现收益承诺 ✓；访谈原话里的效益期望数字已改写为「待试点验证」');
  const fullOk = soft(!redHits(full).length && !/ROI|200%|50%/.test(full) && full.includes('建议不构成收益承诺'), `报告全文 ${full.length} 字：独立正则扫描无收益承诺，不含「ROI」「200%」「50%」，带免责声明`);
  await st.ring(red);
  await say(redOk && fullOk ? N.r6 : N.r6F);
  await st.unring();
  await st.unzoom(600);

  // 报告可下载：真实下载事件 → 文件内容核对 → 打开下载的文件
  const s7 = say(N.r7);
  await st.click(demo.locator('.dg-tabbar button', { hasText: '下载' }).last());
  const dlBtn = demo.getByRole('button', { name: '下载 HTML 报告', exact: true });
  await dlBtn.waitFor();
  const dlWait = st.page.waitForEvent('download', { timeout: 20000 });
  await st.click(dlBtn);
  const dl = await dlWait;
  const file = path.join(WORK, 'report.html');
  await dl.saveAs(file);
  const html = fs.readFileSync(file, 'utf8');
  soft(dl.suggestedFilename() === `AI诊断报告-${ANS.base.name}.html` && html.length > 5000 && /^<!doctype html>/i.test(html.trim()) && html.includes(ANS.base.name) && html.includes('由 SAIG qwen4-max 生成；价格按公式计算') && r.sugs.every((s) => html.includes(s.name)) && !redHits(htmlText(html)).length,
    `下载「${dl.suggestedFilename()}」：${Math.round(html.length / 1024)} KB 的 HTML，含企业名、3 个方案、生成方式，无收益承诺`);
  await sleep(600);
  await st.click(demo.getByRole('button', { name: '关闭', exact: true }));
  slides.report = html; // 下载的文件原样挂到同源地址上打开（file:// 不能在 iframe 里打开）
  const rep = await st.scene('a', '/__video/report.html', { fit: true });
  await sleep(1200);
  await rep.evaluate(() => window.scrollBy({ top: 520, behavior: 'smooth' }));
  await s7;

  // 评分点四：说明完整（导航页 → 本题交付物 → 说明文档的评分对照表）
  await guideLoad;
  const gd = await st.frameOf('c');
  await gd.locator('[data-task="31"]').waitFor({ timeout: 20000 });
  await st.fit('c', true);
  await st.show('c');
  st.score('说明完整', 20);
  const s8 = say(N.r8);
  await st.click(gd.locator('[data-task="31"]'));
  const deliv = gd.locator('.deliv');
  await deliv.waitFor();
  const dText = await deliv.innerText();
  soft(SAMPLES.every((n) => dText.includes('样例报告 · ' + n)) && dText.includes('说明文档'), '导航页第 31 题交付物：诊断智能体、3 份样例报告、说明文档');
  await st.ring(deliv);
  await sleep(1500);
  await st.unring();
  await st.click(gd.locator('.deliv [data-doc="docs/31/说明.md"]'));
  const h4 = gd.locator('#modalB h2', { hasText: '验收标准逐条对照' });
  await h4.waitFor({ timeout: 10000 });
  await h4.evaluate((e) => e.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  await sleep(1000);
  const critTable = gd.locator('#modalB table').filter({ hasText: '怎么满足' }).first();
  const critText = await critTable.innerText();
  soft(Q.criteria.every(([c, pts]) => critText.includes(c) && critText.includes(String(pts))) && critText.includes('不承诺收益数字'), `说明.md 第四节逐条对照 ${Q.criteria.length} 项评分标准和红线`);
  await st.ring(critTable);
  await s8;
  await st.unring();
  await st.hideCursor();

  await listSection(st, '6 · 突出亮点', 'highlight', [N.h1]);
  await listSection(st, '7 · AI 使用与引用', 'ai', [N.ai1, N.ai2]);
  await sleep(800);
  await st.stop();
  if (st.errors.length) console.warn('⚠ 页面报错 ' + st.errors.length + ' 条：' + st.errors.slice(0, 3).join(' | '));
  else soft(true, '录制全程页面无脚本报错');
  console.log(degraded.length ? `⚠ 降级 ${degraded.length} 项：\n  - ` + degraded.join('\n  - ') : '无降级项');
  ok = true;
} finally {
  if (!ok && degraded.length) console.warn('⚠ 已降级：' + degraded.join(' | '));
  if (!ok) { await st.page.screenshot({ path: path.join(WORK, 'fail.png') }).catch(() => {}); console.error('录制中止，现场截图：' + path.join(WORK, 'fail.png')); }
  await st.stop().catch(() => {}); await st.close(); app.close();
}
finish({ st, no: NO, OUT, WORK, checks, tts, title: Q.title });
