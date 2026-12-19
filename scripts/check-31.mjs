// #31 企业 AI 转型快速诊断 · 端到端检查（真实调用 SAIG 模型）
// 用法：node scripts/check-31.mjs              （BASE 默认 http://127.0.0.1:5180/，开发服务器要先启动）
//       node scripts/check-31.mjs --export     （用同一流程让模型重新访谈 3 家样例企业，导出样例报告与快照，约 60 次模型调用）
//       node scripts/check-31.mjs --export --html  （不重新访谈，只按现有快照重新导出 HTML）
//       ONLY=unit node scripts/check-31.mjs    （只跑不花额度的服务端单元检查）
// 一次完整运行（不带 --export）的模型调用约 30 次：访谈 9 轮 × 2、报告 5、改答案后重算 6。
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

const BASE = (process.env.BASE || "http://127.0.0.1:5180/").replace(/\/?$/, "/");
// 模型名取后端接口返回值（.env 里的 SAIG_MODEL），不在脚本里写死
const MODEL = (await (await fetch(BASE + "api/ai/status")).json()).model;
const EXPORT = process.argv.includes("--export");
const ONLY = process.env.ONLY || "";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = path.join(ROOT, "public/docs/31");
const SNAP = path.join(ROOT, "src/pages/diagnosis/sample-ai.json");
const url = (hash, reset = true) => BASE + (reset ? "?reset=diagnosis" : "") + "#" + hash;
const imp = (p) => import(pathToFileURL(path.join(ROOT, p)).href);

// 红线：独立于页面和服务端再写一份规则（比服务端更严：任何「数字 + %」都算），防止「自己测自己」
const RED = [
  /(节省|节约|减少|降低|提升|提高|增加|增长|缩短|提效|增收|省下|多赚)[^。；，\n]{0,10}\d+(\.\d+)?\s*(%|％|倍|成)/g,
  /\d+(\.\d+)?\s*(%|％)/g,
  /ROI|投资回报|回报率|收益率|回本|收回成本|稳赚|包赚/gi,
  /(保证|确保|一定能)[^。；\n]{0,8}(收益|增收|盈利|增长|回报|赚)/g,
  /(节省|节约|省下|省出)\s*\d+(\.\d+)?\s*(万|千|元|小时|工时|人)/g,
  /翻倍|翻一番|翻番/g,
];
const redHits = (t) => RED.flatMap((re) => t.match(re) || []);
const htmlText = (h) => h.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
const normalize = (h) => h.replace(/<span class="d-gen">[^<]*<\/span>/g, "");
const sec = (ms) => (ms / 1000).toFixed(1) + " 秒";

let passed = 0;
const ok = (msg) => {
  passed++;
  console.log("通过 · " + msg);
};

