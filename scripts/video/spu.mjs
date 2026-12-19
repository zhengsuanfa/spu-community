// 数命 SPU 社区 · 评审演示视频的公共部分（每题的 qNN.mjs 都用它）：
//   TASKS        题面（照任务单：编号、标题、等级、满分、场景、要求、评分标准、红线）
//   startApp()   用 node server/index.mjs 启动真实生产服务端（真实 SAIG 模型、真实豆包语音），录完关掉
//   gitState()   本地 HEAD 与 GitHub 远端同名分支的最新提交（git ls-remote，直接问远端）
//   introSections / gitSection / listSection   评分表第 1、2、4、6、7 段的通用画面
//   finish()     合成 MP4、写同名 .srt、正式版写 public/docs/<题号>/视频讲稿.md、抽帧
// 运行：node scripts/video/qNN.mjs          正式录制（要求本地 HEAD = GitHub 上同名分支的最新提交）
//       node scripts/video/qNN.mjs --dry    试录：跳过 GitHub 段，输出到 提交视频/预览/，不写讲稿
// 密钥只在 .env：服务端子进程自己读；这里不读、不打印 SAIG / 火山的密钥。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { ROOT, probe, thumbs, sleep } from './studio.mjs';

const git = (args, opts = {}) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', timeout: 30000, ...opts }).trim();
const gitOr = (args, d = '') => { try { return git(args, { stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return d; } };
/** GitHub 仓库地址：取当前仓库 origin（公开仓库 github.com/zhengsuanfa/spu-community 的本地克隆里录正式版） */
export const REPO = (gitOr(['remote', 'get-url', 'origin']) || 'https://github.com/zhengsuanfa/spu-community').replace(/^git@github\.com:/, 'https://github.com/').replace(/\.git$/, '').replace(/\/\/[^/@]+@/, '//');
/** 本项目在仓库里的子目录（独立仓库里是空串） */
export const SUBDIR = gitOr(['rev-parse', '--show-prefix']).replace(/\/$/, '');
export const DRY = process.argv.includes('--dry');

const COMMON_TAG = '社区与本地服务 · 全部数据虚构';
export const TASKS = {
  30: {
    no: '30', slug: 'market', art: 'market', product: '数命 SPU 社区', tagline: COMMON_TAG, title: 'OPC 市集摊主一句话开店', level: 'A', score: 80,
    bg: '黎黄陂路市集摊主大多一个人经营，没时间做店铺页和客服。',
    reqs: ['摊主说三句话，自动出店铺页、商品卡', '配一个能回答顾客问题的店铺智能体', '支持扫码分享'],
    criteria: [['三句话到店铺上线 ≤10 分钟', 35], ['智能体回答准确', 25], ['页面好看', 20], ['说明完整', 20]],
    red: ['商品描述不夸大']
  },
  31: {
    no: '31', slug: 'diagnosis', art: 'diagnosis', product: '数命 SPU 社区', tagline: COMMON_TAG, title: '企业 AI 转型快速诊断', level: 'A', score: 80,
    bg: '企业打电话问“我们怎么用 AI”，需要 20 分钟内给出靠谱建议。',
    reqs: ['用对话方式问 10 个以内的问题', '出诊断报告：现状、3 个可落地的智能体建议、工期和价格区间', '报告可下载'],
    criteria: [['20 分钟内出报告', 30], ['建议具体可落地', 35], ['价格区间有依据', 15], ['说明完整', 20]],
    red: ['不承诺收益数字']
  },
  32: {
    no: '32', slug: 'guest', art: 'guest', product: '数命 SPU 社区', tagline: COMMON_TAG, title: '巴公房子中英文住客助手', level: 'B', score: 60,
    bg: '外宾和选手住巴公房子，想知道入住、早餐、周边和这栋楼的历史。',
    reqs: ['中英文问答：入住、设施、周边、交通', '讲巴公房子历史，史实标出处', '需要人工时一键转前台'],
    criteria: [['20 问答对 ≥17 问', 35], ['英文自然', 25], ['转人工可用', 20], ['说明完整', 20]],
    red: ['不收集住客证件信息']
  },
  33: {
    no: '33', slug: 'capsule', art: 'capsule', product: '数命 SPU 社区', tagline: COMMON_TAG, title: 'Mark印时间胶囊：写给十年后的自己', level: 'B', score: 60,
    bg: '时间胶囊吉尼斯挑战里，很多人不知道写什么。',
    reqs: ['陪用户聊 3 分钟，帮他整理出一段写给十年后的话', '配一张图，生成可写入 NFC 卡的页面', '本人确认后才保存'],
    criteria: [['3 分钟内完成', 30], ['文字是用户自己的意思', 30], ['页面好看', 20], ['说明完整', 20]],
    red: ['内容只本人可见，公开须本人同意']
  },
  34: {
    no: '34', slug: 'coffee', art: 'coffee', product: '数命 SPU 社区', tagline: COMMON_TAG, title: '助残机器人咖啡厅远程上岗排班', level: 'B', score: 60,
    bg: '残疾人同胞在家远程操控机器人上岗，需要排班、培训和计时结算。',
    reqs: ['按每个人可工作的时段自动排班', '在线培训打卡和上岗计时', '界面支持读屏、大字、语音操作'],
    criteria: [['排班满足每人时段', 30], ['计时结算正确', 25], ['读屏和语音操作可用', 25], ['说明完整', 20]],
    red: ['不使用真实员工信息', '界面和文字尊重每一位员工']
  }
};

/** 每题的工作目录（帧、配音缓存、临时文件）和输出文件 */
export function paths(no) {
  const WORK = path.join(os.tmpdir(), `spu-video-${no}${DRY ? '' : '-final'}`); // 正式录和试录分开目录，互不清掉对方的帧
  // 成片默认放本项目的 提交视频/（不进仓库）；SPU_VIDEO_OUT 可以指到别的目录
  const OUT = path.join(process.env.SPU_VIDEO_OUT || path.join(ROOT, '提交视频'), DRY ? '预览' : '', `SAIG-${no}-演示视频${DRY ? '-试录' : ''}.mp4`);
  return { WORK, OUT, TTS_DIR: path.join(os.tmpdir(), 'spu-video-tts') };
}

/** must(条件, 说明)：口播 / 字幕里的数字、状态、提交号都要对照真实状态核对；不一致就抛错、不出片 */
export function makeMust() {
  const checks = [];
  const must = (cond, what) => {
    checks.push([!!cond, what]);
    console.log((cond ? '✓ ' : '✗ ') + what);
    if (!cond) throw new Error('核对失败：' + what);
  };
  return { checks, must };
}

/** 按锚点字符串找真实行号（文件改了也不会指错行） */
export function lineOf(file, needle, from = 1) {
  const lines = fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n');
  for (let i = from - 1; i < lines.length; i++) if (lines[i].includes(needle)) return i + 1;
  throw new Error(`${file} 里找不到「${needle}」`);
}

/** 本地 HEAD 与 GitHub 远端同名分支（直接 ls-remote，不看本地缓存） */
export function gitState() {
  const head = git(['rev-parse', 'HEAD']);
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
  let remote = '';
  try { remote = (git(['ls-remote', 'origin', `refs/heads/${branch}`]).split(/\s+/)[0] || '').trim(); } catch { /* 远端没有这个分支或连不上 */ }
  return { head, short: head.slice(0, 7), branch, remote, synced: !!remote && remote === head, ghUrl: `${REPO}/tree/${branch}${SUBDIR ? '/' + SUBDIR : ''}` };
}

/** Git 段的讲稿（{显示|读法}：提交号字幕照写，配音不逐字念）。g2 配 GitHub 页面，g2b 是打不开 GitHub 时只看本地画面的说法 */
export function gitLines(g) {
  return {
    g1: `代码用 Git 管理，这是本地项目目录里的 git log，当前分支 ${g.branch}，最新提交 {${g.short}|在这里}。`,
    g2: `{GitHub 公开仓库 ${g.branch} 分支的最新提交也是 ${g.short}，和本地一致。|GitHub 公开仓库这个分支的最新提交，和本地是同一个编号。}`,
    g2b: `{右边是远端 ${g.branch} 分支的最新提交，用 git ls-remote 直接问 GitHub，也是 ${g.short}，和本地一致。|右边是远端这个分支的最新提交，直接问过 GitHub，和本地是同一个编号。}`
  };
}

async function freePort(start) {
  for (let p = start; p < start + 40; p++) {
    const ok = await new Promise((res) => { const s = net.createServer().once('error', () => res(false)).once('listening', () => s.close(() => res(true))).listen(p, '0.0.0.0'); });
    if (ok) return p;
  }
  throw new Error('找不到空闲端口');
}

/**
 * 启动真实生产服务端：node server/index.mjs（dist/ 页面 + /api 模型与语音接口，监听局域网，手机扫码用局域网地址）。
 * 服务端自己从 .env 读 SAIG_API_KEY / VOLC_TTS_API_KEY；它的启动日志只写模型名和密钥来源，不含密钥。
 */
export async function startApp(port) {
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) throw new Error('没有 dist/：先运行 npm run build');
  port = await freePort(port);
  const child = spawn(process.execPath, ['server/index.mjs'], { cwd: ROOT, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('服务端 20 秒没有启动')), 20000);
    const tick = setInterval(() => { if (/语音\s/.test(out)) { clearTimeout(t); clearInterval(tick); resolve(); } }, 100);
    child.once('exit', (c) => { clearTimeout(t); clearInterval(tick); reject(new Error(`服务端退出（${c}）：${out.slice(-300)}`)); });
  });
  const pick = (re) => ((out.match(re) || [])[1] || '').trim();
  const app = {
    base: `http://127.0.0.1:${port}`,
    port,
    lan: pick(/手机扫码地址\s+(http:\/\/[\d.]+:\d+)/),
    model: pick(/模型\s+(.+)/),
    voice: pick(/语音\s+(.+)/),
    log: () => out,
    close: () => { try { child.kill(); } catch { /* 已退出 */ } }
  };
  process.once('exit', app.close);
  return app;
}

