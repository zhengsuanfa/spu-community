// 首页与导航页冒烟测试：五个服务入口、顶部导航、首页一句话导航、导航页的五道题和画面。
// 各题的详细检查在 scripts/check-30.mjs … check-34.mjs，npm run check 会全部运行。
import { chromium } from "playwright";
import assert from "node:assert/strict";

const BASE = process.env.BASE || "http://127.0.0.1:5180/";
const browser = await chromium.launch({ channel: process.env.CHROME || "chrome", headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 928 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(8000);
  await p.goto(BASE + "?reset#home");
  await p.getByText("你好，我是").waitFor();
  assert.equal(await p.locator(".portal").count(), 5);
  await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  for (const [link, slug] of [["市集开店", "market"], ["企业诊断", "diagnosis"], ["住客助手", "guest"], ["时间胶囊", "capsule"], ["远程上岗", "coffee"]]) {
    await p.getByRole("link", { name: link, exact: true }).click();
    await p.waitForFunction((s) => location.hash.startsWith("#" + s), slug);
    await p.locator("h1").first().waitFor();
  }
  await p.getByRole("link", { name: "社区首页", exact: true }).click();
  // 顶栏模型状态
  await p.locator(".ai-pill.on").waitFor({ timeout: 10000 });
  const pill = await p.locator(".ai-pill").innerText();
  // 一句话导航：模型理解需求（SAIG），带去对应服务
  for (const [q, slug] of [["我想给十年后的自己写封信", "capsule"], ["Is breakfast included with my room?", "guest"]]) {
    await p.getByPlaceholder("告诉我你想做的事").fill(q);
    await p.getByRole("button", { name: "发送" }).click();
    await p.locator(".home-say .ai-badge.ai").waitFor({ timeout: 25000 });
    const reply = await p.locator(".home-say b").innerText();
    await p.waitForFunction((s) => location.hash.startsWith("#" + s), slug, { timeout: 8000 });
    console.log(`  模型导航 「${q}」 → ${slug} · ${reply}`);
    await p.getByRole("link", { name: "社区首页", exact: true }).click();
  }
  // 降级：模型接口不可用时按关键词带路，并标明规则版本
  await p.route("**/api/ai/**", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, code: "not_configured", message: "x" }) }));
  await p.getByPlaceholder("告诉我你想做的事").fill("帮我开个小店");
  await p.getByRole("button", { name: "发送" }).click();
  await p.locator(".home-say .ai-badge.rule").waitFor();
  await p.waitForFunction(() => location.hash.startsWith("#market"));
  await p.unroute("**/api/ai/**");
  console.log(`通过 · 首页五个入口、顶部导航、模型一句话导航（${pill}）与规则降级`);

  await p.goto(BASE + "guide.html");
  await p.locator(".tab").first().waitFor();
  assert.equal(await p.locator(".tab").count(), 5);
  for (let i = 0; i < 5; i++) {
    await p.locator(".tab").nth(i).click();
    assert((await p.locator(".step").count()) >= 3, "第 " + (i + 1) + " 题演示步骤不足 3 步");
    await p.frameLocator("#app").locator("h1").first().waitFor();
  }
  await p.locator("#aiPill.pill--ai").waitFor({ timeout: 10000 });
  await p.locator("#aiPill").click();
  await p.locator("#aiPill.is-done").waitFor({ timeout: 25000 });
  const pong = await p.locator("#aiPill").innerText();
  assert.match(pong, /SAIG OK/);
  console.log("通过 · 导航页五道题都有演示步骤，右侧画面可打开；模型连接测试：" + pong);
  await p.locator("#ttsPill.pill--tts").waitFor({ timeout: 10000 });
  await p.locator("#ttsPill").click();
  await p.locator("#ttsPill.is-play").waitFor({ timeout: 25000 });
  const voice = await p.locator("#ttsPill").innerText();
  assert.match(voice, /火山语音 · .+ 播报中/);
  const [sw, iw] = await p.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert(sw <= iw, "导航页顶栏横向溢出");
  await p.locator("header.top").screenshot({ path: process.env.SHOT_TOP || "/dev/null" }).catch(() => {});
  console.log("通过 · 导航页火山语音试听：" + voice);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