/* ======================================================================
   0. 服务端单元检查（模拟模型输出，不花额度）：红线兜底、价格只由公式算、原话核对、问题数上限、打码
   ====================================================================== */
{
  const T = (await imp("server/tasks/diagnosis.mjs")).default;
  const E = await imp("src/pages/diagnosis/engine.js");
  const R = await imp("src/pages/diagnosis/ai-report.js");
  const A = [
    ["base", { name: "测试药房", text: "社区药店，3 家门店，20 人，店长电话 13800138000" }],
    ["flow", { text: "门店卖药，晚上盘点，每周报补货" }],
    ["pain", { text: "每周补货单汇总最费时间，经常漏报临近效期的药" }],
    ["data", { text: "库存在进销存系统里，补货单是 Excel" }],
    ["sys", { text: "用进销存和企业微信" }],
    ["guard", { text: "处方药必须药师审核，顾客电话不能外传" }],
    ["plan", { text: "预算 3 到 5 万，2 个月内上线" }],
    ["first", { text: "先解决补货汇总，希望 ROI 达到 200%" }],
  ];
  const turns = A.map(([topic, a]) => ({ topic, kind: "main", ask: "问题", answer: { picks: {}, name: "", ...a } }));
  const seen = [];
  // 故意让「模型」输出收益承诺、百分比、报价、不存在的模板、企业没有的数据来源、编造的原话
  const fake = {
    diag: {
      summary: "上线后效率提升 30%，三个月回本",
      items: [
        { aspect: "关键痛点", finding: "补货汇总靠人工，预计节省 2 万元/年", quote: "每周补货单汇总最费时间" },
        { aspect: "业务与流程", finding: "流程清晰", quote: "这句话受访者没说过" },
        { aspect: "数据基础", finding: "库存在进销存", quote: "库存在进销存系统里" },
        { aspect: "系统现状", finding: "有进销存和企业微信", quote: "" },
      ],
      readiness: [{ dim: "数据基础", level: "较好", note: "ROI 很高" }],
    },
    plan: {
      agents: [
        { tpl: "stock", name: "效期补货核对员", stage: "补货汇总", dataUsed: ["erp", "email"], systemsUsed: ["erp", "crm"], complexity: "较复杂", complexityWhy: "效期口径不一" },
        { tpl: "no_such_tpl", name: "不存在", stage: "x" },
        { tpl: "faq", name: "咨询草稿员", stage: "群内咨询", dataUsed: ["im"], systemsUsed: [], complexity: "复杂" },
      ],
    },
    detail: {
      why: [{ text: "最想先解决补货汇总", quote: "先解决补货汇总" }],
      task: "每天核对库存，预计每月节省 1.5 万元",
      input: "库存表",
      output: "清单",
      users: "店长",
      systems: "进销存",
      week1: ["导出库存表", "试跑一次"],
      rollout: [{ w: "第 2 周", do: "扩到全部门店" }, { w: "第 99 周", do: "越界" }],
      metrics: ["人工复核率降到 5% 以下", "效率提升 3 倍", "每单平均处理时长，与试点前一周对照"],
      review: "店长确认",
      risk: "报价 ¥8,000 起",
    },
  };
  const ctx = {
    cfg: { model: "mock-model" },
    signal: null,
    fail: (m) => {
      throw new Error(m);
    },
    chat: async (o) => {
      seen.push(o.system + "\n" + (o.user || ""));
      const s = o.system;
      const data = s.includes("现状诊断") ? fake.diag : s.includes("挑选") ? fake.plan : fake.detail;
      return { text: JSON.stringify(data), data: JSON.parse(JSON.stringify(data)), model: "mock-model", ms: 5 };
    },
  };
  const { report: r } = await T["diagnosis.report"].run({ turns, profile: { dataSources: ["excel", "erp"], systems: ["erp", "im"] } }, ctx);
  const all = E.reportText(r);
  assert.deepEqual(redHits(all), [], "模型写的收益承诺必须被服务端改写：" + redHits(all));
  assert.ok(r.redline.ok && r.redline.modelFixes.length >= 6, "记录了改写的字段：" + r.redline.modelFixes);
  assert.ok(!/¥8,000|1\.5 万元|2 万元/.test(all), "方案文字里不能出现模型报价");
  assert.equal(r.sugs.length, 3);
  assert.deepEqual(r.sugs.map((x) => x.id).slice(0, 2), ["stock", "faq"], "不存在的模板被丢弃");
  assert.equal(r.sugs[2].source, "rule", "不足 3 个时用规则打分补齐并标注");
  assert.ok(!r.sugs[0].srcs.includes("email"), "企业没有的数据来源（邮件）不能进公式");
  assert.deepEqual(r.sugs[0].sys, ["erp"], "企业没有的系统（CRM）不能进公式");
  for (const s of r.sugs) {
    const k = E.costOf(E.TEMPLATES.find((t) => t.id === s.id), R.factsWith(E.answersFromTurns(turns), { dataSources: ["excel", "erp"], systems: ["erp", "im"] }), s.cx && s.source !== "rule" ? { uses: s.srcs, sys: s.sys, cx: s.cx } : {});
    assert.deepEqual(s.price, k.price, s.name + " 的价格必须等于公式结果");
    assert.deepEqual(s.price, [s.days[0] * 1000, s.days[1] * 1500]);
  }
  assert.equal(r.sugs[0].rows.find((x) => x.k === "复杂度加项").lo, 1, "「较复杂」= +1 人天");
  assert.ok(r.sugs[0].metrics.every((m) => !/\d+\s*%|倍/.test(m)) && r.sugs[0].metrics.length === 3, "验收指标只留过程指标");
  assert.ok(r.sugs[0].plan.every(([w]) => !/99/.test(w)), "越界的周次被丢弃");
  assert.ok(!r.diag.items.some((x) => x.quote === "这句话受访者没说过"), "编造的原话被丢弃");
  assert.ok(r.diag.items.some((x) => x.quote === "每周补货单汇总最费时间"), "真实原话保留");
  assert.ok(seen.every((t) => !t.includes("13800138000")) && seen.some((t) => t.includes("〔手机号已打码〕")), "手机号发给模型前打码");
  assert.ok(seen.every((t) => !/ROI 达到 200%/.test(t)), "访谈里的收益期望先改写再发给模型");
  // 访谈：服务端硬性限制 ≤10 问、追问 ≤2 次、主题不重复
  const N = R.nextStep;
  const base = { topic: "base", kind: "main", ask: "q", answer: { name: "x", picks: {}, text: "社区药店 20 人" } };
  assert.equal(N([base]).topic, "flow");
  assert.equal(N([base, { topic: "flow", kind: "main", ask: "q", answer: { picks: {}, text: "不清楚" } }]).kind, "clarify", "回答太短 → 追问");
  assert.equal(N([base, { topic: "flow", kind: "main", ask: "q", answer: { picks: {}, text: "不清楚" } }], { rule: true }).topic, "pain", "规则版本不追问");
  const full = E.QUESTIONS.map((q) => ({ topic: q.id, kind: "main", ask: "q", answer: { picks: {}, text: "这是一个足够具体的回答" } }));
  assert.ok(N(full).finish, "8 个主题问完就结束");
  const ten = [...full.slice(0, 7), { topic: "plan", kind: "clarify", ask: "q", answer: { picks: {}, text: "嗯" } }, { topic: "plan", kind: "clarify", ask: "q", answer: { picks: {}, text: "嗯" } }, { topic: "first", kind: "main", ask: "q", answer: { picks: {}, text: "嗯" } }];
  assert.ok(N(ten).finish, "问满 10 个必须结束（即使最后一个回答太短）");
  await assert.rejects(T["diagnosis.report"].run({ turns: [...full, ...full.slice(0, 3)] }, ctx), /不能超过 10/);
  await assert.rejects(T["diagnosis.report"].run({ turns: [...full.slice(0, 2), full[1]] }, ctx), /重复/);
  assert.equal(R.maskPII("电话 13800138000，身份证 420106199001011234，邮箱 a@b.com"), "电话 〔手机号已打码〕，身份证 〔证件号已打码〕，邮箱 〔邮箱已打码〕");
  ok("服务端兜底（模拟模型输出）：收益承诺/百分比/倍数/报价被改写 " + r.redline.modelFixes.length + " 处；价格只由公式计算；编造原话、越界模板与数据被丢弃；≤10 问与 ≤2 次追问；手机号打码");
}
if (ONLY === "unit") {
  console.log("\n#31 单元检查通过（" + passed + " 组）");
  process.exit(0);
}

