import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHROME || "chrome",
  headless: true,
});
try {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 928 },
    acceptDownloads: true,
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const url = pathToFileURL(
    path.resolve(process.env.HTML || "dist/index.html"),
  ).href;
  const click = async (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const go = async (name) => p.getByRole("link", { name, exact: true }).click();
  const see = async (text) =>
    p.getByText(text, { exact: false }).first().waitFor({ state: "visible" });
  const checkMedia = async () =>
    p.evaluate(() =>
      Promise.all(Array.from(document.images, (i) => i.decode())),
    );
  p.setDefaultTimeout(8000);
  await p.goto(url);
  await see("数命");
  await checkMedia();
  assert.equal(await p.locator(".portal").count(), 5);
  await click("怎么开店？");
  await see("生成店铺");
  await p.locator(".thread input").last().fill("斑点杯50元，小花瓶68元。");
  await click("生成店铺");
  await see("¥50");
  await click("试问店铺助手");
  await see("斑点杯 50 元一个");
  await click("能邮寄吗？");
  await see("店主还没有提供");
  await click("扫码分享");
  await p.locator("dialog img.code").waitFor();
  await checkMedia();
  await click("关闭");
  console.log("通过 · 开店、商品改价、客服回答及二维码生成");
  await go("企业诊断");
  await click("回顾访谈");
  await see("核对企业需求");
  await click("查看诊断报告");
  await click("样例报告");
  await p.locator("dialog .row").nth(1).click();
  await see("汉口花房");
  await click("下载报告");
  const wait = p.waitForEvent("download");
  await click("下载文本报告");
  const dl = await wait;
  const contents = fs.readFileSync(await dl.path(), "utf8");
  assert(contents.includes("汉口花房") && contents.includes("备货核对"));
  await dl.delete();
  if (await p.locator("dialog").count()) await click("关闭");
  console.log("通过 · 访谈摘要、企业切换和报告下载");
  await go("住客助手");
  await see("When was this building built?");
  await click("EN");
  await click("Check-in");
  await see("Check-in starts at 2 p.m.");
  await click("Front desk");
  await see("未接入酒店前台");
  await click("返回对话");
  console.log("通过 · 双语切换、入住问答及前台提示");
  await go("时间胶囊");
  await click("编辑原文");
  await p.locator("textarea").fill("轮渡旁的薄雾。");
  await click("更新预览");
  await see("轮渡旁的薄雾。");
  await click("更换配图");
  await click("豚豚在江畔");
  await click("使用这张图");
  await click("确认并保存");
  await click("确认内容，保留在本页");
  await see("卡面不显示正文");
  await click("返回信件");
  await see("本次预览已确认");
  console.log("通过 · 信件编辑、封面切换及隐私确认");
  await go("远程上岗");
  await click("暂停计时");
  await click("查看排班");
  await click("大字模式");
  await click("设置可用时段");
  await p.locator("dialog input").nth(1).uncheck();
  await click("按可用时段排班");
  await see("休息");
  await click("岗前培训");
  await click("完成学习并打卡");
  await click("结束上岗");
  await see("按实际计时秒数折算");
  await click("确认结束上岗");
  await see("已下岗");
  console.log("通过 · 计时、排班、大字模式、培训打卡及结算确认");
  await go("社区首页");
  await see("服务");
  await checkMedia();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
