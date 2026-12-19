// 诊断报告 → 独立 HTML（内联样式，可离线打开、可打印）。页面里的「打印 / 另存为 PDF」也用同一份内容。
// 模型版本和规则版本是同一形状；模型版本多出：总体判断、准备度、解决环节、谁在用、第一周试点、过程指标、复杂度判定。
import { formulaTable, range, yuanRange, fmtNum, fmtDuration, RATE, money } from "./engine.js";

const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const NO = ["①", "②", "③"];

export const DOC_CSS = `
.dg-doc{--ink:#152549;--muted:#5d6f8f;--blue:#2468f6;--line:#dfe7f6;--wash:#f3f7ff;--green:#0b8a63;
  color:var(--ink);font:14px/1.7 "PingFang SC","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif;max-width:900px;margin:0 auto;padding:36px 40px 48px;background:#fff}
.dg-doc *{box-sizing:border-box}
.dg-doc h1,.dg-doc h2,.dg-doc h3,.dg-doc p{margin:0}
.dg-doc .d-top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;padding-bottom:18px;border-bottom:3px solid var(--blue)}
.dg-doc .d-kicker{color:var(--blue);font-weight:600;font-size:13px;letter-spacing:.08em}
.dg-doc h1{font-size:30px;line-height:1.3;margin:4px 0 6px;letter-spacing:-.02em}
.dg-doc .d-meta{color:var(--muted);font-size:13px}
.dg-doc .d-badges{display:flex;flex-direction:column;align-items:flex-end;gap:6px;flex:none}
.dg-doc .d-badge{display:inline-block;border-radius:30px;padding:3px 12px;font-size:12.5px;font-weight:600;background:#e9f1ff;color:#2c65db;white-space:nowrap}
.dg-doc .d-badge.ok{background:#dff8ef;color:var(--green)}
.dg-doc .d-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:18px 0 6px}
.dg-doc .d-stat{background:var(--wash);border-radius:12px;padding:10px 14px}
.dg-doc .d-stat small{display:block;color:var(--muted);font-size:12px}
.dg-doc .d-stat b{font:600 17px/1.4 Arial,"PingFang SC",sans-serif;color:var(--ink)}
.dg-doc h2{font-size:19px;margin:28px 0 12px;padding-left:12px;border-left:4px solid var(--blue);line-height:1.3}
.dg-doc h2 small{font-size:12.5px;color:var(--muted);font-weight:400;margin-left:8px}
.dg-doc table{width:100%;border-collapse:collapse;font-size:13px}
.dg-doc th,.dg-doc td{border:1px solid var(--line);padding:7px 10px;text-align:left;vertical-align:top}
.dg-doc th{background:#f2f6fe;color:#4a5f84;font-weight:600;white-space:nowrap}
.dg-doc .d-status th{width:120px}
.dg-doc .d-sug{border:1px solid var(--line);border-radius:14px;margin:0 0 16px;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
.dg-doc .d-sug .d-head{display:flex;justify-content:space-between;align-items:center;gap:12px;background:linear-gradient(110deg,#eef5ff,#e2edff);padding:12px 16px}
.dg-doc .d-sug h3{font-size:17px}
.dg-doc .d-sug .d-head span{font-size:12.5px;color:#36507c;white-space:nowrap}
.dg-doc .d-sug .d-why{padding:10px 16px;background:#fbfcff;border-bottom:1px solid var(--line);font-size:13px;color:#36507c}
.dg-doc .d-sug table th{width:104px;background:#fafcff}
.dg-doc .d-sug table{border-style:hidden}
.dg-doc .d-sug ol{margin:0;padding-left:0;list-style:none}
.dg-doc .d-sug li b{color:var(--blue);margin-right:6px;font-weight:600}
.dg-doc .d-num{font-family:Arial,sans-serif;white-space:nowrap;text-align:right}
.dg-doc .d-num small{display:block;color:var(--muted);font-size:11px}
.dg-doc .d-formula td:first-child{white-space:nowrap}
.dg-doc .d-formula tr.d-sum td{font-weight:700;background:#f6f9ff}
.dg-doc .d-formula tr.d-price td{font-weight:700;color:var(--blue)}
.dg-doc .d-eq{margin:12px 0;padding:12px 16px;border-radius:12px;background:#eef5ff;font-size:15px}
.dg-doc .d-eq b{color:var(--blue);font-family:Arial,"PingFang SC",sans-serif}
.dg-doc ul{margin:6px 0 0;padding-left:20px}
.dg-doc li{margin:3px 0}
.dg-doc .d-fit{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0}
.dg-doc .d-fit div{background:var(--wash);border-radius:12px;padding:10px 14px;font-size:13px}
.dg-doc .d-fit b{display:block;font-size:12.5px;color:var(--muted);font-weight:600}
.dg-doc .d-red{border:1px solid #bfe9d8;background:#f2fcf8;border-radius:14px;padding:14px 18px;break-inside:avoid}
.dg-doc .d-red h3{color:var(--green);font-size:16px;margin-bottom:4px}
.dg-doc .d-red.bad{border-color:#f3c1bd;background:#fff5f4}
.dg-doc .d-red.bad h3{color:#c0392b}
.dg-doc .d-foot{margin-top:26px;padding-top:14px;border-top:1px solid var(--line);color:var(--muted);font-size:12.5px}
.dg-doc .d-foot b{color:var(--ink)}
.dg-doc .d-badge.ai{background:linear-gradient(110deg,#2468f6,#7b5cff 60%,#19b6d2);color:#fff}
.dg-doc .d-summary{margin:0 0 12px;padding:12px 16px;border-radius:12px;background:linear-gradient(110deg,#f1f6ff,#f4f0ff);font-size:14.5px;font-weight:600;color:#1d3566}
.dg-doc .d-q{display:block;margin-top:3px;color:#5d6f8f;font-size:12.5px}
.dg-doc .d-q::before{content:"原话：";color:#2468f6}
.dg-doc .d-ready{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}
.dg-doc .d-ready div{border:1px solid var(--line);border-radius:10px;padding:8px 12px;font-size:12.5px}
.dg-doc .d-ready b{display:block;font-size:13px}
.dg-doc .d-ready em{font-style:normal;font-weight:700;margin-left:6px}
.dg-doc .d-ready .l0{color:var(--green)}.dg-doc .d-ready .l1{color:#b7791f}.dg-doc .d-ready .l2{color:#c0392b}
.dg-doc .d-tpl{font-size:12px;color:#5d6f8f;font-weight:400;margin-left:8px}
.dg-doc .d-gen{color:var(--muted)}
.dg-doc .d-method{margin-top:14px;padding:12px 16px;border-radius:12px;background:#f6f8fd;font-size:13px}
@media print{
  @page{size:A4;margin:14mm 12mm}
  .dg-doc{padding:0;max-width:none;font-size:12.5px}
  .dg-doc h2{break-after:avoid;page-break-after:avoid}
  .dg-doc table,.dg-doc .d-red,.dg-doc .d-fit{break-inside:avoid;page-break-inside:avoid}
  .dg-doc .d-sug .d-head,.dg-doc .d-stat,.dg-doc .d-eq,.dg-doc th{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}`;

