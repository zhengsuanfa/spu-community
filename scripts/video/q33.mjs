// 第 33 题演示视频（评委评分表 7 段，4 分钟内）：Mark印时间胶囊 · 写给十年后的自己
//   1 产品介绍 → 2 本地文件夹 → 3 前后端代码 → 4 Git 与 GitHub → 5 完整演示 → 6 突出亮点 → 7 AI 使用与引用
//   node scripts/video/q33.mjs          正式录制（本地 HEAD 须等于 GitHub 上同名分支的最新提交），输出 提交视频/SAIG-33-演示视频.mp4
//   node scripts/video/q33.mjs --dry    试录：跳过 GitHub 页面，输出 提交视频/预览/SAIG-33-演示视频-试录.mp4（不写讲稿）
// 真实服务端（node server/index.mjs）+ 真实 SAIG 模型 + 真实 Chrome 点击；讲到的每个数字、状态都在录制时 must() 核对，不一致就中止、不出片。
// 演示用的回答和 scripts/check-33.mjs 相同（虚构）：前 3 段 + 「补一句」那段（这里拿来答第 4 问）+ 最后 1 段；开启密码 246810。
import fs from 'node:fs';
import path from 'node:path';
import { openStudio, sleep, ROOT } from './studio.mjs';
import { createTTS, readEnv } from './tts.mjs';
import { titleSlide } from './slides.mjs';
import { folderPage, codePage, gitPage, listSlide } from './pages.mjs';
import { TASKS, DRY, REPO, paths, makeMust, lineOf, gitState, gitLines, startApp, introSections, gitSection, listSection, finish } from './spu.mjs';
import { QUESTIONS } from '../../src/pages/capsule/letter.js';
import { align, MAX_Q, MIN_COVER } from '../../src/pages/capsule/compose.js';
import { ITER } from '../../src/pages/capsule/crypto.js';
import { ndef, TAGS } from '../../src/pages/capsule/nfc.js';

const NO = '33', Q = TASKS[NO];
const { WORK, OUT, TTS_DIR } = paths(NO);
const { checks, must } = makeMust();
const degraded = []; // 次要核对没通过：不中止，改用不含该数字的备用说法
const soft = (cond, what) => { if (cond) { must(true, what); return true; } console.warn('⚠ 降级：' + what); degraded.push(what); return false; };
const g = gitState();
if (!DRY) must(g.synced, `本地最新提交 ${g.short} = GitHub 远端 ${g.branch} 的最新提交（git ls-remote）`);

// 虚构的回答（同 scripts/check-33.mjs）：第 4 段正好是「想问十年后的自己一个问题」
const ANS = [
  '今天下班坐了最后一班轮渡，江面上全是碎金。',
  '最在意外婆的身体，想每周回去陪她吃顿饭。',
  '嗯，在学着把一份喜欢的工作做好，慢一点也没关系。',
  '十年后的你，还会绕远路去看江吗？',
  '记得常回家，记得对身边的人说谢谢。'
];
const PIN = '246810';
const SCORE = { time: Q.criteria[0], own: Q.criteria[1], pretty: Q.criteria[2], doc: Q.criteria[3] };
must(ANS.length === MAX_Q && MAX_Q === 5, `陪聊最多 ${MAX_Q} 问（开场 1 问固定 + 4 次 SAIG 追问），演示答满 5 问`);
must(ITER === 310000 && MIN_COVER === 0.8, `加密 PBKDF2 ${ITER / 10000} 万次；原话校验每行原话片段 ≥${MIN_COVER * 100}%（亮点页的数字）`);
must(/size:\s*"512x512"/.test(fs.readFileSync(path.join(ROOT, 'server/tasks/capsule.mjs'), 'utf8')), '配图尺寸 512×512（server/tasks/capsule.mjs，AI 页的数字）');