/* ───────── 页面自己的火山语音（#32 自动朗读、#34 语音播报）放进视频 ─────────
 * 录屏只录画面；页面在无头 Chrome 里播放的声音要单独放进音轨：
 *   截下页面 POST /api/tts 的真实返回（audio/mpeg），按页面 spu-tts 事件里 status=playing 的时刻放进时间轴。
 * 用法：const sp = appSpeech(st, WORK)（openStudio 之后、装页面之前调用）；
 *       触发朗读前先 await st.idle()（旁白讲完），触发后 await sp.done() 等页面读完，再讲下一句；
 *       st.stop() 之后、finish() 之前 await sp.addToVideo()。合成时两段声音不会叠在一起（后一段顺延），所以别让旁白和页面朗读重叠。 */
function audioSeconds(file) {
  const out = execFileSync('afinfo', [file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000 });
  const m = out.match(/estimated duration:\s*([\d.]+)/);
  if (!m) throw new Error('afinfo 没有给出时长：' + path.basename(file));
  return Number(m[1]);
}
export function appSpeech(st, WORK) {
  const dir = path.join(WORK, 'app-tts');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const events = [], clips = new Map(), pending = [];
  let n = 0;
  const key = (text, lang) => `${lang || 'auto'}|${text}`;
  st.page.context().addInitScript(() => {
    if (window.top === window || window.__spuTtsLog) return;
    window.__spuTtsLog = 1;
    window.addEventListener('spu-tts', (e) => console.log('[spu-tts]' + JSON.stringify(e.detail)));
  });
  st.page.on('console', (m) => {
    const s = m.text();
    if (!s.startsWith('[spu-tts]')) return;
    try { events.push({ t: Date.now() / 1000, ...JSON.parse(s.slice(9)) }); } catch { /* 忽略 */ }
  });
  st.page.on('response', (r) => {
    let u; try { u = new URL(r.url()); } catch { return; }
    if (u.pathname !== '/api/tts' || r.request().method() !== 'POST' || r.status() !== 200) return;
    let body = {}; try { body = r.request().postDataJSON() || {}; } catch { /* 忽略 */ }
    pending.push(r.body().then((b) => { const f = path.join(dir, `${++n}.mp3`); fs.writeFileSync(f, b); clips.set(key(body.text, body.lang), f); }).catch(() => {}));
  });
  return {
    events,
    /** 等页面开始朗读（最多 start 毫秒）再等它读完；返回这期间是否真的播放过 */
    async done({ start = 10000, max = 90000 } = {}) {
      const k = events.length, t0 = Date.now();
      while (Date.now() - t0 < start && !events.slice(k).some((e) => e.status === 'playing' || e.status === 'error')) await sleep(150);
      const t1 = Date.now();
      while (Date.now() - t1 < max) { const last = events[events.length - 1]; if (!last || last.status === 'idle' || last.status === 'error') break; await sleep(200); }
      await sleep(300);
      return events.slice(k).some((e) => e.status === 'playing');
    },
    /** 把页面播放过的每一段放进视频音轨（字幕不显示，画面上本来就有这句话）；返回放进去的段数 */
    async addToVideo() {
      await Promise.all(pending);
      let placed = 0;
      for (const e of events) {
        if (e.status !== 'playing' || !e.text) continue;
        const f = clips.get(key(e.text, e.lang));
        if (!f) { console.warn('⚠ 没截到这段页面朗读的音频：' + String(e.text).slice(0, 30)); continue; }
        st.cues.push({ file: f, t: e.t, dur: audioSeconds(f), text: '' });
        placed++;
      }
      st.cues.sort((a, b) => a.t - b.t);
      return placed;
    }
  };
}