export function timingText(r) {
  const m = r.meta;
  const asked = m.questions + (m.engine === "ai" ? " 问（含追问）" : " 题");
  if (m.source === "sample") {
    if (m.engine !== "ai") return "样例企业的回答一键载入，报告由规则引擎即时生成";
    const gen = m.genMs ? "报告生成用时 " + (m.genMs / 1000).toFixed(1) + " 秒" : "";
    return m.snapshot ? "样例企业：同一流程由 SAIG 访谈并生成后保存的快照" + (gen ? "，" + gen : "") : "样例企业的回答，由 SAIG 现场重新生成" + (gen ? "，" + gen : "");
  }
  const end = m.reportAt || m.finishedAt;
  if (m.startedAt && end) {
    const ms = end - m.startedAt;
    return (
      "访谈 " +
      asked +
      "，出报告用时 " +
      fmtDuration(ms) +
      (m.engine === "ai" && m.genMs ? "（其中报告生成 " + (m.genMs / 1000).toFixed(1) + " 秒）" : "") +
      (ms <= 20 * 60000 ? "，标准 ≤20 分钟 ✓" : "，超过 20 分钟")
    );
  }
  return "访谈 " + asked;
}
export const sourceText = (r) =>
  r.meta.source === "sample" ? "样例企业（虚构）" : r.meta.source === "edited" ? "样例企业（已修改，虚构）" : "本次访谈";