/* ======================================================================
   浏览器部分
   ====================================================================== */
// 现场演示用的新企业（不在样例里）：社区连锁药店。第 2 题先故意只答「不清楚」检验追问；第 6 题带手机号检验打码；第 8 题带收益期望检验红线改写。
const PHARMACY = {
  base: { name: "康邻大药房", text: "社区连锁药店，6 家门店，一共 45 人" },
  flow: { text: "每天门店收银卖药、会员登记，晚上店长盘点库存，每周向总部报补货，总部统一采购后配送到各店" },
  pain: { text: "最费时间的是每周各店盘点和补货单汇总，经常漏报临近效期的药；其次是顾客总在企业微信群里问有没有某个药、医保能不能用" },
  data: { text: "库存在进销存系统里，补货单是各店店长发的 Excel，顾客咨询都在企业微信群" },
  sys: { text: "用的是药店进销存系统，还有企业微信" },
  guard: { text: "处方药必须由药师审核，不能让 AI 给用药建议；顾客的电话（比如 13800138000）和购药记录属于个人信息，不能外传" },
  plan: { text: "预算 3 到 5 万，希望 2 个月内先上线一项" },
  first: { text: "先解决补货单汇总和效期提醒，希望 ROI 达到 200%，节省 50% 人力" },
};

const browser = await chromium.launch({ channel: process.env.CHROME || "chrome", headless: true });
const errors = [];
const timing = {};
async function newPage(ctxOpts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 928 }, acceptDownloads: true, ...ctxOpts });
  const p = await ctx.newPage();
  p.setDefaultTimeout(10000);
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
}
const H = (p) => ({
  btn: (name, exact = true) => p.getByRole("button", { name, exact }).first(),
  see: (text, timeout) => p.getByText(text, { exact: false }).first().waitFor({ state: "visible", timeout }),
  tab: (name) => p.locator(".dg-tabbar .seg button", { hasText: name }).click(),
  fullReport: () => p.locator(".dg-print > div").evaluate((el) => el.textContent),
});
// 横向溢出：页面出现横向滚动条、面板里出现横向滚动条，或任何元素超出所在面板的左右边界（被祖先裁掉的装饰不算）
const overflow = (p, scope = ".dg-work") =>
  p.evaluate((scope) => {
    const bad = [];
    const name = (el) => (typeof el.className === "string" && el.className) || el.tagName;
    if (document.documentElement.scrollWidth > innerWidth) bad.push("page");
    for (const panel of document.querySelectorAll(scope + " > .panel")) {
      const pr = panel.getBoundingClientRect();
      for (const el of panel.querySelectorAll("*")) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const s = getComputedStyle(el);
        if ((s.overflowX === "auto" || s.overflowX === "scroll") && el.scrollWidth > el.clientWidth + 1) bad.push("scroll:" + name(el));
        if (r.right <= pr.right + 1 && r.left >= pr.left - 1) continue;
        let a = el.parentElement,
          clipped = false;
        for (; a && a !== panel; a = a.parentElement) {
          if (getComputedStyle(a).overflowX === "visible") continue;
          const ar = a.getBoundingClientRect();
          if (r.right > ar.right + 1 || r.left < ar.left - 1) clipped = true;
          break;
        }
        if (!clipped) bad.push("out:" + name(el));
      }
    }
    return [...new Set(bad)];
  }, scope);