/* ───────── 通用段落 ───────── */

/** 1 产品介绍 + 2 本地文件夹。focus 依次是 [[组, 讲稿], …]，组：fe / be / core / db / start */
export async function introSections(st, { title, focus }) {
  await st.chapter('1 · 产品介绍');
  await st.scene('a', '/__video/title.html');
  await st.sayAll(title);
  await st.chapter('2 · 本地文件夹：前端、后端、共享核心、数据存储、启动');
  const fold = await st.scene('a', '/__video/folder.html');
  await sleep(500);
  for (const [g, line] of focus) {
    await fold.evaluate((x) => window.focusGroup(x), g);
    await st.say(line);
  }
  await fold.evaluate(() => window.focusGroup(null));
}

/** 4 Git 与 GitHub：本地项目目录的 git log → 远端同一个提交。
 * 正式版（已推送）先在第三块幕布后台打开 GitHub 仓库页，找到提交号才切过去放大；GitHub 打不开或限流就不切，只讲本地画面右侧的远端提交号（git ls-remote 已核对）。
 * 试录（--dry）不打开 GitHub。 */
export async function gitSection(st, { g, lines, must }) {
  await st.chapter(`4 · Git 与 GitHub：本地提交 = 远端 ${g.branch}`);
  const gitp = await st.scene('a', '/__video/git.html');
  await sleep(400);
  await st.ring(gitp.locator('#headHash'));
  await st.say(lines.g1);
  await st.unring();
  const localOnly = async (why) => {
    if (why) console.warn('⚠ GitHub 页面不可用，Git 段只用本地画面：' + why);
    if (!g.synced) return;
    await st.ring(gitp.locator('#ghRemote'));
    await st.say(lines.g2b);
    await st.unring();
  };
  if (DRY || !g.synced) return localOnly(DRY ? '' : '本地还没有推送到远端');
  let hashOnGh;
  try {
    const gh = await st.frameOf('c');
    await gh.waitForLoadState('domcontentloaded', { timeout: 20000 });
    hashOnGh = gh.getByText(g.short, { exact: true }).first();
    await hashOnGh.waitFor({ state: 'visible', timeout: 20000 });
  } catch (e) {
    return localOnly(String(e.message || e).split('\n')[0].slice(0, 120));
  }
  await st.fit('c', true);
  await st.show('c');
  must(await hashOnGh.isVisible(), `GitHub 公开仓库页面显示最新提交 ${g.short}`);
  const hb = await st.sceneBox(hashOnGh);
  await st.zoom({ x: hb.x - 560, y: hb.y - 220, w: 1100, h: 460 });
  await st.ring(hashOnGh);
  await st.say(lines.g2);
  await st.unring();
  await st.unzoom(600);
}