// 模型名取接口返回值（r.meta.model）；样例快照写明是哪天保存的快照，不说成实时生成
const snapDay = (m) => (m.date ? String(m.date).slice(0, 10) + " " : "");
export const genText = (r) =>
  r.meta.engine === "ai"
    ? (r.meta.snapshot ? "快照 · " + snapDay(r.meta) : "") + "由 SAIG " + (r.meta.model ? r.meta.model + " " : "") + "生成；价格按公式计算"
    : "规则引擎生成 · 离线";
const LV = { 较好: "l0", 一般: "l1", 薄弱: "l2" };

export function reportBody(r) {
  const c = r.company;
  const rows = formulaTable(r);
  const cell = (x) =>
    '<td class="d-num">' +
    esc(range([x.lo, x.hi])) +
    (x.coef ? "<small>" + esc(range(x.base)) + " ×" + x.coef.toFixed(1) + "</small>" : "") +
    "</td>";
  const red = r.redline;
  return `
<article class="dg-doc">
  <div class="d-top">
    <div>
      <div class="d-kicker">企业 AI 转型快速诊断报告</div>
      <h1>${esc(c.name)}</h1>
      <p class="d-meta">${esc(c.industry)} · ${esc(c.size)} · ${esc(sourceText(r))}${r.meta.date ? ' · 生成于 <span class="d-gen">' + esc(r.meta.date) + "</span>" : ""}</p>
      <p class="d-meta">${esc(timingText(r))}</p>
    </div>
    <div class="d-badges">
      <span class="d-badge ${red.ok ? "ok" : ""}">${red.ok ? "红线自检：未出现收益承诺 ✓" : "红线自检：发现 " + red.hits.length + " 处需修改"}</span>
      <span class="d-badge ${r.meta.engine === "ai" ? "ai" : ""}">${esc(genText(r))}</span>
    </div>
  </div>
  <div class="d-stats">
    <div class="d-stat"><small>建议试点</small><b>3 个智能体</b></div>
    <div class="d-stat"><small>实施人天</small><b>${esc(range(r.days))} 人天</b></div>
    <div class="d-stat"><small>价格区间</small><b>${esc(yuanRange(r.price))}</b></div>
    <div class="d-stat"><small>工期（逐项试点）</small><b>${esc(range(r.weeks))} 周</b></div>
  </div>

  ${
    r.diag
      ? `<h2>一、现状诊断<small>模型判断 + 受访者原话（原话已逐字核对）</small></h2>
  ${r.diag.summary ? `<p class="d-summary">${esc(r.diag.summary)}</p>` : ""}
  <table class="d-status"><tbody>
    ${r.diag.items.map((x) => `<tr><th>${esc(x.aspect)}</th><td>${esc(x.finding)}${x.quote ? `<span class="d-q">「${esc(x.quote)}」</span>` : ""}</td></tr>`).join("")}
  </tbody></table>
  <div class="d-ready">${r.diag.readiness.map((x) => `<div><b>${esc(x.dim)}<em class="${LV[x.level] || ""}">${esc(x.level)}</em></b>${esc(x.note)}</div>`).join("")}</div>`
      : `<h2>一、现状<small>按访谈原话整理，未补充访谈以外的信息</small></h2>
  <table class="d-status"><tbody>
    ${r.status.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}
  </tbody></table>`
  }

  <h2>二、三个可落地的智能体建议<small>按试点顺序排列</small></h2>
  ${r.sugs
    .map(
      (s) => `
  <section class="d-sug">
    <div class="d-head"><h3>${NO[s.no - 1]} ${esc(s.name)}${s.tpl && s.tpl !== s.name ? `<span class="d-tpl">模板：${esc(s.tpl)}</span>` : ""}</h3><span>工期 ${esc(range(s.weeks))} 周 · ${esc(range(s.days))} 人天 · ${esc(yuanRange(s.price))}</span></div>
    <div class="d-why"><b>为什么推荐：</b>${s.why.map(esc).join("；")}</div>
    <table><tbody>
      ${s.stage ? `<tr><th>解决哪个环节</th><td>${esc(s.stage)}</td></tr>` : ""}
      <tr><th>做什么</th><td>${esc(s.task)}</td></tr>
      <tr><th>输入 → 输出</th><td>输入：${esc(s.input)}<br>输出：${esc(s.output)}</td></tr>
      ${s.users ? `<tr><th>谁在用</th><td>${esc(s.users)}</td></tr>` : ""}
      ${s.systemsText ? `<tr><th>接哪些系统</th><td>${esc(s.systemsText)}</td></tr>` : ""}
      <tr><th>用到的数据</th><td>${esc(s.data)}</td></tr>
      <tr><th>人工复核点</th><td>${esc(s.review)}</td></tr>
      ${s.week1 ? `<tr><th>第一周试点</th><td><ol>${s.week1.map((x, i) => `<li><b>${i + 1}.</b>${esc(x)}</li>`).join("")}</ol></td></tr>` : ""}
      <tr><th>${s.week1 ? "按周推进" : "试点落地步骤"}</th><td><ol>${s.plan.map(([w, t]) => `<li><b>${esc(w)}</b>${esc(t)}</li>`).join("")}</ol></td></tr>
      ${
        s.metrics
          ? `<tr><th>验收指标</th><td><ol>${s.metrics.map((x, i) => `<li><b>${i + 1}.</b>${esc(x)}</li>`).join("")}</ol><small class="d-gen">只记录过程指标，不写目标数值或效果数字</small></td></tr>`
          : `<tr><th>验收方式</th><td>${esc(s.accept)}</td></tr>`
      }
      <tr><th>风险与前提</th><td>${esc(s.risk)}</td></tr>
      ${s.cx ? `<tr><th>复杂度判定</th><td>${esc(s.cx.level)}${s.cx.why ? "：" + esc(s.cx.why) : ""}（计入公式表「复杂度加项」）</td></tr>` : ""}
    </tbody></table>
  </section>`,
    )
    .join("")}

  <h2>三、工期和价格区间<small>单位：人天；可按下表逐格复算</small></h2>
  <table class="d-formula">
    <thead><tr><th>项目</th>${r.sugs.map((s) => `<th>${NO[s.no - 1]} ${esc(s.name)}</th>`).join("")}<th>合计</th></tr></thead>
    <tbody>
      ${rows.map((row) => `<tr><td>${esc(row.k)}</td>${row.cells.map(cell).join("")}<td class="d-num">${esc(range(row.total))}</td></tr>`).join("")}
      ${r.common.map((x) => `<tr><td>${esc(x.k)}</td><td colspan="${r.sugs.length}">—</td><td class="d-num">${esc(range([x.lo, x.hi]))}</td></tr>`).join("")}
      <tr class="d-sum"><td>小计（人天）</td>${r.sugs.map((s) => `<td class="d-num">${esc(range(s.days))}</td>`).join("")}<td class="d-num">${esc(range(r.days))}</td></tr>
      <tr class="d-price"><td>价格区间</td>${r.sugs.map((s) => `<td class="d-num">${esc(yuanRange(s.price))}</td>`).join("")}<td class="d-num">${esc(yuanRange(r.price))}</td></tr>
      <tr><td>工期（周）</td>${r.sugs.map((s) => `<td class="d-num">${esc(range(s.weeks))}</td>`).join("")}<td class="d-num">${esc(range(r.weeks))}</td></tr>
    </tbody>
  </table>
  <p class="d-eq">合计 <b>${esc(range(r.days))}</b> 人天 × 单价 <b>${money(RATE[0])}–${money(RATE[1])}</b> 元/人天（示例参考价）＝ <b>${esc(yuanRange(r.price))}</b></p>
  <table><tbody>
    ${r.sugs.map((s) => `<tr><th>${NO[s.no - 1]} 系数与加项</th><td>${s.rows.filter((x) => x.note).map((x) => esc(x.k + "：" + x.note)).join("<br>")}</td></tr>`).join("")}
  </tbody></table>
  <div class="d-fit"><div><b>与预算对照</b>${esc(r.budgetFit)}</div><div><b>与期望上线时间对照</b>${esc(r.timeFit)}</div></div>
  <p><b>计算依据</b></p>
  <ul>${r.basis.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>

  <h2>四、运行成本（每月估算）</h2>
  <table>
    <thead><tr><th>项目</th><th>每天调用（次）</th><th>每月调用（次）</th><th>每月费用（元）</th></tr></thead>
    <tbody>
      ${r.run.rows.map((x, i) => `<tr><td>${NO[i]} ${esc(x.name)} · 模型调用</td><td class="d-num">${x.calls}</td><td class="d-num">${money(x.month)}</td><td class="d-num">${esc(range(x.cost, money))}</td></tr>`).join("")}
      <tr><td>服务器 / 托管：${esc(r.run.serverNote)}</td><td class="d-num">—</td><td class="d-num">—</td><td class="d-num">${esc(range(r.run.server, money))}</td></tr>
      <tr class="d-sum"><td><b>合计</b></td><td></td><td></td><td class="d-num"><b>约 ${esc(range(r.run.total, money))} 元/月</b></td></tr>
    </tbody>
  </table>
  <p style="margin-top:10px"><b>估算假设</b></p>
  <ul>${r.assumptions.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>

  <h2>五、红线自检</h2>
  <div class="d-red ${red.ok ? "" : "bad"}">
    <h3>${red.ok ? "红线自检：未出现收益承诺 ✓" : "红线自检未通过：" + red.hits.map(esc).join("、")}</h3>
    <p>已用规则扫描报告全文，检查项：${r.redline.rules.map(esc).join("、")}。</p>
    <p>${r.rewritten ? "访谈原话中有 " + r.rewritten + " 处效益期望数字，已改写为「待试点验证」，不写进报告。" : "访谈原话中没有出现效益期望数字。"}</p>
    ${r.meta.engine === "ai" ? `<p>${modelFixText(r)}</p>` : ""}
  </div>

  <div class="d-foot">
    <p><b>${esc(r.disclaimer)}</b></p>
    <p>${esc(methodText(r))}</p>
  </div>
</article>`;
}

