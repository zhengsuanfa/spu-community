// 第 34 题演示视频（评委评分表 7 段，4 分钟内）：助残机器人咖啡厅远程上岗排班
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整演示（四个评分点逐个演示）→ 6 突出亮点 → 7 AI 使用与引用
//   node scripts/video/q34.mjs          正式录制（本地 HEAD 必须等于 GitHub 上同名分支的最新提交），输出 提交视频/SAIG-34-演示视频.mp4
//   node scripts/video/q34.mjs --dry    试录：跳过 GitHub 页面，输出 提交视频/预览/SAIG-34-演示视频-试录.mp4，不写讲稿
// 真实生产服务端（node server/index.mjs）+ 真实 SAIG 模型（qwen4-max）+ 真实 Chrome 点击；页面自己的火山语音朗读一并放进音轨。
// 讲到的每个数字都在录制时核对：排班数字先用页面同一份 logic.js 在 Node 里算出预期，再对照页面 #cf-json 和独立重算；
// 计时结算的秒数和金额从页面真实的计时分段（localStorage）现算，旁白现合成。不一致就中止，不出片。
// 20 位员工（员工 01–20）全部虚构；旁白一律称「伙伴」「员工 + 编号昵称」。
import fs from 'node:fs';
import path from 'node:path';
import { openStudio, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { TASKS, DRY, REPO, paths, makeMust, lineOf, gitState, gitLines, startApp, introSections, gitSection, listSection, appSpeech, finish } from './spu.mjs';
import * as L from '../../src/pages/coffee/logic.js';
import * as D from '../../src/pages/coffee/data.js';

const NO = '34', Q = TASKS[NO];
const { WORK, OUT, TTS_DIR } = paths(NO);
const { checks, must } = makeMust();
// 次要核对（口播里的某个数字、次要状态）：不通过只警告、记下来，旁白改用不含该数字的备用说法；主流程失败才中止
const degraded = [];
const soft = (cond, label) => { if (cond) { must(true, label); return true; } console.warn('⚠ 降级：' + label); degraded.push(label); return false; };
const CRIT = Object.fromEntries(Q.criteria.map(([t, p], i) => [['sched', 'pay', 'a11y', 'doc'][i], [t, p]]));
const g = gitState();
if (!DRY) must(g.synced, `本地最新提交 ${g.short} = GitHub 远端 ${g.branch} 的最新提交（git ls-remote）`);

/* ───────── 录制前核对：用页面同一份排班代码算出预期数字（旁白里的数字都来自这里，录制时再对照页面） ───────── */
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const ME = D.ME;
const SAY = '我周二、周四下午两点到五点可以，周三下午两点到六点也行，周六上午也可以，每周最多 10 小时';
const SAY_HOURS = [[], [14, 15, 16], [14, 15, 16, 17], [14, 15, 16], [], [10, 11], []]; // 这句话应整理成的时段（scripts/check-34.mjs 同样断言）
const SAY_MAX = 10;
const P0 = L.schedule(L.mergeAvail({}));
const V0 = L.verify(P0, L.mergeAvail({}));
const OVER1 = { [ME]: { hours: SAY_HOURS, max: SAY_MAX } };
const P1 = L.schedule(L.mergeAvail(OVER1), P0, { focus: ME });
const V1 = L.verify(P1, L.mergeAvail(OVER1));
const ADJ = L.adjustSummary(P0, P1, ME);
const hoursOf = (p, id) => p.assign.filter((a) => a.id === id).reduce((t, a) => t + L.slotHours(a.s), 0);
const E = { staff: D.EMPLOYEES.length, n0: P0.assign.length, need: V0.need, gaps0: V0.gaps.length, n1: P1.assign.length, gaps1: V1.gaps.length, moved: ADJ.people.length, h0: hoursOf(P0, ME), h1: hoursOf(P1, ME) };
const sayStaff = soft(E.staff === 20 && D.EMPLOYEES.every((e, i) => e.id === String(i + 1).padStart(2, '0')), '数据里是 20 位虚构伙伴：员工 01–20');
soft(L.CHECKS.length === 5, `核验函数检查 ${L.CHECKS.length} 条硬约束：${L.CHECKS.map((c) => c[1]).join('、')}`);
let sayN0 = soft(V0.ok && V0.inside === E.n0 && E.gaps0 === 1, `默认数据：需求 ${E.need} 个岗位，排出 ${E.n0} 个班次全部在本人可用时段内，缺口 ${E.gaps0} 个`);
let sayN1 = soft(V1.ok && E.gaps1 === 0 && E.n1 === E.need, `07 用一句话改时段后预期：${E.n1} 个班次全部合规，缺口 ${E.gaps0} → ${E.gaps1}，${E.moved} 位伙伴的班次有调整，07 本周 ${E.h0} → ${E.h1} 小时`);
soft(L.yuan(10) === '0.07' && D.RATE === 24, '计薪规则：有效秒数 × 24 元 ÷ 3600，最后一步四舍五入到分（例：10 秒 → 0.07 元）');
const pkg = JSON.parse(read('package.json'));
soft(pkg.scripts.start === 'node server/index.mjs' && /vite build/.test(pkg.scripts.build), '启动文件：npm run build 之后 npm start = node server/index.mjs');
soft(/localStorage\.setItem\("spu-" \+ key/.test(read('src/ui.jsx')), '数据存储：浏览器 localStorage，键统一加 spu- 前缀（src/ui.jsx useStored）');
const serverSrc = fs.readdirSync(path.join(ROOT, 'server'), { recursive: true }).filter((f) => /\.m?js$/.test(f)).map((f) => read(path.join('server', f))).join('\n');
soft(!/writeFile|appendFile|createWriteStream/.test(serverSrc), '服务端不落盘：server/ 里没有任何写文件的调用');
const srcText = fs.readdirSync(path.join(ROOT, 'src'), { recursive: true }).filter((f) => /\.(js|jsx)$/.test(f)).map((f) => read(path.join('src', f))).join('\n');
soft(!/SAIG_API_KEY|Authorization|Bearer /.test(srcText) && /new URL\("\.\/api\/ai\/", document\.baseURI\)/.test(read('src/ai.js')), '前端不持有模型密钥：src/ 只请求本机后端 /api/ai/');
soft(/^\^?19\./.test(pkg.dependencies.react) && /^\^?6\./.test(pkg.devDependencies.vite) && pkg.dependencies['lucide-react'] && pkg.dependencies.qrcode, `技术来源：React ${pkg.dependencies.react}、Vite ${pkg.devDependencies.vite}、lucide-react、qrcode`);
const DOCS = ['public/docs/34/说明.md', 'public/docs/34/20位员工设定.md', 'public/docs/34/排班结果.md', 'public/docs/34/guide.json', 'scripts/check-34.mjs'];
soft(DOCS.every((f) => fs.existsSync(path.join(ROOT, f))), '交付物：说明文档、20 位员工设定、排班结果、导航页演示步骤、端到端验收脚本都在');
const beSrc = read('server/tasks/coffee.mjs');
soft(['logic.js', 'assist.js', 'data.js'].every((f) => beSrc.includes(`from "../../src/pages/coffee/${f}"`)) && ['Schedule.jsx', 'Training.jsx', 'Workbench.jsx'].every((f) => fs.existsSync(path.join(ROOT, 'src/pages/coffee', f))), '共享核心：服务端 tasks/coffee.mjs 直接加载 src/pages/coffee 的 logic.js、assist.js、data.js；排班、培训、计时界面在 coffee 目录');
soft(/const parsed = normalizeAvail\(r\.data\)/.test(beSrc) && /const intent = normalizeIntent\(r\.data, text\)/.test(beSrc), '服务端校验模型输出：时段按营业时间校验（normalizeAvail），口令只能落在动作表（normalizeIntent）');
const doc34 = read('public/docs/34/说明.md');
soft(['## 3. 验收标准逐条对应', '## 6. 排班算法与保证', '**算例**', '怎么用 VoiceOver 测', '## 8. 红线', '## 9. 自动测试'].every((k) => doc34.includes(k)), '说明.md 写了：验收标准逐条对应、排班算法与保证、计时算例、读屏（VoiceOver）测法、红线、自动测试');

/* ───────── 讲稿：{显示|读法}，字幕显示前半，配音读后半 ───────── */
const N = {
  ...gitLines(g),
  p1: '这是数命 SPU 社区，第 34 题：助残机器人咖啡厅远程上岗排班。',
  p2: '伙伴在家远程操控机器人上岗：按本人时段排班、培训打卡、计时结算，支持读屏、大字和语音。',
  f1: '前端：本题页面 {coffee.jsx|coffee 点 jsx} 和 coffee 目录下的各个界面。',
  f2: '后端：{api.mjs|api 点 mjs} 分发接口，{tasks/coffee.mjs|coffee 点 mjs} 写本题的模型任务。',
  f3: '共享核心 {logic.js|logic 点 js}：排班、核验和计时结算，浏览器和服务端共用。',
  f4: '没有数据库：数据存在浏览器 {localStorage|local storage}，服务端不落盘。',
  f5: '启动：{npm run build|npm run build} 后 {npm start|npm start}。',
  c1: '前端关键函数 {run()|run}：标准口令本机直达，其他说法交给 SAIG 理解。',
  c2: '请求只发到自己的后端，{coffee.mjs|coffee 点 mjs} 在服务端调用 {qwen4-max|千问 4 max}，结果必须落在固定动作表里。',
  c3: '前端不持有密钥；计时以说话那一刻为准。',
  r1a: `评分点一，排班满足每人时段。${E.staff} 位虚构伙伴，${E.n0} 个班次，五条硬约束独立核验，全部在本人时段内。`,
  r1aB: '评分点一，排班满足每人时段。每个班次都由五条硬约束独立核验。',
  r1aNote: '说明由 SAIG 撰写，数字已核对。',
  r1b: '员工 07 星河用一句话改时段：',
  r1c: 'SAIG 把这句话整理成结构化时段，服务端再按营业时间校验。',
  r1d: '读回给本人核对：绿色新增、红色斜纹去掉，确认前数据不变。',
  r1e: `确认后重新排班：${E.n1} 个班次仍全部合规，缺口 ${E.gaps0} 变 ${E.gaps1}，只调整 ${E.moved} 位伙伴。`,
  r1eB: '确认后重新排班：新的班次仍全部在本人时段内，只调整受影响的伙伴。',
  r2a: '评分点二，计时结算。必修课没完成，开始上岗带锁，读屏说明还差哪两门。',
  r2b: '每门课一道小题：答错温和提示、不打卡，答对才打卡记时间。',
  r2c: '两门必修完成，解锁上岗。',
  r2d: '开始上岗，计时按时间戳分段保存。',
  r2e: '暂停期间不计工时，',
  r2f: '继续后接着算。',
  r2g: '结束上岗，结算框列出每一段和暂停。',
  r2hB: '暂停不计；有效秒数乘 24 元、除以 3600，最后四舍五入到分。',
  r3a: '评分点三，读屏和语音。大字模式、高对比一键切换，设置会记住。',
  r3b: '打开火山语音朗读。',
  r3c: '录屏电脑没有麦克风，用输入口令演示，和语音识别同一条路：',
  r3d: '再用自己的话说一句，交给 SAIG 理解：',
  r3e: '播报条显示原话、动作和模型用时，读屏同步播报；暂停以说话那一刻为准。',
  r4: '评分点四，说明完整。导航页列出全部交付物，说明文档逐条对应验收标准，写清算法、计时算例、读屏测法和红线。',
  h1: '亮点：排班、核验、计时金额都由确定性代码完成，模型只负责听懂和说清楚。',
  ai1: 'AI 使用声明：大模型是 SAIG 的 {qwen4-max|千问 4 max}，只在服务端调用；旁白用豆包语音合成 3.0，页面朗读用火山 {Seed-TTS|seed TTS} 3.0。',
  ai2: '代码、文档和视频脚本由 Claude Code 辅助完成，团队审阅。20 位员工全部虚构，谢谢评委。'
};
const env = readEnv();
const tts = createTTS({ cacheDir: TTS_DIR, env });
must(tts.provider === 'doubao' && tts.api === 'seed3' && /tuanzi/.test(tts.voice), `旁白：豆包语音合成 3.0（${tts.voice}）`);
await tts.prepare(Object.values(N));
console.log(`旁白合计 ${Object.values(N).reduce((t, l) => t + tts.get(l).dur, 0).toFixed(0)} 秒（不含计时结算那一句现算的数字）`);

const app = await startApp(5234);
must(/qwen4-max/.test(app.model), `服务端已接真实模型：${app.model.replace(/（.*/, '')}`);
soft(/seed-tts-3\.0/i.test(app.voice) && /暖阳女声/.test(app.voice), `页面朗读：${app.voice.replace(/\s*@.*/, '')}（经本机后端）`);
const SAIG_HOST = (app.model.match(/@\s*([^\s（(]+)/) || [])[1] || '';

/* ───────── 前后端代码：按锚点找真实行号 ───────── */
const FE = 'src/pages/coffee.jsx', BE = 'server/tasks/coffee.mjs';
const feFrom = lineOf(FE, 'async function run(text, via = "text")');
const feDirect = lineOf(FE, 'const direct = via ===', feFrom), feExec = lineOf(FE, 'return exec(direct, {}, text, voice);', feFrom);
const feAt = lineOf(FE, 'const at = nowSec();', feFrom), feAsk = lineOf(FE, 'const r = await understand(text, context', feFrom);
const feRun = lineOf(FE, 'return latest.current(it.action, it, text, voice, at);', feFrom);
const beFrom = lineOf(BE, '"coffee.command": {'), beText = lineOf(BE, 'asData(input?.text, 120)', beFrom);
const beChat = lineOf(BE, 'const r = await ctx.chat({', beFrom), beNorm = lineOf(BE, 'const intent = normalizeIntent(r.data, text);', beFrom);
const beTo = lineOf(BE, 'return { intent, model', beNorm) + 1;
soft(feRun + 1 - feFrom + 1 <= 33 && beTo - beFrom + 1 <= 33, `代码页每块不超过 33 行（前端 ${feRun + 2 - feFrom} 行、后端 ${beTo - beFrom + 1} 行）`);

const slides = {
  title: titleSlide(Q),
  folder: folderPage({ root: ROOT, open: ['src/pages/coffee'] }),
  code: codePage({
    root: ROOT, title: '一句口令怎么走：页面 → 后端 → SAIG',
    chain: [
      { t: '输入口令 / 语音', sub: '「我想歇一会儿」' },
      { t: 'coffee.jsx · run()', sub: '标准口令本机直达', pane: 0, lines: [feDirect, feExec] },
      { t: 'coffee/ai.js', sub: 'POST /api/ai/task/coffee.command', pane: 0, lines: [feAsk] },
      { t: 'server/api.mjs 路由', sub: 'tasks[name].run()', g: 'be' },
      { t: 'tasks/coffee.mjs', sub: 'SAIG qwen4-max · 动作表校验', pane: 1, lines: [beChat, beNorm] },
      { t: '本机执行动作', sub: '计时以说话时刻为准', pane: 0, lines: [feAt, feRun] }
    ],
    panes: [
      { file: FE, from: feFrom, to: feRun + 1, label: '前端关键函数 run()', sub: '完整口令本机直达；其他说法交给 SAIG，理解完由本机代码执行', marks: [feDirect, feAsk, feRun] },
      { file: BE, from: beFrom, to: beTo, label: '后端任务 coffee.command', sub: '原话只当数据 → 服务端调用模型 → 动作表白名单校验', marks: [beText, beChat, beNorm] }
    ],
    note: '前端不直连模型：页面只请求自己的后端 /api/ai/task，SAIG 密钥只在服务端环境变量里'
  }),
  git: gitPage({ root: ROOT, repoUrl: REPO }),
  highlight: listSlide({
    kicker: '6 · 突出亮点', title: '咖啡厅排班背后的亮点', mascot: 'tt-starhug',
    items: [
      ['确定性排班 + 独立核验', '最难排的岗位先排、按本周时数公平分配；核验函数不复用排班过程，逐人逐班重算五条硬约束', '30 分'],
      ['模型只做理解与说明', 'SAIG 把一句话整理成时段、把口令映射到固定动作表、写排班说明；排班、计时、金额全由本机代码计算', 'SAIG'],
      ['计时不丢、不重复', '按时间戳分段保存在本机，暂停不计；金额以整数「分」计算，最后一步才四舍五入', '25 分'],
      ['读屏 · 大字 · 语音', 'aria-live 播报 + 火山语音朗读；大字、高对比会记住；语音识别和输入口令走同一条路', '25 分']
    ],
    foot: '动效：数字滚动、进度环、核验徽章依次点亮、新增时段闪动，全部原生 CSS · 20 位员工全部虚构'
  }),
  ai: listSlide({
    kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'tt-hello',
    items: [
      ['大模型 · SAIG qwen4-max', '理解自然说法的口令、把一句话整理成可用时段、撰写排班说明、培训答疑；只在服务端调用，密钥只在服务端环境变量', '模型'],
      ['语音 · 豆包语音合成 3.0', '视频旁白：豆包语音合成 3.0「团子 3.0」音色；页面朗读：火山引擎 Seed-TTS 3.0，经本机后端调用', '语音'],
      ['技术来源', 'React 19、Vite 6、lucide-react、qrcode、Node 内置 http；Playwright-core 录屏，AVFoundation 合成视频', '开源'],
      ['AI 辅助开发声明', '代码、文档与本视频脚本在 Claude Code（Anthropic）辅助下完成，由团队审阅；端到端验收脚本 scripts/check-34.mjs', '声明']
    ],
    foot: '20 位员工（员工 01–20）全部虚构 · 不收集真实员工信息 · 不涉及真实支付'
  })
};

const st = await openStudio({ base: app.base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: `SPU 社区 · 第 ${NO} 题` });
const sp = appSpeech(st, WORK); // 页面自己的火山语音朗读（第三个评分点里打开）放进音轨
const reqs = [];
st.page.on('request', (r) => reqs.push(r.url()));
const tap = () => st.page.evaluate(() => window.V.tap());
// 一个或几个元素的外框（幕布坐标），镜头推近用
async function boxOf(...locs) {
  const bs = [];
  for (const l of locs) bs.push(await st.sceneBox(l.first()));
  const x0 = Math.min(...bs.map((b) => b.x)), y0 = Math.min(...bs.map((b) => b.y));
  const x1 = Math.max(...bs.map((b) => b.x + b.w)), y1 = Math.max(...bs.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const pad = (b, px = 18, py = px) => ({ x: b.x - px, y: b.y - py, w: b.w + 2 * px, h: b.h + 2 * py });
const look = async (locs, opts = {}) => st.zoom(pad(await boxOf(...[].concat(locs)), opts.px ?? 18, opts.py ?? 18), { ms: opts.ms ?? 900 });
// 页面数据：#cf-json（当前生效的可用时段、技能、上限与排班结果）+ 本机存储
const pageData = (f) => f.evaluate(() => JSON.parse(document.getElementById('cf-json').textContent));
const stored = (f, k) => f.evaluate((x) => JSON.parse(localStorage.getItem('spu-' + x)), k);
const liveText = (f) => f.locator('#cf-live').innerText();
// 独立重算（不用页面和 logic.js 的核验）：每个班次的每一小时都在本人当天的可用小时里；岗位、同时段不重复、每周上限、每天 4 小时
function audit(data) {
  const emp = Object.fromEntries(data.employees.map((e) => [e.id, e]));
  const seen = new Set(), wk = {}, day = {}, bad = [];
  for (const a of data.assign) {
    const e = emp[a.id];
    if (!e) { bad.push(a.id + ' 查无此人'); continue; }
    const [s0, s1] = data.slots[a.s];
    for (let h = s0; h < s1; h++) if (!e.hours[a.d].includes(h)) bad.push(`${a.id} ${data.week[a.d][0]} ${s0}-${s1} 不在可用时段`);
    if (!e.skills.includes(a.st)) bad.push(`${a.id} 不会 ${a.st}`);
    const k = a.id + '|' + a.d + '|' + a.s;
    if (seen.has(k)) bad.push(`${a.id} 同一时段重复`);
    seen.add(k);
    wk[a.id] = (wk[a.id] || 0) + s1 - s0;
    day[a.id + '|' + a.d] = (day[a.id + '|' + a.d] || 0) + s1 - s0;
  }
  for (const [id, h] of Object.entries(wk)) if (h > emp[id].max) bad.push(`${id} 超过每周上限`);
  for (const [k, h] of Object.entries(day)) if (h > D.DAY_MAX) bad.push(`${k} 当天超过 ${D.DAY_MAX} 小时`);
  return bad;
}
const sameAssign = (a, b) => JSON.stringify(a.map((x) => [x.d, x.s, x.st, x.id])) === JSON.stringify(b.map((x) => [x.d, x.s, x.st, x.id]));

let ok = false;
try {
  await st.start();
  // 演示页在后台先装好（?reset=coffee 清空本题演示数据）。页面朗读先关着：第三个评分点里在「语音操作」面板勾选打开，
  // 前面「一句话说时段」的读回就只显示文字，不和旁白叠在一起。改了偏好要重新加载页面才生效。
  const bReady = st.load('b', '/?reset=coffee#coffee/1').then(async (f) => {
    await f.waitForSelector('#cf-json', { state: 'attached', timeout: 30000 });
    await f.evaluate(() => localStorage.setItem('spu-coffee-tts', 'false'));
    f = await st.load('b', '/?v=1#coffee/1'); // 换个查询串重新装（只改 # 不会重新加载）
    await f.waitForSelector('#cf-json', { state: 'attached', timeout: 30000 });
    return f;
  });
  await introSections(st, { title: [N.p1, N.p2], focus: [['fe', N.f1], ['be', N.f2], ['core', N.f3], ['db', N.f4], ['start', N.f5]] });
  if (!DRY) st.load('c', g.ghUrl).then(() => st.fit('c', true)); // GitHub 页在第三块幕布后台先开

  // ── 3 前后端代码 ──
  await st.chapter('3 · 前后端代码：一句口令怎么走');
  const code = await st.scene('a', '/__video/code.html');
  await sleep(400);
  const step = (i) => code.evaluate((x) => window.step(x), i);
  await step(0); await sleep(400); await step(1); await st.say(N.c1);
  await step(2); const sc2 = st.say(N.c2); await sleep(2600); await step(3); await sleep(2400); await step(4); await sc2;
  await step(5); const sc3 = st.say(N.c3); await sleep(2200); await st.ring(code.locator('#note')); await sc3;
  await st.unring();

  // ── 4 Git 与 GitHub ──
  await gitSection(st, { g, lines: N, must });

  // ── 5 完整演示 ──
  const demo = await bReady;
  soft(await stored(demo, 'coffee-tts') === false, '页面朗读先关着（第三个评分点里在语音操作面板打开）');
  await st.chapter('5 · 完整演示 · 评分点一：排班满足每人时段');
  await st.fit('b', true);
  await st.show('b');
  const heading = demo.locator('#cf-verify-h');
  await heading.waitFor({ timeout: 20000 });

  /* 评分点一：排班满足每人时段 */
  let data = await pageData(demo);
  sayN0 = sayN0 & soft(data.employees.length === E.staff && data.employees.every((e, i) => e.id === String(i + 1).padStart(2, '0')), `页面上 ${data.employees.length} 位虚构伙伴：员工 01–20`);
  sayN0 = sayN0 & soft(sameAssign(data.assign, P0.assign) && data.gaps.length === E.gaps0, `页面排班 = 同一份算法的预期：${data.assign.length} 个班次，缺口 ${data.gaps.length} 个`);
  let bad = audit(data);
  sayN0 = sayN0 & soft(bad.length === 0, `独立重算：${data.assign.length} 个班次每一小时都在本人当天的可用时段内；岗位、不重复、每周上限、每天 4 小时 0 处不符`);
  sayN0 = sayN0 & soft((await heading.innerText()).includes(`${E.n0} 个班次全部在本人可用时段内 ✓`), `横幅：排班满足每人时段：${E.n0} 个班次全部在本人可用时段内 ✓`);
  soft(await demo.locator('.cf-checks li').count() === 5 && await demo.locator('.cf-checks li.bad').count() === 0, '五条硬约束徽章全部打勾');
  const chips = await demo.locator('[data-shift]').evaluateAll((els) => els.map((e) => e.dataset.shift).sort());
  soft(JSON.stringify(chips) === JSON.stringify(data.assign.map((a) => [a.d, a.s, a.st, a.id].join('|')).sort()), `周排班总表上的 ${chips.length} 个名字与排班数据一一对应`);
  const note = demo.locator('.cf-note');
  const noteOK = await note.locator('.ai-badge.ai').count() > 0 && await note.getByText('数字已与排班结果逐个核对').count() > 0 && !(await note.evaluate((n) => n.classList.contains('streaming')));
  if (noteOK) soft(true, '排班说明由 SAIG 撰写，标「数字已与排班结果逐个核对」');
  st.score(...CRIT.sched);
  await look([demo.locator('.cf-verify'), note], { px: 14, py: 12 });
  const s1 = st.say(sayN0 && sayStaff ? N.r1a : N.r1aB);
  await sleep(1200);
  await st.ring(heading);
  await sleep(4200);
  await st.ring(demo.locator('.cf-checks'));
  await s1;
  if (noteOK) { await st.ring(note); await st.say(N.r1aNote); }
  await st.unring();

  // 一句话说可用时段：SAIG 整理 → 服务端校验 → 本人看读回、确认 → 重新排班
  await st.unzoom(700);
  const s2 = st.say(N.r1b);
  await st.click(demo.locator(`[data-shift="0|0|brew|${ME}"]`));
  const dlg = demo.getByRole('dialog');
  await dlg.waitFor();
  await sleep(500);
  const sayBox = dlg.getByRole('textbox', { name: /用一句话说可用时段/ });
  await look([dlg.locator('.cf-sayavail')], { px: 30, py: 70 });
  await st.type(sayBox, SAY, { delay: 45 });
  await s2;
  const tidy = dlg.getByRole('button', { name: '整理', exact: true });
  const parse = async () => {
    await st.click(tidy);
    await dlg.locator('.cf-sayres').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {}); // 整理中结果区先收起
    await dlg.locator('.cf-sayres').waitFor({ timeout: 75000 });
    return (await dlg.locator('.cf-sayres .ai-badge.ai').count()) > 0;
  };
  const t1 = Date.now();
  const s3 = st.say(N.r1c);
  let aiOK = await parse();
  await s3;
  if (!aiOK) { console.log('  （这次是规则版本，重试一次模型）'); aiOK = await parse(); }
  must(aiOK, `一句话由 SAIG 整理（${((Date.now() - t1) / 1000).toFixed(1)} 秒），标「SAIG 整理 · qwen4-max」`);
  const rb = await dlg.locator('.cf-readback').innerText();
  soft([/周二 14:00–17:00/, /周三 14:00–18:00/, /周四 14:00–17:00/, /周六 10:00–12:00/, /其他日子不排班/, /每周最多 10 小时/].every((re) => re.test(rb)) && (await dlg.locator('.cf-mode').innerText()) === '整周替换', `读回：${rb}`);
  const H0 = L.mergeAvail({})[ME].hours;
  const nAdd = SAY_HOURS.reduce((t, hs, d) => t + hs.filter((h) => !H0[d].includes(h)).length, 0), nDel = H0.reduce((t, hs, d) => t + hs.filter((h) => !SAY_HOURS[d].includes(h)).length, 0);
  soft(await dlg.locator('.cf-matrix td.add').count() === nAdd && await dlg.locator('.cf-matrix td.del').count() === nDel, `表格预览：新增 ${nAdd} 个小时格（绿色）、去掉 ${nDel} 个（红色斜纹）`);
  data = await pageData(demo);
  soft(JSON.stringify(data.employees.find((e) => e.id === ME).hours) === JSON.stringify(L.mergeAvail({})[ME].hours), '确认之前数据不变（07 仍是原来的可用时段）');
  await look([dlg.locator('.cf-sayres')], { px: 24, py: 16 });
  await st.ring(dlg.locator('.cf-readback'));
  const s4 = st.say(N.r1d);
  await sleep(2600);
  await st.unring();
  await look([dlg.locator('table.cf-matrix')], { px: 20, py: 12 });
  await st.ring(dlg.locator('.cf-matrix td.add').first());
  await s4;
  await st.unring();
  await st.unzoom(700);
  await st.click(dlg.getByRole('button', { name: '确认并重新排班' }));
  await demo.locator('.cf-adjust').waitFor({ timeout: 15000 });
  await sleep(600);
  data = await pageData(demo);
  const e07 = data.employees.find((e) => e.id === ME);
  soft(JSON.stringify(e07.hours) === JSON.stringify(SAY_HOURS) && e07.max === SAY_MAX, '确认后 07 的可用时段：周二、四 14–17，周三 14–18，周六 10–12，每周最多 10 小时');
  bad = audit(data);
  sayN1 = sayN1 & soft(bad.length === 0 && sameAssign(data.assign, P1.assign) && data.gaps.length === E.gaps1, `重新排班后独立重算：${data.assign.length} 个班次全部在本人可用时段内，缺口 ${data.gaps.length} 个`);
  sayN1 = sayN1 & soft((await heading.innerText()).includes(`${E.n1} 个班次全部在本人可用时段内 ✓`), `横幅：${E.n1} 个班次全部在本人可用时段内 ✓`);
  const adj = await demo.locator('.cf-adjstat').evaluateAll((els) => els.map((e) => [e.querySelector('dt').textContent.trim(), e.querySelector('s')?.textContent ?? '', e.querySelector('b').textContent]));
  sayN1 = sayN1 & soft(JSON.stringify(adj) === JSON.stringify([['缺口', String(E.gaps0), String(E.gaps1)], [`${ME} 星河 本周时数`, String(E.h0), String(E.h1)], ['班次有变化的伙伴', '', String(E.moved)]]), `「本次调整」：缺口 ${E.gaps0} → ${E.gaps1}，07 本周 ${E.h0} → ${E.h1} 小时，${E.moved} 位伙伴班次有变化（页面 = 预期）`);
  st.score(...CRIT.sched);
  await look([demo.locator('.cf-verify'), demo.locator('.cf-adjust')], { px: 14, py: 12 });
  const s5 = st.say(sayN1 ? N.r1e : N.r1eB);
  await sleep(600);
  await st.ring(heading);
  await sleep(3200);
  await st.ring(demo.locator('.cf-adjstats'));
  await s5;
  await st.unring();

  /* 评分点二：计时结算正确（先过培训门槛） */
  await st.chapter('5 · 完整演示 · 评分点二：培训打卡与计时结算');
  await st.unzoom(600);
  const btn = (name) => demo.getByRole('button', { name, exact: true }).first();
  await st.click(demo.getByRole('navigation', { name: '咖啡厅功能' }).getByRole('link', { name: '上岗计时' }));
  await demo.getByRole('timer').waitFor();
  await sleep(400);
  const startBtn = btn('开始上岗');
  soft(await startBtn.getAttribute('aria-disabled') === 'true', '两门必修课未完成：「开始上岗」带锁（aria-disabled，读屏仍能找到并说明原因）');
  st.score(...CRIT.pay);
  await look([demo.locator('.cf-live'), demo.locator('.cf-timer'), demo.locator('.cf-gate')], { px: 14, py: 10 });
  const s6 = st.say(N.r2a);
  await sleep(1600);
  await st.pointAt(startBtn); await tap(); await startBtn.click({ force: true }); // 带锁的按钮（aria-disabled）仍可点，点了说明原因
  await sleep(500);
  soft(/完成两门必修课后即可上岗，还差：设备安全、远程操作/.test(await liveText(demo)) && (await demo.getByRole('timer').getAttribute('aria-label')) === '本班有效工时 0 秒' && await stored(demo, 'coffee-shift') === null, '读屏播报「完成两门必修课后即可上岗，还差：设备安全、远程操作」，计时没有开始');
  await st.ring(demo.locator('.cf-live'));
  await s6;
  await st.unring();
  const s7 = st.say(N.r2b);
  await st.click(demo.locator('#cf-gate-msg a'));
  const wrong = demo.getByRole('radio', { name: '继续操作，等画面自己恢复' });
  await wrong.waitFor();
  await sleep(300);
  await look([demo.locator('.cf-quizform')], { px: 24, py: 30 });
  await st.click(wrong);
  await st.click(btn('提交并打卡'));
  soft(/还差一点/.test(await liveText(demo)) && !(await stored(demo, 'coffee-training') || {}).safety, '答错：提示「还差一点」，不打卡');
  await st.click(demo.getByRole('radio', { name: '先按「暂停机器人」，再联系现场同事' }));
  await st.click(btn('提交并打卡'));
  soft(/已打卡：设备安全。还差必修：远程操作/.test(await liveText(demo)), '答对：已打卡「设备安全」，还差「远程操作」');
  await s7;
  const s8 = st.say(N.r2c);
  await st.click(btn('下一课：远程操作'));
  const right2 = demo.getByRole('radio', { name: '画面、声音、网络延迟' });
  await right2.waitFor();
  await sleep(300);
  await look([demo.locator('.cf-quizform')], { px: 24, py: 30 });
  await st.click(right2);
  await st.click(btn('提交并打卡'));
  const tr = await stored(demo, 'coffee-training');
  soft(/两门必修课已完成，可以上岗了/.test(await liveText(demo)) && tr.safety.at > 1.7e9 && tr.remote.at > 1.7e9, '两门必修都已打卡（记录打卡时间），可以上岗');
  await s8;
  await st.unzoom(600);
  await st.click(btn('去上岗计时'));
  await demo.getByRole('timer').waitFor();
  await sleep(300);
  soft(await btn('开始上岗').getAttribute('aria-disabled') !== 'true', '培训完成后「开始上岗」解锁');
  await look([demo.locator('.cf-live'), demo.locator('.cf-timer')], { px: 14, py: 10 });
  const s9 = st.say(N.r2d);
  await st.click(btn('开始上岗'));
  soft(/已开始计时/.test(await liveText(demo)), '点「开始上岗」：已开始计时');
  await s9;
  await sleep(1800);
  const s10 = st.say(N.r2e);
  await st.click(btn('暂停'));
  soft(/已暂停/.test(await liveText(demo)), '点「暂停」：已暂停，暂停期间不计工时');
  await s10;
  await sleep(1400);
  const s11 = st.say(N.r2f);
  await st.click(btn('继续'));
  soft(/已继续计时/.test(await liveText(demo)), '点「继续」：已继续计时');
  await s11;
  await sleep(2200);
  const s12 = st.say(N.r2g);
  await st.click(btn('结束上岗'));
  const settle = demo.getByRole('dialog');
  await settle.getByText('有效工时 = 各段时长之和（暂停不计）').waitFor({ timeout: 10000 });
  const nDeg0 = degraded.length;
  const shift = await stored(demo, 'coffee-shift');
  soft(shift && shift.pending && shift.segs.length === 2 && shift.segs.every((x) => x.end > x.start), '结算待确认：两段计时（开始 → 暂停、继续 → 结束）');
  const sec = shift.segs.reduce((t, x) => t + (x.end - x.start), 0);
  const paused = shift.segs[1].start - shift.segs[0].end;
  const pay = (Math.round((sec * 24 * 100) / 3600) / 100).toFixed(2);
  const settleText = await settle.innerText();
  soft(paused >= 1 && settleText.includes(`${sec} 秒 × 24 元/小时 ÷ 3600`) && settleText.includes(`¥${pay}`) && /暂停[\s\S]*不计入/.test(await settle.locator('table').innerText()), `结算：第 1 段 ${shift.segs[0].end - shift.segs[0].start} 秒 + 第 2 段 ${shift.segs[1].end - shift.segs[1].start} 秒 = ${sec} 秒，暂停 ${paused} 秒不计入；${sec} × 24 ÷ 3600 → ¥${pay}（脚本按分段现算，与页面一致）`);
  const payOK = degraded.length === nDeg0;
  const r2h = payOK ? `共 ${sec} 秒，暂停 ${paused} 秒不计；乘 24 元除以 3600，四舍五入到分，计薪 ${pay} 元。` : N.r2hB;
  const prep = tts.prepare([r2h]);
  await look([settle.locator('.cf-settlesum'), settle.getByRole('button', { name: '确认结束上岗' })], { px: 24, py: 14 });
  await s12;
  await prep;
  await st.ring(settle.locator('table'));
  const s13 = st.say(r2h);
  await sleep(2600);
  await st.ring(settle.locator('.cf-formula'));
  await s13;
  await st.unring();
  await st.click(settle.getByRole('button', { name: '确认结束上岗' }));
  await sleep(500);
  const hist = await stored(demo, 'coffee-history');
  soft(hist && hist[0].sec === sec && await stored(demo, 'coffee-shift') === null && new RegExp(`已结束上岗。.*计薪 ${pay.replace('.', '\\.')} 元`).test(await liveText(demo)), `确认结束：写入本机结算记录 ${sec} 秒、${pay} 元`);

  /* 评分点三：读屏和语音操作 */
  await st.chapter('5 · 完整演示 · 评分点三：读屏、大字、语音操作');
  await st.unzoom(600);
  const cf = demo.locator('main.cf');
  st.score(...CRIT.a11y);
  const s14 = st.say(N.r3a);
  await st.click(btn('大字模式'));
  await sleep(1300);
  soft(await cf.evaluate((e) => e.classList.contains('large')) && await btn('大字模式').getAttribute('aria-pressed') === 'true' && await stored(demo, 'coffee-large') === true, '大字模式：全页放大，按钮呈按下状态，偏好已保存');
  await st.click(btn('高对比'));
  await sleep(1600);
  soft(await cf.evaluate((e) => e.classList.contains('cf-hc')) && await stored(demo, 'coffee-hc') === true, '高对比：强对比配色，偏好已保存');
  await st.click(btn('高对比'));
  await st.click(btn('大字模式'));
  await s14;
  soft(!(await cf.evaluate((e) => e.classList.contains('large') || e.classList.contains('cf-hc'))), '再点一次恢复标准字号和配色');
  const s15 = st.say(N.r3b);
  await st.click(btn('语音操作'));
  const vd = demo.getByRole('dialog');
  await vd.waitFor();
  await sleep(500);
  await look([vd], { px: 12, py: 4 });
  const ttsBox = vd.getByRole('checkbox', { name: /火山语音朗读结果/ });
  await st.click(ttsBox);
  soft(await ttsBox.isChecked() && await stored(demo, 'coffee-tts') === true, '勾选「执行口令后用火山语音朗读结果」');
  await s15;
  await st.say(N.r3c);
  await st.idle();
  await st.type(vd.locator('#cf-cmd-dialog'), '开始上岗', { delay: 120 });
  const spoke1 = sp.done(); // 先登记再点：朗读可能很快开始
  await st.click(vd.getByRole('button', { name: '执行', exact: true }));
  await demo.getByRole('timer').waitFor();
  await look([demo.locator('.cf-bar'), demo.locator('.cf-live'), demo.locator('.cf-timer')], { px: 14, py: 10 });
  soft(await spoke1, '页面用火山语音朗读了「已开始计时。」');
  soft(/已开始计时/.test(await liveText(demo)) && /标准口令 · 本机直达/.test(await demo.locator('.cf-heardchip').innerText()), '标准口令「开始上岗」：本机直达，读屏播报「已开始计时」');
  await st.say(N.r3d);
  await st.idle();
  const PHRASE = '我想歇一会儿';
  await st.type(demo.locator('#cf-cmd-bar'), PHRASE, { delay: 110 });
  const spoke2 = sp.done({ start: 30000 });
  await st.click(demo.locator('form:has(#cf-cmd-bar) button[type=submit]'));
  const said = Math.floor(Date.now() / 1000); // 点「执行」之后的这一秒；页面记的暂停时刻不应晚于它（模型理解用了 2 秒左右）
  await st.ring(demo.locator('.cf-heardchip'));
  await demo.waitForFunction((t) => [...document.querySelectorAll('.cf-heardchip')].some((c) => !c.classList.contains('pending') && c.querySelector('q')?.textContent === t), PHRASE, { timeout: 75000 });
  const chip = demo.locator('.cf-heardchip');
  const act = await chip.locator('.cf-act').innerText();
  must(act === '暂停' && await chip.locator('.ai-badge.ai').count() > 0, `「${PHRASE}」由 SAIG 理解为「${act}」（${(await chip.locator('.ai-badge').innerText()).replace(/\s+/g, ' ')}）`);
  soft(await spoke2, '页面用火山语音朗读了「已暂停，暂停期间不计工时。」');
  const sh = await stored(demo, 'coffee-shift');
  soft(/已暂停，暂停期间不计工时/.test(await liveText(demo)) && sh.segs[0].end != null && sh.segs[0].end <= said, `计时已暂停，暂停时刻以说出口令那一刻为准，不含等模型的时间（${sh.segs[0].end} ≤ ${said}）`);
  soft(await demo.locator('#cf-live').getAttribute('aria-live') === 'polite' && await demo.locator('#cf-live').getAttribute('role') === 'status' && await demo.getByRole('timer').getAttribute('aria-live') === null, '读屏：播报区 role=status、aria-live=polite；计时器 role=timer 不逐秒播报');
  const guideReady = st.load('c', '/guide.html'); // 本题演示做完再开导航页（它右侧也会装一个演示页，并清空本题演示数据）
  await st.ring(demo.locator('.cf-live'));
  await st.say(N.r3e);
  await st.unring();
  const aiReqs = reqs.filter((u) => /\/api\/ai\/task\/coffee\./.test(u));
  soft(SAIG_HOST && !reqs.some((u) => { try { return new URL(u).host === SAIG_HOST; } catch { return false; } }) && ['coffee.availability', 'coffee.command'].every((t) => aiReqs.some((u) => u.includes('/api/ai/task/' + t))), `页面没有直连模型：${aiReqs.length} 次模型请求都发往本机后端 /api/ai/task/coffee.*`);

  /* 评分点四：说明完整 */
  await st.chapter('5 · 完整演示 · 评分点四：说明完整');
  const gf = await guideReady;
  await gf.locator('[data-task="34"]').first().waitFor({ timeout: 20000 });
  await st.fit('c', true);
  await st.show('c');
  st.score(...CRIT.doc);
  const s16 = st.say(N.r4);
  await st.click(gf.locator('[data-task="34"]').first());
  const deliv = gf.locator('.deliv');
  await deliv.waitFor();
  await sleep(500);
  const dl = await deliv.innerText();
  soft((dl.match(/可用工具 · /g) || []).length === 4 && ['说明文档', '20 位员工设定', '排班结果'].every((k) => dl.includes(k)), '导航页「交付物」列出：4 个可用工具入口、说明文档、20 位员工设定、排班结果');
  await look([deliv], { px: 30, py: 150 });
  await st.ring(deliv);
  await sleep(1800);
  await st.unring();
  await st.click(gf.locator('.deliv [data-doc="docs/34/说明.md"]'));
  await gf.locator('#modal.is-on').waitFor();
  await gf.getByText('#34 助残机器人咖啡厅远程上岗排班 · 说明').first().waitFor({ timeout: 10000 });
  soft(true, '说明.md 在导航页里打开（渲染后的文档）');
  await st.unzoom(600);
  const mb = await st.sceneBox(gf.locator('#modal .modal__b'));
  await st.zoom({ x: mb.x - 10, y: mb.y - 6, w: mb.w + 20, h: 660 }, { ms: 900 });
  // 文档弹层里滚到「验收标准逐条对应」，再到「排班算法」（只是滚动阅读）
  const scrollTo = (re) => gf.evaluate((src) => {
    const b = document.getElementById('modalB'), h = [...b.querySelectorAll('h2')].find((x) => new RegExp(src).test(x.textContent));
    if (h) b.scrollTo({ top: b.scrollTop + h.getBoundingClientRect().top - b.getBoundingClientRect().top - 16, behavior: 'smooth' });
    return !!h;
  }, re);
  await sleep(1400);
  soft(await scrollTo('验收标准逐条对应'), '说明文档：验收标准逐条对应');
  await sleep(2600);
  soft(await scrollTo('排班算法与保证'), '说明文档：排班算法与保证');
  await s16;
  await st.hideCursor();
  await st.unzoom(600);

  // ── 6 突出亮点 / 7 AI 使用与引用 ──
  await listSection(st, '6 · 突出亮点', 'highlight', [N.h1]);
  await listSection(st, '7 · AI 使用与引用', 'ai', [N.ai1, N.ai2]);
  await sleep(800);
  await st.stop();
  const placed = await sp.addToVideo();
  const pageCues = st.cues.filter((c) => !c.text), voiceCues = st.cues.filter((c) => c.text);
  soft(placed === 2 && pageCues.length === 2, `页面火山朗读放进音轨 ${placed} 段（「已开始计时」「已暂停」）`);
  soft(pageCues.every((p) => voiceCues.every((c) => c.t + c.dur <= p.t + 0.05 || c.t >= p.t + p.dur - 0.05)), '页面朗读和旁白没有重叠');
  if (st.errors.length) console.warn('⚠ 页面报错 ' + st.errors.length + ' 条：' + st.errors.slice(0, 3).join(' | '));
  else soft(true, '录制全程页面无脚本报错');
  ok = true;
} finally {
  if (!ok) { await st.page.screenshot({ path: path.join(WORK, 'fail.png') }).catch(() => {}); console.error('录制中止，现场截图：' + path.join(WORK, 'fail.png')); }
  await st.stop().catch(() => {}); await st.close(); app.close();
}
console.log(degraded.length ? `⚠ 降级 ${degraded.length} 项（旁白已改用不含相应数字的说法）：\n  - ` + degraded.join('\n  - ') : '无降级项');
finish({ st, no: NO, OUT, WORK, checks, tts, title: Q.title });