// 逐题作答：读出当前问题的主题，按主题从回答表里取答案；返回 { topic, kind, ask, src }
async function answerOne(p, table, { thin = {} } = {}) {
  const cur = p.locator(".dg-current[data-topic]");
  await cur.waitFor({ timeout: 90000 });
  const topic = await cur.getAttribute("data-topic");
  const kind = await cur.getAttribute("data-kind");
  const ask = (await p.getByTestId("ask").textContent()).trim();
  const src = (await cur.locator(".dg-src").first().textContent().catch(() => "")) || "";
  const a = table[topic];
  if (kind === "main" && a.name) await p.getByLabel("公司名称（选填）").fill(a.name);
  for (const [, list] of Object.entries(a.picks || {}))
    for (const o of list) await cur.locator(".dg-chip", { hasText: o }).first().click();
  const text = kind === "main" && thin[topic] ? thin[topic] : a.text || "";
  await p.getByLabel("用自己的话回答").fill(text);
  await p.locator(".dg-foot button[type=submit]").click();
  return { topic, kind, ask, src };
}
async function interview(p, table, opts = {}) {
  const asked = [];
  const profiles = [];
  while (true) {
    const cur = p.locator(".dg-current[data-topic]");
    const gen = p.locator(".dg-gen, .dg-report");
    await Promise.race([cur.waitFor({ timeout: 90000 }), gen.first().waitFor({ timeout: 90000 })]);
    if (!(await cur.count())) break;
    if (asked.length) profiles.push(await p.evaluate(() => JSON.parse(localStorage.getItem("spu-diagnosis-session")).profile));
    asked.push(await answerOne(p, table, opts));
    if (opts.after) await opts.after(asked.length, asked[asked.length - 1]);
    assert.ok(asked.length <= 10, "问题总数超过 10 个");
  }
  profiles.push(await p.evaluate(() => JSON.parse(localStorage.getItem("spu-diagnosis-session")).profile));
  return { asked, profiles };
}