export function modelFixText(r) {
  const n = r.redline?.modelFixes?.length || 0;
  return n
    ? "模型输出中有 " + n + " 处收益或报价表述（" + [...new Set(r.redline.modelFixes)].join("、") + "），服务端已按规则改写为过程指标或删去，并在此标注。"
    : "模型输出已由服务端逐字段扫描：未发现收益承诺、百分比、倍数或报价，无需改写。";
}
export function methodText(r) {
  if (r.meta.engine !== "ai")
    return "本报告由数命 SPU 社区「豚豚诊断顾问」按固定规则生成：同样的回答得到同样的报告，不调用大模型、不上传数据。" + (r.meta.fallback ? "（" + r.meta.fallback + "）" : "");
  return (
    "本报告由 SAIG 大模型 " +
    (r.meta.model ? r.meta.model + " " : "") +
    (r.meta.snapshot ? "根据样例访谈生成（" + snapDay(r.meta) + "保存的快照，不是这次实时生成）：" : "根据访谈实时生成：") +
    "模型主持访谈并抽取企业画像，写现状诊断、选定 3 个智能体并细化方案；" +
    "人天、工期和价格由公式计算（模型只给模板、数据来源、对接系统和复杂度，不报价）；所有模型文字经服务端红线规则扫描。" +
    (r.ai && r.ai.details && r.ai.details.includes("rule") ? "其中部分方案细节因模型暂不可用，按模板库补全并已标注。" : "") +
    (r.ai && r.ai.status === "rule" ? "现状一节因模型暂不可用，按访谈原话整理。" : "")
  );
}

export function reportHTML(r) {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(r.company.name)} · 企业 AI 转型快速诊断报告</title>
<style>body{margin:0;background:#eef3fb}@media print{body{background:#fff}}${DOC_CSS}</style></head>
<body>${reportBody(r)}
</body></html>`;
}

// 下载前再扫一遍文件里的文字
export function htmlText(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/g, " ");
}
export { fmtNum };
