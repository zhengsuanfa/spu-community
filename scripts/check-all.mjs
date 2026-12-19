// 依次运行模型接入验收、首页冒烟测试和 #30–#34 各题的端到端检查（会真实调用 SAIG 模型）。需要开发服务器在运行（npm run dev），或用 BASE 指定地址。
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const files = ["scripts/check-ai.mjs", "scripts/check.mjs", ...["30", "31", "32", "33", "34"].map((id) => `scripts/check-${id}.mjs`)];
const result = [];
for (const f of files) {
  if (!existsSync(f)) {
    result.push([f, "缺少"]);
    continue;
  }
  console.log("\n▶", f);
  const r = spawnSync(process.execPath, [f], { stdio: "inherit", env: process.env });
  result.push([f, r.status === 0 ? "通过" : "失败"]);
}
console.log("\n汇总");
for (const [f, s] of result) console.log(" ", s === "通过" ? "✓" : "✗", f, s);
if (result.some(([, s]) => s !== "通过")) process.exitCode = 1;