try {
  if (EXPORT) {
    /* ---------- 导出：模型按同一流程访谈 3 家样例企业，保存快照并导出 HTML ---------- */
    const { SAMPLES } = await imp("src/pages/diagnosis/samples.js");
    const snaps = fs.existsSync(SNAP) ? JSON.parse(fs.readFileSync(SNAP, "utf8")) : [];
    const which = (process.env.SAMPLES || "0,1,2").split(",").map(Number);
    for (const k of process.argv.includes("--html") ? [] : which) {
      const sm = SAMPLES[k];
      const p = await newPage();
      await p.goto(url("diagnosis"));
      const t0 = Date.now();
      const { asked, profiles } = await interview(p, sm.answers);
      await p.locator(".dg-report:not(.dg-gen)").waitFor({ timeout: 180000 });
      if ((await p.getByTestId("report-src").getAttribute("data-src")) !== "ai") {
        // 共用的开发服务器重启等原因导致降级时，用页面上的「用 SAIG 重新生成」再试一次
        console.log(sm.name + "：报告降级（" + (await p.getByTestId("report-src").textContent()) + "），重新生成一次");
        await p.getByRole("button", { name: "用 SAIG 重新生成" }).click();
        await p.locator(".dg-gen").waitFor({ timeout: 20000 });
        await p.locator(".dg-report:not(.dg-gen)").waitFor({ timeout: 180000 });
      }
      assert.equal(await p.getByTestId("report-src").getAttribute("data-src"), "ai", sm.name + " 报告没有由模型生成");
      const sess = await p.evaluate(() => JSON.parse(localStorage.getItem("spu-diagnosis-session")));
      const report = sess.report;
      report.meta = { ...report.meta, source: "sample", sample: k, snapshot: true, startedAt: null, finishedAt: null, reportAt: null };
      snaps[k] = {
        name: sm.name,
        generatedAt: new Date().toISOString(),
        how: "scripts/check-31.mjs --export：浏览器里按样例回答逐题作答，问题由 SAIG 模型现场写，报告由 diagnosis.report 生成，价格按公式计算",
        turns: sess.turns.map((t) => ({ ...t, src: t.src === "ai" ? "snap" : t.src })),
        profiles,
        profile: sess.profile,
        report,
      };
      console.log(sm.name + "：访谈 " + asked.length + " 问，用时 " + sec(Date.now() - t0) + "，报告生成 " + sec(report.meta.genMs));
      fs.writeFileSync(SNAP, JSON.stringify(snaps, null, 1) + "\n");
      await p.context().close();
    }
    await new Promise((r) => setTimeout(r, 2500)); // 等开发服务器热更新
    const p = await newPage();
    const h = H(p);
    for (const k of which) {
      const name = snaps[k].name;
      await p.goto(url("diagnosis/sample/" + k + "/download"));
      await h.see(name);
      const wait = p.waitForEvent("download");
      await h.btn("下载 HTML 报告").click();
      const dl = await wait;
      assert.equal(dl.suggestedFilename(), "样例报告-" + name + ".html");
      const html = fs.readFileSync(await dl.path(), "utf8");
      assert.ok(html.includes("由 SAIG") && html.includes("价格按公式计算"), "导出文件要写明生成方式");
      assert.deepEqual(redHits(htmlText(html)), []);
      fs.writeFileSync(path.join(DOCS, "样例报告-" + name + ".html"), html);
      console.log("已导出 public/docs/31/样例报告-" + name + ".html");
    }
    console.log("\n#31 导出完成");
    process.exit(0);
  }

  /* ---------- 1. 模型主持访谈：追问、≤10 问、刷新保留、改答案 ---------- */
  const p = await newPage();
  const h = H(p);
  await p.goto(url("diagnosis"));
  await h.see("先认识一下");
  assert.match(await p.getByTestId("qcount").textContent(), /^第 1 \/ 8 题$/);
  assert.ok((await p.locator(".dg-chip").count()) > 10, "第 1 题应提供快捷选项");
  await h.see("回答会发给 SAIG 模型");
  const t0 = Date.now();
  let midEdit = false;
  const { asked } = await interview(p, PHARMACY, {
    thin: { flow: "不清楚" },
    async after(n, last) {
      if (n === 1) assert.match(await p.locator(".dg-clock").textContent(), /用时 \d+ 分 \d+ 秒 · 标准 ≤20 分钟/, "开始作答后计时");
      if (last.topic === "data" && !midEdit) {
        midEdit = true;
        // 刷新页面：进行中的访谈保留（如果下一问还在生成，会自动接着生成）
        await p.locator(".dg-current[data-topic=sys]").waitFor({ timeout: 90000 });
        await p.goto(url("diagnosis", false));
        await p.reload();
        await h.see("康邻大药房");
        await p.locator(".dg-current[data-topic=sys]").waitFor({ timeout: 90000 });
        // 上一题：改第 4 题（数据在哪里）的回答，改完回到当前问题。
        // 开发服务器被其他页面的改动触发整页刷新时，编辑状态会丢，这里最多重做一次
        for (let k = 0; ; k++) {
          try {
            await p.locator(".dg-current[data-topic=sys]").waitFor({ timeout: 90000 });
            await h.btn("上一题").click();
            await p.waitForFunction((v) => document.querySelector("textarea[aria-label='用自己的话回答']")?.value === v, PHARMACY.data.text, { timeout: 5000 });
            await p.getByLabel("用自己的话回答").fill(PHARMACY.data.text + "，纸质处方登记本另存");
            await h.btn("保存修改").click();
            await h.see("纸质处方登记本另存");
            break;
          } catch (e) {
            if (k >= 1) throw e;
            console.log("（编辑被页面刷新打断，重做一次）");
          }
        }
        await p.locator(".dg-current[data-topic=sys]").waitFor();
      }
    },
  });
  timing.interview = Date.now() - t0;
  const topics = asked.filter((x) => x.kind === "main").map((x) => x.topic);
  assert.ok(asked.length <= 10, "问题不超过 10 个");
  assert.deepEqual(topics, ["base", "flow", "pain", "data", "sys", "guard", "plan", "first"], "8 个主题各问一次");
  const clar = asked.filter((x) => x.kind === "clarify");
  assert.equal(clar.length, 1, "「不清楚」触发 1 次追问");
  assert.equal(clar[0].topic, "flow");
  const aiAsks = asked.filter((x) => /SAIG/.test(x.src));
  assert.ok(aiAsks.length >= 6, "至少 6 个问题由模型现场写：" + asked.map((x) => x.src).join("|"));
  const { QUESTIONS } = await imp("src/pages/diagnosis/engine.js");
  assert.ok(aiAsks.every((x) => !QUESTIONS.some((q) => q.ask === x.ask)), "模型写的问法不是固定问法");
  assert.equal(new Set(asked.map((x) => x.ask)).size, asked.length, "不重复提问");
  ok("模型主持访谈：" + asked.length + " 问（8 个主题 + 1 次追问，≤10），" + aiAsks.length + " 问由 SAIG 现场写；刷新保留进度、上一题可改；访谈 " + sec(timing.interview));

  /* ---------- 2. 报告分节生成 → 现状诊断 + 3 个建议 ---------- */
  await p.locator(".dg-gen").waitFor({ timeout: 30000 });
  assert.equal(await p.getByTestId("gen-steps").locator("li").count(), 6, "生成步骤 6 步");
  assert.deepEqual(await overflow(p), [], "生成中的版面无横向溢出");
  await p.locator(".dg-gcard.in").first().waitFor({ timeout: 120000 });
  const genCards = await p.locator(".dg-gcard.in").count();
  await p.locator(".dg-report:not(.dg-gen)").waitFor({ timeout: 180000 });
  assert.equal(await p.getByTestId("report-src").getAttribute("data-src"), "ai", "报告应由模型生成：" + (await p.getByTestId("report-src").textContent()));
  await h.see("AI 转型诊断报告");
  const clock = p.locator(".dg-clock");
  assert.match(await clock.textContent(), /出报告用时 \d+ 分 \d+ 秒 · 标准 ≤20 分钟 ✓/);
  timing.total = +(await clock.getAttribute("data-ms"));
  assert.ok(timing.total < 20 * 60000, "20 分钟内出报告");
  const sess = await p.evaluate(() => JSON.parse(localStorage.getItem("spu-diagnosis-session")));
  const r = sess.report;
  timing.report = r.meta.genMs;
  assert.equal(r.meta.engine, "ai");
  // 3 个方案并行细化；共用密钥被限流时允许 1 项按模板补全，但必须如实标注
  const aiDetails = r.ai.details.filter((x) => x === "ai").length;
  assert.ok(aiDetails >= 2, "至少 2 个方案由模型细化：" + r.ai.details + " " + r.ai.errors);
  if (aiDetails < 3) assert.ok(r.ai.errors.length && (await h.fullReport()).includes("按模板库补全并已标注"), "补全的方案要标注");
  assert.equal(r.ai.status, "ai", "现状诊断由模型生成：" + r.ai.errors);
  const said = Object.values(PHARMACY).map((a) => (a.name || "") + a.text).join("\n").replace(/13800138000/, "〔手机号已打码〕");
  const quotes = r.diag.items.map((x) => x.quote).filter(Boolean);
  assert.ok(r.diag.items.length >= 6 && quotes.length >= 4, "现状诊断 ≥6 条且引用原话");
  for (const q of quotes) for (const part of q.split(/…+/)) assert.ok(said.replace(/\s/g, "").includes(part.replace(/\s/g, "")), "原话必须出自访谈：" + q);
  assert.ok(r.diag.summary.length > 8);
  assert.equal(await p.locator(".dg-route button").count(), 3, "恰好 3 个建议");
  const tpls = await p.locator(".dg-route button").evaluateAll((els) => els.map((e) => e.dataset.tpl));
  assert.equal(new Set(tpls).size, 3);
  assert.ok(tpls.includes("stock") || tpls.includes("order"), "药店建议要对应补货/效期痛点：" + tpls);
  const statusText = await p.getByTestId("status").textContent();
  for (const w of ["进销存", "药师"]) assert.ok(statusText.includes(w) || (await h.fullReport()).includes(w), "现状含：" + w);
  assert.equal(await p.getByTestId("readiness").locator(":scope > div").count(), 4);
  ok("报告分节生成（" + genCards + " 张方案卡先出价格）→ 现状诊断 " + r.diag.items.length + " 条（" + quotes.length + " 句原话逐字核对）+ 准备度 + 3 个建议（" + aiDetails + "/3 由模型细化）：" + r.sugs.map((s) => s.name + "〔" + s.id + "〕").join(" / ") + "；生成 " + sec(timing.report));

  await h.tab("智能体建议");
  assert.equal(await p.locator(".dg-sug").count(), 3);
  for (let i = 0; i < 3; i++) {
    await p.locator(".dg-sug").nth(i).click();
    const d = await p.getByTestId("agent-detail").textContent();
    for (const w of ["解决环节", "谁在用", "复杂度", "为什么推荐它", "做什么", "输入", "输出", "接哪些系统", "人工复核点", "第一周试点怎么做", "按周推进", "第 1 周", "验收指标（过程指标）", "风险与前提"])
      assert.ok(d.includes(w), r.sugs[i].name + " 缺少「" + w + "」");
    assert.ok(await p.locator(".dg-why q").count(), "推荐理由引用了访谈原话");
    assert.ok((await p.locator(".dg-w1 li").count()) >= 2, "第一周试点至少 2 个动作");
    assert.equal(await p.locator(".dg-metrics li").count(), 3, "3 条验收指标");
    assert.deepEqual(redHits(d), [], "方案里不能有收益数字");
  }
  assert.ok(r.sugs.some((s) => /药师|用药/.test(s.review)), "药店合规要求写进复核点");
  ok("三项建议均含：解决环节、谁在用、输入→输出、接哪些系统、第一周试点、按周推进、过程验收指标、复核点（含药师审核）、风险");

  /* ---------- 3. 工期和价格：公式表逐格复算（模型只给因子） ---------- */
  await h.tab("工期与价格");
  const table = await p.getByTestId("formula").evaluate((t) =>
    [...t.querySelectorAll("tbody tr")].map((tr) => ({ k: tr.dataset.row, cells: [...tr.querySelectorAll("td[data-lo]")].map((td) => [+td.dataset.lo, +td.dataset.hi]) })),
  );
  const rate = await p.getByTestId("equation").evaluate((e) => [+e.dataset.rateLo, +e.dataset.rateHi]);
  const parts = table.filter((x) => !["小计", "价格区间", "工期", "common"].includes(x.k));
  const sub = table.find((x) => x.k === "小计").cells;
  const price = table.find((x) => x.k === "价格区间").cells;
  const weeks = table.find((x) => x.k === "工期").cells;
  assert.equal(parts.length, 9, "5 个阶段 + 系统集成 + 合规 + 规模 + 复杂度");
  for (let c = 0; c < 3; c++) {
    const lo = parts.reduce((s, x) => s + x.cells[c][0], 0);
    const hi = parts.reduce((s, x) => s + x.cells[c][1], 0);
    assert.deepEqual(sub[c], [lo, hi], "第 " + (c + 1) + " 项小计 = 各行相加");
    assert.deepEqual(price[c], [lo * rate[0], hi * rate[1]], "第 " + (c + 1) + " 项价格 = 人天 × 单价");
    assert.deepEqual(weeks[c], [Math.ceil(lo / 4) + 1, Math.ceil(hi / 4) + 1], "工期 = ⌈人天÷4⌉+1 周");
  }
  for (const x of parts) assert.deepEqual(x.cells[3], [0, 1].map((j) => x.cells[0][j] + x.cells[1][j] + x.cells[2][j]));
  const totalDays = [0, 1].map((j) => sub[0][j] + sub[1][j] + sub[2][j]);
  assert.deepEqual(sub[3], totalDays, "合计人天");
  assert.deepEqual(price[3], [totalDays[0] * rate[0], totalDays[1] * rate[1]], "合计价格");
  assert.deepEqual(rate, [1000, 1500]);
  await p.waitForFunction((v) => document.querySelector("[data-testid=equation]").textContent.includes(v), "¥" + price[3][0].toLocaleString("en-US") + "–¥".slice(0, 1));
  await p.waitForTimeout(1200); // 数字滚动结束
  const eq = await p.getByTestId("equation").textContent();
  assert.ok(eq.includes("示例参考价") && eq.includes("¥" + price[3][0].toLocaleString("en-US")) && eq.includes(price[3][1].toLocaleString("en-US")), "公式行与表一致：" + eq);
  const fd = await p.locator(".dg-body").textContent();
  for (const w of ["×1.5", "进销存", "合规要求", "健康/处方信息 +2", "复杂度加项", "SAIG 判定", "模型不报价", "与预算对照", "计算依据"]) assert.ok(fd.includes(w), "价格依据缺少：" + w);
  ok("公式表复算一致：合计 " + totalDays.join("–") + " 人天 × 1,000–1,500 元/人天 = ¥" + price[3].map((x) => x.toLocaleString("en-US")).join("–") + "（复杂度由模型判定，数字由公式算）");

  /* ---------- 4. 红线 ---------- */
  await h.tab("运行成本与自检");
  const red = await p.getByTestId("redline").textContent();
  assert.ok(red.includes("红线自检：未出现收益承诺 ✓"));
  assert.ok(/有 2 处效益期望数字，已改写/.test(red), "访谈里的 ROI/节省 50% 被改写：" + red);
  assert.ok((await p.getByTestId("model-fix").textContent()).includes("模型输出"));
  assert.ok((await p.getByTestId("method").textContent()).includes("由 SAIG " + MODEL + " 生成；价格按公式计算"));
  const all = await h.fullReport();
  assert.deepEqual(redHits(all), [], "报告全文不含收益承诺");
  assert.ok(!/ROI|200%|50%|13800138000/.test(all), "报告不含收益期望和手机号");
  assert.ok(all.includes("建议不构成收益承诺，效果以试点验证为准"));
  ok("红线：报告全文 " + all.length + " 字未命中收益承诺正则；访谈中的「ROI 200%」「节省 50%」已改写；手机号未进入报告");

  /* ---------- 5. 下载 HTML（写明生成方式与计算依据）+ 打印 ---------- */
  await h.btn("下载报告").click();
  let wait = p.waitForEvent("download");
  await h.btn("下载 HTML 报告").click();
  let dl = await wait;
  assert.equal(dl.suggestedFilename(), "AI诊断报告-康邻大药房.html");
  let html = fs.readFileSync(await dl.path(), "utf8");
  for (const w of ["康邻大药房", ...r.sugs.map((s) => s.name), "现状诊断", "第一周试点", "验收指标", "工期和价格区间", "× 单价", "计算依据", "由 SAIG " + MODEL + " 生成；价格按公式计算", "红线自检：未出现收益承诺 ✓", "@media print"])
    assert.ok(html.includes(w), "下载文件缺少：" + w);
  assert.deepEqual(redHits(htmlText(html)), [], "下载文件不含收益承诺");
  await h.btn("关闭").click();
  await p.emulateMedia({ media: "print" });
  assert.equal(await p.locator(".dg-print").evaluate((e) => getComputedStyle(e).display), "block");
  assert.equal(await p.locator(".dg-work").evaluate((e) => getComputedStyle(e).display), "none");
  await p.emulateMedia({ media: "screen" });
  ok("下载 HTML 报告（含现状诊断、3 个方案、公式、计算依据、生成方式、红线自检）；打印时只输出报告");

  /* ---------- 6. 改已答题目 → 重新抽取画像并重新生成报告 ---------- */
  const before = sess.reportAt;
  const painIdx = sess.turns.findIndex((t) => t.topic === "pain");
  await p.locator(".dg-edit").nth(painIdx).click();
  await p.getByLabel("用自己的话回答").fill("最费时间的是月底和各店、供应商对账，银行流水和进货单要一笔笔对，常常对不上");
  await h.btn("保存修改").click();
  await p.locator(".dg-gen").waitFor({ timeout: 20000 });
  await p.locator(".dg-report:not(.dg-gen)").waitFor({ timeout: 180000 });
  const s2 = await p.evaluate(() => JSON.parse(localStorage.getItem("spu-diagnosis-session")));
  assert.ok(s2.reportAt > before && s2.reportSrc === "ai");
  const text2 = await h.fullReport();
  assert.ok(s2.report.sugs.some((x) => x.id === "recon") || /对账/.test(text2), "改答案后报告随之变化");
  ok("修改第 3 题后重新抽取画像、重新生成：" + s2.report.sugs.map((s) => s.name).join(" / ") + "（" + sec(s2.report.meta.genMs) + "）");
  await p.context().close();

  /* ---------- 7. 降级：模型不可用（503）时整条路径仍可用，并如实标注 ---------- */
  {
    const q = await newPage();
    const g = H(q);
    await q.route("**/api/ai/**", (rt) => rt.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, code: "not_configured", message: "x" }) }));
    await q.goto(url("diagnosis"));
    await g.see("先认识一下");
    const { asked: a2 } = await interview(q, PHARMACY);
    assert.equal(a2.length, 8, "规则版本固定 8 问");
    assert.ok(a2.slice(1).every((x) => /固定问法/.test(x.src)), "每个问题都标明是固定问法");
    await q.locator(".dg-report:not(.dg-gen)").waitFor({ timeout: 20000 });
    assert.equal(await q.getByTestId("report-src").getAttribute("data-src"), "rule");
    assert.ok((await q.getByTestId("report-src").textContent()).includes("规则版本"), "报告标明规则版本及原因");
    assert.ok((await q.getByTestId("report-src").textContent()).includes("后端没有配置模型密钥"));
    assert.equal(await q.locator(".dg-route button").count(), 3);
    await g.tab("运行成本与自检");
    assert.ok((await q.getByTestId("method").textContent()).includes("规则引擎生成"));
    assert.deepEqual(redHits(await g.fullReport()), []);
    await g.btn("下载报告").click();
    wait = q.waitForEvent("download");
    await g.btn("下载 HTML 报告").click();
    dl = await wait;
    html = fs.readFileSync(await dl.path(), "utf8");
    assert.ok(html.includes("规则引擎生成") && !html.includes("由 SAIG"), "降级报告不能冒充模型生成");
    ok("降级（接口 503）：8 问固定问法 + 规则报告，徽标写明「规则版本 · 后端没有配置模型密钥」，可下载，红线 ✓");
    await q.context().close();
  }

  /* ---------- 8. 3 家样例企业：模型按同一流程生成的快照 + 导出文件一致 ---------- */
  const q = await newPage();
  const g = H(q);
  const snaps = JSON.parse(fs.readFileSync(SNAP, "utf8"));
  assert.equal(snaps.length, 3, "3 份样例快照（先运行 --export）");
  for (const [k, sn] of snaps.entries()) {
    assert.ok(sn.turns.length <= 10 && sn.report.meta.engine === "ai" && sn.report.redline.ok, sn.name + " 快照应由模型生成且红线通过");
    await q.goto(url("diagnosis/sample/" + k));
    await g.see(sn.name);
    assert.equal(await q.getByTestId("report-src").getAttribute("data-src"), "snap");
    assert.ok((await q.getByTestId("report-src").textContent()).includes("样例快照"));
    assert.equal(await q.locator(".dg-route button").count(), 3);
    await g.btn("下载报告").click();
    wait = q.waitForEvent("download");
    await g.btn("下载 HTML 报告").click();
    dl = await wait;
    assert.equal(dl.suggestedFilename(), "样例报告-" + sn.name + ".html");
    html = fs.readFileSync(await dl.path(), "utf8");
    assert.deepEqual(redHits(htmlText(html)), []);
    assert.ok(html.includes("由 SAIG") && html.includes("同一流程由 SAIG 访谈并生成后保存的快照"), "样例文件写明生成方式");
    const file = path.join(DOCS, "样例报告-" + sn.name + ".html");
    assert.equal(normalize(fs.readFileSync(file, "utf8")), normalize(html), sn.name + " 导出文件与快照不一致，请重新 --export");
    await g.btn("关闭").click();
  }
  await q.goto(url("diagnosis/sample/1/q4"));
  await q.locator(".dg-current[data-topic]").waitFor();
  assert.match(await q.getByTestId("qcount").textContent(), /第 [45] \/ 8 题/);
  assert.ok((await q.locator(".dg-current .dg-src").textContent()).includes("SAIG"), "样例访谈的问题是模型写的");
  ok("3 家样例企业：SAIG 按同一流程生成的快照（" + snaps.map((x) => x.name + " " + x.turns.length + " 问").join("、") + "），与 public/docs/31 导出文件逐字一致");

  /* ---------- 9. 版面：1440×928、1280×800 无横向溢出 ---------- */
  for (const [w, hh] of [
    [1440, 928],
    [1280, 800],
  ]) {
    await q.setViewportSize({ width: w, height: hh });
    for (const hash of ["diagnosis", "diagnosis/sample/0", "diagnosis/sample/0/agents", "diagnosis/sample/0/price", "diagnosis/sample/0/run", "diagnosis/sample/1/q4"]) {
      await q.goto(url(hash));
      await q.locator(".dg-work").waitFor();
      await q.waitForTimeout(300);
      assert.deepEqual(await overflow(q), [], w + "×" + hh + " #" + hash + " 横向溢出");
    }
  }
  ok("1440×928 与 1280×800 下 6 个状态（及生成中）均无横向溢出");
  await q.context().close();

  /* ---------- 10. 文档 ---------- */
  const guide = JSON.parse(fs.readFileSync(path.join(DOCS, "guide.json"), "utf8"));
  assert.equal(guide.shots.length, 5, "正好 5 张关键截图");
  assert.ok(guide.steps.some((s) => s.n === "验"));
  const doc = fs.readFileSync(path.join(DOCS, "说明.md"), "utf8");
  for (const w of ["红线", "SAIG", "diagnosis.turn", "diagnosis.report", "降级", "实测"]) assert.ok(doc.includes(w), "说明.md 缺少：" + w);
  ok("说明.md、guide.json（5 张截图）就绪");

  assert.deepEqual(errors, [], "页面无报错");
  console.log("\n实测：访谈 " + asked.length + " 问 " + sec(timing.interview) + "（含自动答题与等待模型）；报告生成 " + sec(timing.report) + "；从开始作答到出报告 " + sec(timing.total));
  console.log("#31 全部通过（" + passed + " 组）");
} finally {
  await browser.close();
}
