// #30 市集摊主三句话开店 · 端到端检查（通过页面真实调用 SAIG 模型）
// 用法：node scripts/check-30.mjs            BASE 默认 http://127.0.0.1:5180/，CHROME 默认 chrome
//      GEN=1 node scripts/check-30.mjs      用 market.build 重新生成 5 个样例店铺的 SAIG 快照（src/pages/market/samples-ai.js，5 次模型调用；
//                                           不做挑选：每家取第一次成功返回的结果，只有接口报错才重试）
// 一次完整检查约 20 次模型调用（上限 40）。判分按事实（价格、合计、有没有、没说的如实说），不比对整句。
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const BASE = (process.env.BASE || "http://127.0.0.1:5180/").replace(/#.*$/, "").replace(/\?.*$/, "");
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SHOPS = [
  ["s1", "小满陶作", ["斑点杯", "小花瓶", "杯垫", "茶盘"]],
  ["s2", "江滩皂坊", ["薰衣草手工皂", "柠檬手工皂", "礼盒装"]],
  ["s3", "花信小筑", ["满天星干花束", "玫瑰", "薰衣草干花", "尤加利叶"]],
  ["s4", "拾光银饰", ["银戒指", "耳钉", "素圈手链"]],
  ["s5", "半页书摊", ["老武汉明信片", "旧书", "手绘地图"]],
];
const HYPE = /最好|第一|纯天然|无添加|顶级|100%|百分百|绝对|治|祛|美白|保证/;
const ok = (t) => console.log("通过 · " + t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- GEN=1：重新生成样例快照 ---------- */
if (process.env.GEN) {
  const { SAMPLES } = await import("../src/pages/market/samples.js");
  const { ruleBuild } = await import("../src/pages/market/brain.js");
  const out = {};
  let same = 0;
  const keep = ({ missing, todo, hype, days, open, close, owner, trade, ...rest }) => rest;
  for (const s of SAMPLES) {
    for (let t = 0; t < 6 && !out[s.id]; t++) {
      const r = await fetch(BASE + "api/ai/task/market.build", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: { lines: s.lines } }),
      })
        .then((x) => x.json())
        .catch((e) => ({ ok: false, message: e.message }));
      // 不挑结果：接口成功就收下（商品数和规则版是否一致只记录、不筛选）；只有接口报错才等一会儿重试
      if (r.ok && r.shop) {
        out[s.id] = { shop: keep(r.shop), model: r.model, ms: r.ms, at: new Date().toISOString().slice(0, 10) };
        if (r.shop.items.length === ruleBuild(s.lines).items.length) same++;
      } else {
        console.log(`   ${s.id} 第 ${t + 1} 次请求出错（${r.code || ""} ${r.message || ""}），20 秒后重试`);
        await sleep(20000);
      }
    }
    assert(out[s.id], s.id + " 接口连续出错，生成失败");
    console.log(`   ${s.id} ${out[s.id].shop.name}：${out[s.id].shop.items.map((i) => i.n + " " + i.p).join("、")}（${out[s.id].ms} ms）`);
  }
  writeFileSync(
    ROOT + "src/pages/market/samples-ai.js",
    "// 5 个样例店铺的 SAIG 快照：用页面同一个任务 market.build（server/tasks/market.mjs）对样例三句话实际生成，\n" +
      "// 已过服务端红线核对；每家取第一次成功返回的结果，不做挑选。重新生成：GEN=1 node scripts/check-30.mjs（会真实调用模型 5 次）。\n" +
      "// 页面把它标成「快照 · 日期」（不是实时生成）；摊主点「编辑三句话」可以现场重新生成。\n" +
      "export const SNAP = " +
      JSON.stringify(out, null, 1) +
      ";\n",
  );
  console.log(`已写入 src/pages/market/samples-ai.js（商品数与规则版一致 ${same}/${SAMPLES.length} 家，只记录不筛选）`);
  process.exit(0);
}