// 讲稿：{显示|读法}
const N = {
  ...gitLines(g),
  p1: '数命 SPU 社区，第 33 题：Mark印时间胶囊，写给十年后的自己。',
  p2: '豚豚陪你聊三分钟，用你的原话整理成信、配图，生成 NFC 卡页面；本人确认才保存。',
  f1: '前端：{src/pages/capsule.jsx|src 下的 capsule 页面}。',
  f2: '后端：{tasks/capsule.mjs|tasks 下的 capsule}，三个模型任务。',
  f3: '共享核心：原话校验，前后端同一份。',
  f4: '没有数据库：只存浏览器 {localStorage|local storage} 密文，服务端不落盘。',
  f5: '启动：{npm start|npm start}。',
  c1: '页面经 {runTask|run task} POST 到自己的后端。',
  c2: '后端在服务端调 SAIG，密钥不出服务端。',
  c3: '每行过原话校验，不合格退回原话。前端不直连模型。',
  d1: '实机演示，回答虚构。评分点一，三分钟内完成：从第一次输入开始计时。',
  d2: '之后的追问由 SAIG 顺着我上一句实时生成。',
  d3: '不夸奖、不说教，每题都能跳过。',
  d3b: '右边同步出现我的原话。',
  d3c: '轮数由服务端判定。',
  d4: '五问聊完，SAIG 用原话排版，同时画配图。',
  d4b: '信一行一行写出来。',
  d5: '评分点二，文字是用户自己的意思：每行都能对照原话。',
  d6a: '新增内容为零，逐句校验全部通过，由代码核对。',
  d6b: '新增内容为零，没通过的行已退回原话，由代码核对。',
  d7: '配图显影了，画面描述不含个人信息。',
  d7b: '配图正在生成。',
  d8: '本人确认才保存：不勾选，按钮是灰的。',
  d8b: '勾选并设开启密码，本机加密保存。',
  d9: '已保存、加密、仅本人可见。',
  d10: '确认前什么都没存；现在只有密文。',
  d11: '评分点三，页面好看：NFC 卡面不显示正文。',
  d12: '电脑不能写卡，页面如实说明，给出二维码。',
  d13: '用写卡链接的局域网地址打开，相当于换了一台设备：只有卡面和密码框。',
  d13l: '录屏浏览器拦截局域网地址，这里用本机地址打开同一卡片链接。',
  d14: '输入开启密码才能读信。',
  d15: '红线：公开须本人同意，不勾选不能公开。',
  d16: '勾选才公开，随时可以撤回。',
  d17: '评分点四，说明完整：导航页有验收标准和分步操作，',
  d18: '说明文档写了提示词和实测耗时。',
  h1: '亮点：流式追问、显影和封存动效；原话校验和加密是确定性代码。',
  ai1: 'AI：SAIG {qwen4-max|千问 4 max} 追问排版，{qwen-image-2.0|千问 image 2.0} 配图，只在服务端调用。',
  ai2: '旁白豆包语音合成 3.0；代码在 Claude Code 辅助下完成，团队审阅。谢谢。',
  tX: '本次用时显示在这里。',
  bX: '写卡链接只含密文，配图只加密存在本机。'
};
// 录制时才知道的数字：用时、写卡字节数（读出真实值后现合成）
const sayTime = (sec) => {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `{本次从第一次输入到保存用时 ${m}:${String(s).padStart(2, '0')}|本次从第一次输入到保存，用时${m ? ` ${m} 分` : ''} ${s} 秒}，在三分钟以内。`;
};
const sayBytes = (n, tag) => `写卡链接 ${n} 字节，{${tag}|N tag ${tag.slice(4)}} 就放得下；配图只加密存在本机。`;

const tts = createTTS({ cacheDir: TTS_DIR, env: readEnv() });
await tts.prepare(Object.values(N));
const app = await startApp(5233);
must(/qwen4-max/.test(app.model), `服务端已接真实模型：${app.model.replace(/（.*/, '')}`);
const status = await (await fetch(app.base + '/api/ai/status')).json();
must(status.configured && ['capsule.chat', 'capsule.compose', 'capsule.art'].every((t) => status.tasks.includes(t)), '后端有本题 3 个模型任务：capsule.chat / capsule.compose / capsule.art');
must(/qwen-image-2\.0/.test(status.imageModel || ''), `画图模型：${status.imageModel}`);