/** 6 突出亮点 / 7 AI 使用与引用（slides 里的 listSlide） */
export async function listSection(st, chapter, slide, lines) {
  await st.chapter(chapter);
  await st.scene('a', `/__video/${slide}.html`);
  await st.sayAll(lines);
}

/** 合成 MP4 + 同名 .srt；正式版写 public/docs/<题号>/视频讲稿.md；抽帧到 WORK/thumbs */
export function finish({ st, no, OUT, WORK, checks, tts, title }) {
  const res = st.compose(OUT);
  console.log(probe(WORK, OUT));
  res.cues = res.cues.filter((c) => c.text);
  const last = res.cues[res.cues.length - 1];
  const dur = last ? last.t + last.dur : 0;
  if (dur > 300) console.warn(`⚠ 时长 ${dur.toFixed(0)} 秒，超过 5 分钟`);
  else if (dur > 240) console.warn(`⚠ 时长 ${dur.toFixed(0)} 秒，超过 4 分钟（建议 4 分钟内）`);
  const ts = (s, srt) => {
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
    return srt ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${x.toFixed(3).padStart(6, '0').replace('.', ',')}` : `${String(m).padStart(2, '0')}:${String(Math.floor(x)).padStart(2, '0')}`;
  };
  fs.writeFileSync(OUT.replace(/\.mp4$/, '.srt'), res.cues.map((c, i) => `${i + 1}\n${ts(c.t, 1)} --> ${ts(c.t + c.dur, 1)}\n${c.text}\n`).join('\n'));
  if (!DRY) {
    const doc = path.join(ROOT, 'public', 'docs', no, '视频讲稿.md');
    fs.writeFileSync(doc, `# 第 ${no} 题演示视频讲稿 · ${title}\n\n> 由 \`node scripts/video/q${no}.mjs\` 录制时自动生成；配音：豆包语音合成大模型 3.0（${tts.voice}）。视频是真实服务端 + 真实 SAIG 模型 + 真实 Chrome 的录屏，讲到的数字和提交号都在录制时核对过（${checks.length} 项全部通过）。成片：\`提交视频/${path.basename(OUT)}\`（不进仓库）。\n\n| 时间 | 讲解 |\n|---|---|\n` + res.cues.map((c) => `| ${ts(c.t)} | ${c.text.replace(/\|/g, '\\|')} |`).join('\n') + '\n');
    console.log('讲稿：' + doc);
  }
  const marks = [];
  for (let s = 3; s < dur; s += 10) marks.push(s);
  marks.push(Math.max(1, dur - 2));
  const dir = path.join(WORK, 'thumbs');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('抽帧：', thumbs(WORK, OUT, dir, marks).length, '张 →', dir);
  console.log(`完成：${OUT}（时长 ${dur.toFixed(0)} 秒，核对 ${checks.length} 项全部通过）`);
  return { dur, checks: checks.length };
}