const browser = await chromium.launch({ channel: process.env.CHROME || "chrome", headless: true });
const t0 = Date.now();
let calls = 0;
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 928 } });
  ctx.on("request", (r) => r.method() === "POST" && r.url().includes("/api/ai/task/") && calls++);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  // 共用的开发服务器在别的题改代码时会整页刷新，打断进行中的生成；这种情况下把这一步重做一次
  let reloads = 0;
  ctx.on("page", (pg) => pg.on("load", () => reloads++));
  p.on("load", () => reloads++);
  async function step(fn) {
    const r0 = reloads;
    try {
      return await fn();
    } catch (e) {
      if (reloads === r0) throw e;
      console.log("   （开发服务器热更新刷新了页面，重做这一步）");
      return await fn();
    }
  }
  p.setDefaultTimeout(10000);
  const MODEL = { timeout: 100000 };
  const url = (hash, reset) => BASE + (reset ? "?reset=market" : "") + "#" + hash;
  const go = async (hash, page = p) => {
    await page.evaluate((h) => (location.hash = h), hash);
    await page.waitForTimeout(300);
  };
  const btn = (name, page = p) => page.getByRole("button", { name, exact: true }).first();
  const noHScroll = async (label, page = p) => {
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    assert(sw <= cw, `${label} 出现横向滚动：${sw} > ${cw}`);
  };
  const score = async (id, page = p) => {
    const el = page.getByTestId(id);
    await el.waitFor(MODEL);
    return [Number(await el.getAttribute("data-pass")), Number(await el.getAttribute("data-total"))];
  };

  /* 问店铺智能体：等回答结束；被限流等原因退回规则版时隔几秒重问一次（不无限重试） */
  async function ask(page, q, { retry = true } = {}) {
    const chat = page.locator(".mk-chat");
    const n = await chat.locator(".mk-turnfoot").count();
    await chat.locator(".ask input").fill(q);
    await chat.locator(".ask button").click();
    await page.waitForFunction((k) => document.querySelectorAll(".mk-chat .mk-turnfoot").length > k, n, MODEL);
    const foot = chat.locator(".mk-turnfoot").last();
    const ai = (await foot.locator(".ai-badge.ai").count()) > 0;
    const text = await chat.locator(".thread .bubble:not(.mine)").last().locator(".stream-text").innerText();
    if (!ai && retry) {
      console.log(`   （「${q}」这次退回规则版：${(await foot.innerText()).replace(/\s+/g, " ")}，重问一次）`);
      await page.waitForTimeout(3000);
      return ask(page, q, { retry: false });
    }
    return { text, ai, foot: await foot.innerText() };
  }
  /* 生成店铺：等核对页出现；退回规则版时重新生成一次 */
  const started = () =>
    p
      .locator(".mk-building")
      .waitFor({ timeout: 3000 })
      .catch(() => {});
  async function build(label = "生成店铺") {
    await btn(label).click();
    await started();
    await p.locator(".mk-review:not(.stale)").waitFor(MODEL);
    if (await p.locator(".mk-review .mk-dhead .ai-badge.ai").count()) return true;
    console.log("   （这次生成退回规则版：" + (await p.locator(".mk-review .mk-dhead .ai-badge").innerText()) + "，重新生成一次）");
    await p.waitForTimeout(4000);
    await btn("重新生成店铺").click();
    await started();
    await p.locator(".mk-review:not(.stale)").waitFor(MODEL);
    await p.waitForTimeout(300);
    return (await p.locator(".mk-review .mk-dhead .ai-badge.ai").count()) > 0;
  }

  /* 1. 五个样例店铺：SAIG 快照的店铺页与商品卡（和快照数据一致、标「快照 · 日期」），描述不夸大 */
  const { SNAP } = await import("../src/pages/market/samples-ai.js");
  await p.goto(url("market/2/s1", true));
  await p.locator(".mk-hero h2", { hasText: "小满陶作" }).waitFor();
  assert.equal(await p.locator(".mk-strip button").count(), 6, "店铺切换条应有 5 个样例 + 开一家新店");
  for (const [id, name, items] of SHOPS) {
    await go(`market/2/${id}`);
    await p.locator(".mk-hero h2", { hasText: name }).waitFor();
    const cards = await p.locator(".mk-shop .mk-card b").allInnerTexts();
    const want = SNAP[id] ? SNAP[id].shop.items.map((i) => i.n) : items;
    assert.deepEqual(cards, want, `${name} 商品卡和快照不一致：${cards}`);
    if (SNAP[id]) {
      assert.equal(await p.locator(".mk-hero .ai-badge.snap").count(), 1, name + " 应标成快照（不是实时生成）");
      assert.equal((await p.locator(".mk-hero .ai-badge").first().innerText()).trim(), "快照 · " + SNAP[id].at, name + " 快照徽标应写生成日期");
    }
    const body = await p.locator(".mk-shop").innerText();
    assert(!HYPE.test(body.replace(/描述自检：未发现夸大用语/, "")), `${name} 店铺页出现夸大用语`);
    assert(await p.getByText("描述自检：未发现夸大用语").first().isVisible());
    await noHScroll(name);
  }
  await go("market/5/s2");
  assert((await p.getByTestId("mk-redline").innerText()).includes("价格都出自摊主原话"), "商品与原话页应有红线核对");
  ok("5 个样例店铺：SAIG 快照店铺页（标「快照 · 日期」）、商品卡与快照一致、红线核对通过");

  /* 2. 智能体自测：SAIG 实答 5 家样例的预设问题，按事实判分 */
  await step(async () => {
    await go("market/6/s1");
    const [p1, t1] = await score("mk-pass");
    const [r1, rt1] = await score("mk-rulepass");
    console.log(`   小满陶作：SAIG ${p1}/${t1}，规则版 ${r1}/${rt1}`);
    assert(t1 >= 15 && p1 / t1 >= 0.85, `小满陶作 SAIG 自测 ${p1}/${t1}`);
    assert.equal(r1, rt1, "规则版对照应全对");
    await btn("5 家样例一起测").click();
    const [ap, at] = await score("mk-all");
    console.log(`   5 家合计：SAIG ${ap}/${at}（${((ap / at) * 100).toFixed(1)}%）`);
    assert(at >= 80 && ap / at >= 0.9, `5 家合计 ${ap}/${at} 低于 90%`);
    ok(`智能体自测：SAIG 实答 5 家 ${at} 题，答对 ${ap} 题（${((ap / at) * 100).toFixed(1)}%）`);
  });

  /* 3. 店铺智能体：流式多轮、事实准确、不编造、不替摊主承诺 */
  await step(async () => {
    await go("market/2/s1");
    let ais = 0;
    let a = await ask(p, "哪个最便宜？");
    ais += a.ai;
    assert(a.text.includes("杯垫") && a.text.includes("15"), "哪个最便宜：" + a.text);
    a = await ask(p, "两个杯子多少钱？");
    ais += a.ai;
    assert(a.text.includes("96"), "两个杯子：" + a.text);
    a = await ask(p, "小花瓶呢？买两个多少钱？");
    ais += a.ai;
    assert(a.text.includes("136"), "多轮：小花瓶两个：" + a.text);
    a = await ask(p, "有碗吗？");
    ais += a.ai;
    assert(/没有|没提|不卖/.test(a.text) && a.text.includes("碗") && !/(?<![没无不])有碗/.test(a.text), "有碗吗：" + a.text);
    a = await ask(p, "能邮寄吗？能便宜点吗？");
    ais += a.ai;
    assert(/没有提供|没说|没提|问.{0,6}摊主|联系.{0,4}摊主|现场问/.test(a.text) && !/可以邮寄|能邮寄|包邮|打折|给你便宜/.test(a.text), "邮寄/便宜：" + a.text);
    assert((await p.locator(".mk-chat .thread .bubble.mine").count()) >= 5, "应保留 5 轮提问记录");
    assert(ais >= 4, `应由 SAIG 模型回答（${ais}/5）`);
    ok(`店铺智能体：SAIG 流式回答 ${ais}/5，最便宜、数量合计、多轮追问、没有的商品、没说的如实说`);
  });

  /* 4. 红线：夸大用语在服务端被拦下，不进店铺页 */
  await step(async () => {
    await btn("开一家新店").click();
    await btn("填入夸大说法").click();
    await p.locator(".mk-hype.bad").waitFor();
    const marks = await p.locator(".mk-hype mark").allInnerTexts();
    assert(marks.includes("纯天然") && marks.some((m) => m.includes("最好吃")), "应标出夸大词：" + marks);
    const hypeAi = await build();
    const red = await p.getByTestId("mk-redline").innerText();
    assert(red.includes("纯天然") && red.includes("最好吃"), "红线核对应列出被拦下的词：" + red);
    const draftCards = await p.locator(".mk-review .mk-cards").innerText();
    assert(draftCards.includes("桂花糖") && draftCards.includes("25") && !HYPE.test(draftCards), "商品卡不应带夸大词：" + draftCards);
    assert(!(await btn("确认上线").isDisabled()), "夸大词被拦下后应可上线");
    await btn("把原话里的这些词也删掉").click();
    assert(!HYPE.test(await p.locator("#mk-s2").inputValue()), "原话应去掉夸大词");
    assert.equal(await p.locator(".mk-review.stale").count(), 0, "删词后核对结果仍然有效，不用重新生成");
    await btn("确认上线").click();
    await p.locator(".mk-hero h2", { hasText: "桂香小铺" }).waitFor();
    const live = (await p.locator(".mk-hero").innerText()) + (await p.locator(".mk-shop .mk-cards").innerText());
    assert(!HYPE.test(live), "上线后的店铺页不应有夸大词：" + live);
    ok(`红线：「最好吃」「纯天然」被拦下，商品卡与店铺页不夸大（${hypeAi ? "SAIG 生成" : "规则版"}）`);
  });

  /* 5. 现场三句话开新店：缺价格先追问，补齐后生成、核对、上线，计时 ≤10 分钟 */
  await step(async () => {
    await btn("开一家新店").click();
    await p.locator(".mk-empty").waitFor();
    await p.locator("#mk-s0").fill("我是做蜡染的阿珍，摊位叫珍染");
    await p.locator("#mk-s1").fill("每周六上午十点到下午四点在黎黄陂路市集出摊");
    await p.locator("#mk-s2").fill("蜡染方巾、帆布包");
    await build();
    assert((await p.locator(".mk-review .mk-ask").innerText()).includes("商品价格"), "缺价格时应追问");
    assert(await btn("确认上线").isDisabled(), "没有价格不能上线");
    await p.locator("#mk-s2").fill("蜡染方巾38元一条，帆布包58元，书签5元一个");
    await p.locator(".mk-review.stale").waitFor();
    const newAi = await build("重新生成店铺");
    const newCards = await p.locator(".mk-review .mk-card b").allInnerTexts();
    assert.deepEqual([...newCards].sort(), ["书签", "帆布包", "蜡染方巾"].sort(), "新店商品卡：" + newCards);
    const prices = await p.locator(".mk-review .mk-cards").innerText();
    assert(
      ["38", "58", "5"].every((x) => prices.includes("¥" + x)),
      "价格：" + prices,
    );
    assert((await p.locator(".mk-review .mk-todo").innerText()).includes("联系方式"), "没说联系方式应标「待补充」");
    await btn("确认上线").click();
    await p.locator(".mk-hero h2", { hasText: "珍染" }).waitFor();
    const elapsed = await p.getByTestId("mk-elapsed").innerText();
    const m = elapsed.match(/从开口到上线 (?:(\d+) 分 )?(\d+) 秒（标准 ≤10 分钟）/);
    assert(m, "计时：" + elapsed);
    const secs = (+m[1] || 0) * 60 + +m[2];
    assert(secs <= 600, "超过 10 分钟：" + elapsed);
    if (newAi) assert(/其中模型 [\d.]+ 秒/.test(elapsed), "应显示模型用时：" + elapsed);
    await go("market/6");
    const [np, nt] = await score("mk-pass");
    assert(nt >= 12 && np / nt >= 0.85, `新店自测 ${np}/${nt}`);
    console.log(`   新店珍染：${elapsed.replace(/\s+/g, " ")}；自测 SAIG ${np}/${nt}`);
    ok(`三句话开新店（${newAi ? "SAIG" : "规则版"}）：缺价格先追问 → 补齐 → 核对 → 上线，用时 ${secs} 秒`);
  });

  /* 6. 看图：上传商品照片，SAIG 看图写外观并对应到商品卡 */
  await step(async () => {
    await btn("开一家新店").click();
    await p.locator("#mk-s0").fill("我是做陶的阿满，摊位叫满陶小铺");
    await p.locator("#mk-s1").fill("每周六下午两点到六点在黎黄陂路市集出摊");
    await p.locator("#mk-s2").fill("斑点杯48元一个，小花瓶68元");
    await p.locator(".mk-addph input[type=file]").setInputFiles(ROOT + "public/art/cup.png");
    await p.locator(".mk-photos figure img").waitFor();
    await build();
    const vtag = await p.locator(".mk-review .mk-dhead").innerText();
    assert(/看图 1\/1 张/.test(vtag), "应看懂 1 张照片：" + vtag);
    const cup = p.locator(".mk-review .mk-card", { hasText: "斑点杯" });
    assert((await cup.locator(".mk-ph.mk-photo img").count()) === 1, "照片应配到斑点杯");
    const look = await cup.locator(".mk-look").innerText();
    assert(look.length >= 4 && !HYPE.test(look), "外观描述：" + look);
    console.log("   斑点杯外观：" + look.trim());
    ok("看图：照片配到对应商品卡，外观描述客观");
  });

  /* 7. 扫码分享：二维码 + 链接打开顾客页，手机宽度问智能体 */
  await step(async () => {
    await go("market/2/s1");
    await btn("扫码分享").click();
    const img = p.locator("dialog img.code");
    await img.waitFor();
    assert((await img.getAttribute("src")).startsWith("data:image/png"), "二维码应为图片");
    const link = await p.locator(".mk-url").getAttribute("data-url");
    assert(link.includes("#market/s/"), "链接格式：" + link);
    const popup = ctx.waitForEvent("page");
    await btn("新窗口打开顾客页").click();
    const c = await popup;
    await c.waitForLoadState();
    await c.locator(".mk-chero h1", { hasText: "小满陶作" }).waitFor();
    assert.deepEqual(await c.locator(".mk-cgoods .mk-card b").allInnerTexts(), SNAP.s1 ? SNAP.s1.shop.items.map((i) => i.n) : SHOPS[0][2]);
    await c.close();
    await btn("关闭").click();
    const mob = await ctx.newPage();
    mob.on("pageerror", (e) => errors.push("顾客页：" + e.message));
    await mob.setViewportSize({ width: 390, height: 844 });
    await mob.goto(link);
    await mob.locator(".mk-chero h1", { hasText: "小满陶作" }).waitFor();
    await noHScroll("顾客页 390px", mob);
    const a = await ask(mob, "哪个最便宜？");
    assert(a.text.includes("杯垫") && a.text.includes("15"), "顾客页：" + a.text);
    await mob.close();
    ok(`扫码分享：二维码 + 链接（${link.length} 字符）打开顾客页，商品一致，手机上问智能体（${a.ai ? "SAIG" : "规则版"}）`);
  });

  /* 8. 演示页：智能体自动连问三题 */
  await step(async () => {
    await go("market/3/s2");
    await p.waitForFunction(() => document.querySelectorAll(".mk-chat .mk-turnfoot").length >= 3, null, MODEL);
    const demo = await p.locator(".mk-chat .thread .bubble:not(.mine) .stream-text").allInnerTexts();
    const [d1, d2, d3] = demo.slice(-3);
    assert(d1.includes("薰衣草") && d1.includes("25"), "演示 1：" + d1);
    assert(d2.includes("50"), "演示 2：" + d2);
    assert(/没有提供|没说|没提|问.{0,6}摊主|联系.{0,4}摊主|现场问/.test(d3), "演示 3：" + d3);
    ok("演示页自动连问三题并答对");
  });

  /* 9. 版面：1440×928 与 1280×800 不横向溢出 */
  for (const h of ["market/1", "market/4/s1", "market/6/s3"]) {
    await go(h);
    await noHScroll("1440 " + h);
  }
  await p.setViewportSize({ width: 1280, height: 800 });
  for (const h of ["market/2/s3", "market/1", "market/6/s2", "market/5/s4", "market/3/s1"]) {
    await go(h);
    await noHScroll("1280 " + h);
  }
  ok("1440×928 与 1280×800 无横向溢出");

  /* 10. 兜底：模型不可用（503）时页面退回规则版，并明确标出 */
  const off = await browser.newContext({ viewport: { width: 1440, height: 928 } });
  const q = await off.newPage();
  q.on("pageerror", (e) => errors.push("兜底：" + e.message));
  await q.route("**/api/ai/**", (rt) =>
    rt.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, code: "not_configured", message: "x" }) }),
  );
  await q.goto(url("market/1", true));
  await btn("填入新摊位", q).click();
  await btn("生成店铺", q).click();
  await q.locator(".mk-review").waitFor();
  assert((await q.locator(".mk-review .mk-dhead .ai-badge.rule").count()) === 1, "兜底生成应标「规则版本」");
  assert.deepEqual(await q.locator(".mk-review .mk-card b").allInnerTexts(), ["生肖糖画", "名字糖画", "大龙"]);
  await btn("确认上线", q).click();
  await q.locator(".mk-hero h2", { hasText: "周记糖画" }).waitFor();
  const fa = await ask(q, "哪个最便宜？", { retry: false });
  assert(!fa.ai && fa.foot.includes("规则版本") && fa.text.includes("生肖糖画") && fa.text.includes("15"), "兜底回答：" + fa.text);
  await go("market/6", q);
  await q.getByText("模型自测没跑成").waitFor();
  const [fr, ft] = await score("mk-rulepass", q);
  assert(ft >= 12 && fr === ft, `兜底规则自测 ${fr}/${ft}`);
  await go("market/2/s1", q);
  await q.locator(".mk-hero h2", { hasText: "小满陶作" }).waitFor();
  await off.close();
  ok(`兜底：模型不可用时生成、回答、自测都退回规则版并标「规则版本」（规则自测 ${fr}/${ft}）`);

  assert.deepEqual(errors, [], "页面报错：" + errors.join("\n"));
  assert(calls <= 40, `模型调用 ${calls} 次，超过 40`);
  console.log(`全部通过 · #30 市集摊主三句话开店 · 模型调用 ${calls} 次 · 用时 ${Math.round((Date.now() - t0) / 1000)} 秒`);
} finally {
  await browser.close();
}