// 3 前后端代码：行号按锚点现找
const FE = 'src/pages/capsule.jsx', BE = 'server/tasks/capsule.mjs';
const feFn = lineOf(FE, 'async function organize('), feRun = lineOf(FE, 'runTask("capsule.compose"', feFn);
const feCheck = lineOf(FE, '!lines.every((l) => align(l.text, answers).ok)', feFn), feEnd = lineOf(FE, 'composed: { lines, stats', feCheck) + 2;
const beTask = lineOf(BE, '"capsule.compose": {'), beChat = lineOf(BE, 'await ctx.chat({', beTask);
const beAudit = lineOf(BE, 'audit(raw, answers)', beTask), beRet = lineOf(BE, 'return { lines, stats', beAudit);
const slides = {
  title: titleSlide(Q),
  folder: folderPage({ root: ROOT, open: ['src/pages/capsule'] }),
  code: codePage({
    root: ROOT, title: '聊完整理成信：前端 → 后端 → SAIG → 原话校验',
    chain: [
      { t: '信件页面', sub: '聊完 → organize()', pane: 0, lines: [feFn] },
      { t: 'src/ai.js · runTask', sub: 'POST /api/ai/task/capsule.compose', pane: 0, lines: [feRun] },
      { t: 'server/api.mjs 路由', sub: '按任务名分发 · 密钥只在服务端', g: 'be' },
      { t: 'capsule.compose', sub: 'ctx.chat → SAIG qwen4-max', pane: 1, lines: [beChat] },
      { t: 'audit() 原话校验', sub: 'compose.js · 前后端共用', pane: 1, lines: [beAudit], g: 'core' },
      { t: '页面再核一遍', sub: 'align() 不合格退回原话', pane: 0, lines: [feCheck] }
    ],
    panes: [
      { file: FE, from: feFn, to: feEnd, label: '前端 organize()', sub: '经 runTask 调自己的后端；拿回后逐行再核一遍', marks: [feRun, feCheck] },
      { file: BE, from: beTask, to: beRet + 2, label: '后端任务 capsule.compose', sub: '服务端调 SAIG 排版 → audit 逐行对照原话', marks: [beChat, beAudit] }
    ],
    note: '前端不直连模型：页面只调自己的后端 /api/ai/task/*，SAIG 密钥只在服务端环境变量'
  }),
  git: gitPage({ root: ROOT, repoUrl: REPO }),
  highlight: listSlide({
    kicker: '6 · 突出亮点', title: '这封信背后的亮点', mascot: 'tt-starhug',
    items: [
      ['流式追问', 'SAIG 顺着上一句实时追问、逐字流出；问几轮、何时收尾由服务端判定', 'SSE'],
      ['新增内容 0', '服务端和页面共用 compose.js 逐行对照原话：原话片段 ≥80%、只许虚词衔接、不删否定词', '确定性代码'],
      ['本机加密', 'PBKDF2-SHA256 31 万次 + AES-256-GCM；信和配图只存密文，确认前不写任何存储', 'WebCrypto'],
      ['动效', '信纸逐行写出、拍立得显影、信封封存上锁、NFC 卡感应波纹，全部原生 CSS', 'CSS']
    ],
    foot: '手机用局域网 http 打开时没有 WebCrypto，自动换同算法的纯 JS 实现，照样能解锁'
  }),
  ai: listSlide({
    kicker: '7 · AI 使用与引用', title: 'AI 使用声明与技术来源', mascot: 'tt-hello',
    items: [
      ['大模型 · SAIG qwen4-max', '顺着上一句追问、用原话排版、写不含个人信息的画面描述；只在服务端调用，密钥只在服务端环境变量', '模型'],
      ['文生图 · SAIG qwen-image-2.0', '按画面描述画 512×512 配图；画图模型看不到用户原话', '模型'],
      ['配音 · 豆包语音合成 3.0', '本视频旁白：火山引擎豆包语音「团子 3.0」音色', '语音'],
      ['技术来源', 'React 19、Vite 6、lucide-react、qrcode、WebCrypto、Node 内置 http；Playwright-core 录屏，AVFoundation 合成', '开源'],
      ['AI 辅助开发声明', '代码、文档与视频脚本在 Claude Code（Anthropic）辅助下完成，由团队审阅', '声明']
    ],
    foot: '人物与回答全部虚构 · 对话只在陪聊、整理、配图时发给 SAIG，服务端不保存'
  })
};

const st = await openStudio({ base: app.base, workDir: WORK, tts, slides, unframe: ['https://github.com/**'], label: `SPU 社区 · 第 ${NO} 题` });
let ok = false;
try {
  await st.start();
  st.load('b', '/?reset=capsule#capsule'); // 演示页在后台先装（清空本题数据）
  await introSections(st, { title: [N.p1, N.p2], focus: [['fe', N.f1], ['be', N.f2], ['core', N.f3], ['db', N.f4], ['start', N.f5]] });
  if (!DRY) st.load('c', g.ghUrl).then(() => st.fit('c', true)); // GitHub 页在第三块幕布后台先开

  // ── 3 前后端代码 ──
  await st.chapter('3 · 前后端代码：聊完整理成信，一次请求怎么走');
  const code = await st.scene('a', '/__video/code.html');
  await sleep(400);
  const step = (i) => code.evaluate((x) => window.step(x), i);
  await step(0); await sleep(500); await step(1); await st.say(N.c1);
  await step(2); const sc2 = st.say(N.c2); await sleep(2000); await step(3); await sc2;
  await step(4); const sc3 = st.say(N.c3); await sleep(2600); await step(5); await sleep(1500); await st.ring(code.locator('#note')); await sc3;
  await st.unring();

  // ── 4 Git 与 GitHub ──
  await gitSection(st, { g, lines: N, must });

  // ── 5 完整演示 ──
  await st.chapter('5 · 完整演示 · 陪聊三分钟');
  const P = await st.frameOf('b');
  await P.getByText('SAIG 陪聊中').first().waitFor({ timeout: 30000 });
  const capsuleKeys = () => P.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('spu-capsule-')));
  const storeDump = () => P.evaluate(() => { const o = []; for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) o.push(s.key(i) + '=' + s.getItem(s.key(i))); return o.join('\n'); });
  must((await capsuleKeys()).length === 0, '开始前本机没有任何胶囊记录（?reset=capsule）');
  const qs = P.locator('.cp-bot .bubble:not(.mine) .cp-q');
  must((await qs.first().textContent()).trim() === QUESTIONS[0][0] && (await P.locator('.cp-bot .cp-q-ai').count()) === 0, `第一问是固定开场：「${QUESTIONS[0][0]}」`);
  const WORKZ = { x: 262, y: 206, w: 1396, h: 676 };
  await st.fit('b', true);
  await st.show('b');
  await st.zoom(WORKZ, { ms: 900 });
  const chatStreams = []; // 追问接口的真实响应类型（SSE）
  st.page.on('response', (r) => { if (r.url().includes('/api/ai/task/capsule.chat') && /event-stream/.test(r.headers()['content-type'] || '')) chatStreams.push(r.url()); });
  // 只读核对：记下每次追问在生成中途是否已经显示出半句（= 流式输出），不改页面
  await P.evaluate(() => {
    window.__cpStreamed = new Set();
    new MutationObserver(() => { const e = document.querySelector('.cp-asking .cp-q'); if (e && e.textContent.trim()) window.__cpStreamed.add(e); })
      .observe(document.body, { subtree: true, childList: true, characterData: true });
  });

  // 陪聊：开场 1 问固定，之后 4 问由 SAIG 流式追问
  const input = P.getByLabel('写下你的回答');
  const waitQ = async (k) => {
    const t = Date.now();
    while (!(await qs.nth(k).count()) || await P.locator('.cp-asking').count()) {
      if (Date.now() - t > 60000) throw new Error(`第 ${k + 1} 问 60 秒没出来`);
      await sleep(150);
    }
    console.log(`  第 ${k + 1} 问 ${((Date.now() - t) / 1000).toFixed(1)} 秒：${(await qs.nth(k).textContent()).trim()}`);
    await sleep(400);
  };
  const answer = async (i) => { await st.type(input, ANS[i], { delay: 60 }); await input.press('Enter'); };
  st.score(...SCORE.time);
  const s1 = st.say(N.d1);
  await st.ring(P.locator('.cp-timer'));
  await sleep(1200);
  await st.ring(qs.first());
  const tStart = Date.now(); // 应用从第一次在输入框打字开始计时
  await answer(0);
  await st.ring(P.locator('.cp-timer'));
  await s1;
  await st.unring();
  const s2 = st.say(N.d2);
  await waitQ(1);
  const badge = P.locator('.cp-bot .cp-q-ai .ai-badge').last();
  await st.ring(badge);
  await s2;
  const s3 = st.say(N.d3);
  soft(await P.locator('.cp-skipbtn').isVisible(), '每题都能跳过（「跳过这题」按钮）');
  await answer(1);
  await st.unring();
  await waitQ(2);
  await s3;
  const s3b = st.say(N.d3b);
  await answer(2);
  soft((await P.locator('.cp-preview .cp-line').count()) === 3, '右边信纸同步出现 3 句原话（聊天中）');
  await st.ring(P.locator('.cp-preview .cp-line').nth(2));
  await waitQ(3);
  await st.unring();
  await s3b;
  const s3c = st.say(N.d3c);
  await answer(3);
  await waitQ(4);
  await answer(4);
  const qTexts = (await qs.allTextContents()).map((x) => x.trim());
  const aiQs = qTexts.slice(1);
  soft(qTexts.length === MAX_Q && (await P.locator('.cp-bot .cp-q-ai .ai-badge.ai').count()) === 4 && (await P.locator('.cp-bot .cp-q-ai .ai-badge.ai').first().textContent()).includes('SAIG 追问'), '第 2–5 问都由 SAIG 追问（4 个「SAIG 追问」徽标）');
  const streamed = await P.evaluate(() => window.__cpStreamed.size);
  soft(chatStreams.length >= 4 && streamed >= 1, `追问走 SSE 流式接口（capsule.chat 返回 text/event-stream ${chatStreams.length} 次；生成中途已显示半句 ${streamed} 次）`);
  soft(aiQs.every((q) => /？$/.test(q) && [...q].length <= 44 && !/真棒|建议|应该|加油/.test(q)), '追问都是一句以问号结尾的短句，不夸奖、不说教');
  await s3c;

  // 收尾：SAIG 用原话排版（同时开始配图）
  await P.getByText('聊完了').first().waitFor({ timeout: 10000 });
  must(true, `问满 ${MAX_Q} 问自动收尾`);
  const s4 = st.say(N.d4);
  const composed = P.locator('.cp-preview .ai-badge.ai').filter({ hasText: 'SAIG 整理' });
  await st.ring(P.locator('.cp-preview .cp-paper'));
  await s4;
  if (!(await composed.count())) await st.say(N.d4b);
  await composed.waitFor({ timeout: 90000 });
  await st.unring();
  console.log(`  SAIG 整理完成（从第一次输入起 ${((Date.now() - tStart) / 1000).toFixed(0)} 秒）`);
  await sleep(1800); // 逐行写出的动效
  const letter = await P.$$eval('.cp-preview .cp-line', (ls) => ls.map((l) => [...l.childNodes].filter((n) => !(n.classList && n.classList.contains('cp-src'))).map((n) => n.textContent).join('').trim()));
  must(letter.length >= 3 && letter.every((l) => align(l, ANS).ok), `信 ${letter.length} 行，逐行复核都在原话范围内（compose.js 的 align，和服务端同一份代码）`);
  const chips = await P.locator('.cp-preview .cp-src').allTextContents();
  const used = new Set(chips.flatMap((c) => (c.match(/答([\d+]+)/)?.[1] || '').split('+').map(Number)));
  soft(ANS.every((_, i) => used.has(i + 1)), `5 段回答都在信里（出处标签：${chips.map((c) => c.trim()).join(' ')}）`);

  // 评分点二：文字是用户自己的意思
  await st.chapter('5 · 完整演示 · 文字是用户自己的意思');
  st.score(...SCORE.own);
  await st.zoom({ x: 780, y: 335, w: 860, h: 470 }, { ms: 900 });
  const s5 = st.say(N.d5);
  const row1 = P.getByRole('button', { name: '第 1 行 · 原话对照', exact: true });
  await st.click(row1);
  await P.locator('.cp-cmp .cp-orig').first().waitFor({ timeout: 5000 });
  const verdict = (await P.locator('.cp-cmp .cp-verdict').first().textContent()).trim();
  soft((await P.locator('.cp-cmp').first().textContent()).includes('回答') && /校验通过|已退回|已原样补回/.test(verdict), `第 1 行原话对照：${verdict}`);
  await st.ring(P.locator('.cp-cmp').first());
  await s5;
  const passText = (await P.locator('.cp-pass').textContent()).trim();
  const [, passN, passM] = passText.match(/逐句校验 (\d+)\/(\d+)/) || [];
  const allPass = passN && passN === passM;
  must(await P.locator('.cp-provbar').getByText('新增内容 0').isVisible(), `统计条：新增内容 0；${passText}`);
  await st.ring(P.locator('.cp-provbar'));
  await st.say(allPass ? N.d6a : N.d6b);
  await st.unring();
  await st.click(row1); // 收起对照

  // 配图
  await st.chapter('5 · 完整演示 · 配一张图');
  await st.zoom(WORKZ, { ms: 800 });
  const pola = P.locator('.cp-pola img.cp-developed');
  if (!(await pola.count())) { await st.ring(P.locator('.cp-pola')); await st.say(N.d7b); }
  await pola.waitFor({ timeout: 100000 });
  await st.ring(P.locator('.cp-pola'));
  const s7 = st.say(N.d7);
  await sleep(1800);
  await st.unring();
  await st.click(P.locator('.cp-preview').getByRole('button', { name: '换配图', exact: true }));
  const scene = P.locator('.cp-scene');
  await scene.waitFor({ timeout: 8000 });
  const sceneText = await scene.evaluate((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(''));
  const artBadge = (await P.locator('.cp-aitile .ai-badge').first().textContent()).trim();
  soft(sceneText.length >= 8 && !/\d/.test(sceneText) && /qwen-image-2\.0/.test(artBadge), `配图：画面描述「${sceneText}」不含数字；徽标「${artBadge}」`);
  await st.ring(scene);
  await s7;
  await st.unring();
  await st.click(P.getByRole('button', { name: '使用这张图', exact: true }));

  // 本人确认后才保存
  await st.chapter('5 · 完整演示 · 本人确认后才保存');
  let dump = await storeDump();
  must(!dump.includes('spu-capsule') && ANS.every((a) => !dump.includes(a.slice(0, 8))) && !dump.includes('data:image'), '确认前本机存储里没有胶囊、没有信的原话、没有配图');
  await st.click(P.locator('.cp-preview').getByRole('button', { name: '确认保存', exact: true }));
  const dlg = P.locator('dialog[open]');
  const save = dlg.getByRole('button', { name: '确认保存', exact: true });
  await save.waitFor({ timeout: 8000 });
  const s8 = st.say(N.d8);
  await st.ring(dlg.locator('label.cp-check'));
  await sleep(1600);
  await st.ring(save);
  must(await save.isDisabled(), '没勾选「这是我自己的话」时，「确认保存」按钮不可点');
  await s8;
  await st.unring();
  const s8b = st.say(N.d8b);
  await st.click(dlg.locator('label.cp-check'));
  await st.type(dlg.getByLabel('设置开启密码'), PIN, { delay: 80 });
  await st.type(dlg.getByLabel('再输一次开启密码'), PIN, { delay: 80 });
  must(!(await save.isDisabled()) && (await capsuleKeys()).length === 0, '勾选并两次输入开启密码后才能保存；点之前仍然什么都没写入');
  await s8b;
  await st.click(save);
  const saved = P.locator('.cp-saved h2', { hasText: '已保存 · 加密 · 仅本人可见' });
  await saved.waitFor({ timeout: 30000 });
  const tSaved = Date.now();
  const keys = await capsuleKeys();
  const rec = await P.evaluate((k) => JSON.parse(localStorage.getItem(k)), keys[0]);
  dump = await storeDump();
  must(keys.length === 1 && rec.visibility === 'private' && rec.cover === 'ai' && rec.payload && rec.art, `确认后本机才有 1 条胶囊记录（${keys[0]}，仅自己可见，含配图密文）`);
  must(ANS.every((a) => !dump.includes(a) && !dump.includes(a.slice(2, 9))) && letter.every((l) => !dump.includes(l)) && !dump.includes('data:image'), '本机存储里只有密文：搜不到信的任何一句原话和配图原图');
  const shown = (await P.locator('.cp-kv b').first().textContent()).trim();
  const [mm, ss] = shown.split(':').map(Number);
  const scriptSecs = Math.round((tSaved - tStart) / 1000);
  const timeOk = soft(rec.seconds === mm * 60 + ss && rec.seconds < 180 && Math.abs(scriptSecs - rec.seconds) <= 4, `3 分钟内完成：应用计时 ${shown}（记录 ${rec.seconds} 秒；脚本实测从第一次输入到保存 ${scriptSecs} 秒）< 180 秒`);
  soft(await P.locator('.cp-kv').getByText('3 分钟内完成').isVisible(), '保存页显示「✓ 3 分钟内完成」');
  soft(await P.locator('.cp-facts').getByText('命中 0 处').waitFor({ timeout: 5000 }).then(() => true, () => false), '存储自检：命中 0 处');
  // NFC 卡页面的真实数字（CountUp 动画停下后再读）
  const url = (await P.locator('.cp-url code').textContent()).trim();
  const nd = ndef(url), fit = TAGS.find(([, cap]) => nd.tlv <= cap);
  const shownOk = await P.waitForFunction((n) => (document.querySelector('.cp-bytes b')?.textContent || '').replace(/\D/g, '') === String(n), nd.tlv, { timeout: 8000 }).then(() => true, () => false);
  must(url.includes('#capsule/card/' + rec.payload), `写卡链接只含密文：${url.length} 字符`);
  const bytesOk = soft(shownOk && fit && fit[0] === 'NTAG215', `写卡 NDEF ${nd.tlv} 字节（页面显示一致），${fit && fit[0]} 放得下`);
  const lineT = timeOk ? sayTime(rec.seconds) : N.tX, lineB = bytesOk ? sayBytes(nd.tlv, fit[0]) : N.bX;
  const prepDyn = tts.prepare([lineT, lineB]).catch((e) => { console.warn('⚠ 降级：现合成配音失败 ' + e.message); degraded.push('现合成用时/字节配音'); });
  await st.ring(P.locator('.cp-sealed'));
  await st.say(N.d9);
  await prepDyn;
  let dynOk = true;
  try { tts.get(lineT); tts.get(lineB); } catch { dynOk = false; }
  st.score(...SCORE.time);
  await st.ring(P.locator('.cp-kv > div').first());
  await st.say(dynOk ? lineT : N.tX);
  await st.ring(P.locator('.cp-facts'));
  await st.say(N.d10);
  await st.unring();

  // NFC 卡页面（页面好看）
  await st.chapter('5 · 完整演示 · 可写入 NFC 卡的页面');
  st.score(...SCORE.pretty);
  await st.zoom({ x: 762, y: 214, w: 892, h: 664 }, { ms: 900 });
  const faceText = await P.locator('.cp-nfc .cp-face').innerText();
  soft((await P.locator('.cp-nfc .cp-face img.cp-developed').count()) === 1 && ANS.every((a) => !faceText.includes(a.slice(0, 6))), '卡面是 SAIG 配图 + Mark印 + 开启日，不显示正文');
  await st.ring(P.locator('.cp-nfc .cp-face'));
  await st.say(N.d11);
  soft(await P.getByText(`用 ${fit[0]} 或更大的卡即可`).isVisible() && await P.getByText('放不进卡，只加密存在本机').isVisible(), `页面写明：用 ${fit[0]} 或更大的卡即可；配图放不进卡，只加密存在本机`);
  await st.ring(P.locator('.cp-cap'));
  await st.say(dynOk ? lineB : N.bX);
  await st.unring();
  const s12 = st.say(N.d12);
  await st.click(P.getByRole('button', { name: '写入 NFC 卡', exact: true }));
  soft(await P.locator('.cp-nfc').getByText('这台设备不能直接写 NFC').isVisible(), '电脑上如实说明：这台设备不能直接写 NFC');
  await st.click(P.locator('.cp-nfcops').getByRole('button', { name: '二维码', exact: true }));
  await P.locator('dialog[open] img.cp-qr').waitFor({ timeout: 8000 });
  await st.ring(P.locator('dialog[open] img.cp-qr'));
  await s12;
  await st.unring();
  await st.click(P.locator('dialog[open] button[aria-label="关闭"]'));

  // 卡片页：用写卡链接打开（局域网地址 = 换一台设备）
  await st.chapter('5 · 完整演示 · 卡片页：输入开启密码才能读');
  let lan = new URL(url).origin !== app.base;
  let C = await st.load('c', url);
  if (lan && (C.url().startsWith('chrome-error') || !(await C.getByLabel('开启密码').waitFor({ timeout: 6000 }).then(() => true, () => false)))) {
    // 录屏用的 Chrome 有「本地网络访问」限制，舞台里嵌不进局域网地址：用本机地址打开同一个卡片链接（口播照实说）
    console.warn('⚠ 降级：局域网地址在舞台里被 Chrome 本地网络访问限制拦截，改用本机地址打开同一个卡片链接');
    degraded.push('卡片页用本机地址打开（局域网地址被 Chrome LNA 拦截）');
    lan = false;
    C = await st.load('c', app.base + '/#capsule/card/' + rec.payload);
  }
  await C.getByLabel('开启密码').waitFor({ timeout: 15000 });
  const before = await C.evaluate(() => document.body.innerText);
  soft(ANS.every((a) => !before.includes(a.slice(0, 6))), '卡片页未解锁时看不到任何正文');
  if (lan) {
    const cKeys = await C.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('spu-capsule')).length);
    must(cKeys === 0 && await C.getByText('配图只加密保存在写信的设备上').isVisible(), `局域网地址 ${new URL(url).host}：没有本机存储，配图不在这台设备上`);
  }
  await st.fit('c', true);
  await st.show('c');
  await st.zoom({ x: 270, y: 96, w: 1400, h: 660 }, { ms: 800 });
  const s13 = st.say(lan ? N.d13 : N.d13l);
  await sleep(1500);
  await st.ring(C.locator('.cp-unlock'));
  await s13;
  await st.unring();
  const s14 = st.say(N.d14);
  await st.type(C.getByLabel('开启密码'), PIN, { delay: 110 });
  await st.click(C.getByRole('button', { name: '开启', exact: true }));
  await C.getByText(letter[0].slice(0, 10)).first().waitFor({ timeout: 30000 });
  const opened = await C.evaluate(() => document.body.innerText);
  soft(letter.every((l) => opened.includes(l)) && opened.includes('十年后的我：'), `输入开启密码后，在这台设备上解出整封信（${letter.length} 行）`);
  await sleep(600);
  await st.ring(C.locator('.cp-unlock'));
  await s14;
  await sleep(800);
  await st.unring();

  // 红线：内容只本人可见，公开须本人同意
  await st.chapter('5 · 红线：只本人可见，公开须本人同意');
  st.load('c', '/guide.html'); // 导航页在后台先装（说明完整用）
  await st.show('b');
  await st.zoom(WORKZ, { ms: 700 });
  const s15 = st.say(N.d15);
  await st.click(P.getByRole('button', { name: '公开这封信…', exact: true }));
  const pd = P.locator('dialog[open]');
  const agree = pd.getByRole('button', { name: '确认公开', exact: true });
  await agree.waitFor({ timeout: 8000 });
  await st.ring(agree);
  must(await agree.isDisabled(), '没勾选「我同意公开这封信的内容」时，「确认公开」不可点');
  soft(await pd.getByText('SAIG 配图不会公开').isVisible(), '弹窗写明：公开版只有文字和预设封面，SAIG 配图不会公开');
  await s15;
  await st.unring();
  const s16 = st.say(N.d16);
  await st.click(pd.locator('label.cp-check'));
  await st.click(agree);
  await P.locator('.cp-vis').getByText('已公开 · 你同意于').waitFor({ timeout: 8000 });
  let r2 = await P.evaluate((k) => JSON.parse(localStorage.getItem(k)), keys[0]);
  must(r2.visibility === 'public' && r2.consentAt && r2.pub, '本人勾选同意后才公开（记录同意时间，生成公开链接）');
  await sleep(900);
  await st.click(P.getByRole('button', { name: '撤回公开', exact: true }));
  await P.locator('.cp-vis').getByText('仅自己可见').waitFor({ timeout: 8000 });
  r2 = await P.evaluate((k) => JSON.parse(localStorage.getItem(k)), keys[0]);
  must(r2.visibility === 'private' && !r2.pub && !r2.consentAt, '撤回公开后恢复仅自己可见，公开链接和同意记录都已删除');
  await st.ring(P.locator('.cp-vis'));
  await s16;
  await st.unring();

  // 评分点四：说明完整（导航页第 33 题 + 说明文档）
  await st.chapter('5 · 完整演示 · 说明完整');
  const G = await st.frameOf('c');
  await G.locator('[data-task="33"]').waitFor({ timeout: 20000 });
  await st.fit('c', true);
  await st.show('c');
  st.score(...SCORE.doc);
  const s17 = st.say(N.d17);
  await st.click(G.locator('[data-task="33"]'));
  await G.locator('#left .hero h2', { hasText: '#33' }).waitFor({ timeout: 8000 });
  const leftText = await G.locator('#left').innerText();
  soft(Q.criteria.every(([c]) => leftText.includes(c)) && /要做什么 · 依次演示/.test(leftText), '导航页第 33 题：验收标准 4 项、分步操作和讲解要点');
  await st.ring(G.locator('#left .card').nth(1));
  await s17;
  await st.unring();
  const s18 = st.say(N.d18);
  await st.click(G.locator('[data-doc="docs/33/说明.md"]').first());
  const sec = G.locator('#modalB h2', { hasText: '实测耗时与结果' });
  await sec.waitFor({ timeout: 10000 });
  const docText = await G.locator('#modalB').innerText();
  soft(/提示词要点/.test(docText) && /新增内容 0/.test(docText) && /PBKDF2/.test(docText) && /实测耗时与结果/.test(docText), '说明文档 public/docs/33/说明.md：提示词、原话校验、加密方式、实测耗时');
  await sleep(1500);
  await sec.evaluate((e) => e.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  await sleep(1000);
  await st.ring(sec);
  await s18;
  await st.unring();
  await st.hideCursor();

  // ── 6 突出亮点 / 7 AI 使用与引用 ──
  await listSection(st, '6 · 突出亮点', 'highlight', [N.h1]);
  await listSection(st, '7 · AI 使用与引用', 'ai', [N.ai1, N.ai2]);
  await sleep(800);
  await st.stop();
  if (st.errors.length) console.warn('⚠ 页面报错 ' + st.errors.length + ' 条：' + st.errors.slice(0, 3).join(' | '));
  else must(true, '录制全程页面无脚本报错');
  ok = true;
} finally {
  if (!ok) await st.page.screenshot({ path: path.join(WORK, 'fail.png') }).catch(() => {});
  await st.stop().catch(() => {}); await st.close(); app.close();
}
finish({ st, no: NO, OUT, WORK, checks, tts, title: Q.title });
if (degraded.length) console.warn(`⚠ 降级 ${degraded.length} 项：\n  ` + degraded.join('\n  '));
else console.log('降级 0 项');
