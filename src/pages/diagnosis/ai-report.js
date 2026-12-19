// 企业 AI 转型诊断 · 模型版本的共用逻辑（纯 JS，不碰 DOM）
// 页面和服务端 server/tasks/diagnosis.mjs 都 import 这里：
// - 访谈提纲、回答是否太短、敏感信息打码
// - 企业画像（模型每轮抽取的结构化 JSON）的校验与合并
// - 模型产出的校验、红线改写，以及按 engine.js 的公式组装成报告（价格永远由公式计算）
import {
  QUESTIONS,
  TEMPLATES,
  DATA,
  SYSTEMS,
  GUARDS,
  INDUSTRIES,
  SIZES,
  RED_LINE,
  RED_RULES,
  BASIS,
  ASSUMPTIONS,
  DISCLAIMER,
  CX,
  costOf,
  totals,
  facts,
  rank,
  reviewFor,
  weekPlan,
  labels,
  join,
  parseBudget,
  parseMonths,
  parseSize,
  fmtWan,
  fmtNum,
  redlineScan,
  reportText,
  isAnswered,
} from "./engine.js";

export const MAX_TOTAL = 10; // 问题总数（含追问）硬性上限
export const MAX_CLARIFY = 2; // 追问次数上限
export const MAIN_COUNT = QUESTIONS.length; // 8 个主题

/* ---------- 访谈提纲 ---------- */
const GOALS = {
  base: "公司名称、所在行业、大概人数、主营业务",
  flow: "日常业务怎么流转、各环节由哪些岗位负责、用什么工具",
  pain: "哪个环节最费时间、最容易出错，具体到单据或任务、每天/每周的量、出错的情况",
  data: "这些环节用到的数据现在放在哪里（Excel、邮件、微信聊天、纸质单据、网店后台、进销存/ERP 等）",
  sys: "已经在用哪些系统或软件、哪些需要和智能体打通；没有系统也是有效回答",
  guard: "哪些步骤必须人工确认，有没有个人信息、健康信息、行业监管、数据不能出公司等要求",
  plan: "预算大概在什么区间、希望多久先上线一项",
  first: "如果只能先解决一件事，最想先解决什么、为什么",
};
export const TOPICS = QUESTIONS.map((q) => ({ id: q.id, label: q.short, goal: GOALS[q.id], ask: q.ask, hint: q.hint }));
export const topicOf = (id) => TOPICS.find((t) => t.id === id);

const VAGUE = /^(不知道|不清楚|不太清楚|不确定|说不好|没想过|随便|都行|都可以|差不多|一般|还行|还好|嗯+|哦+|好的?|是的?|对|啊|额|呃|啥|什么|[?？.。…]+)$/;
const VAGUE_SOFT = /^(没有|无|暂无|没|没想好|还没想好|不急|不着急)$/; // 对 系统/合规/预算 是有效回答
/** 回答是否太短、需要温和追问（确定性规则；追问的问法由模型现场写） */
export function isThin(topic, a) {
  if (!a) return true;
  if (Object.values(a.picks || {}).some((v) => v && v.length)) return false;
  const t = String(a.text || "").replace(/[\s，,。.！!？?～~、；;：:]/g, "");
  if (topic === "base") return (t + String(a.name || "").trim()).length < 4;
  if (VAGUE.test(t) || !t) return true;
  if (["sys", "guard", "plan"].includes(topic)) return false;
  if (VAGUE_SOFT.test(t)) return true;
  return t.length < 6;
}

/**
 * 下一步问什么（服务端决定，模型只写问法）：
 * 回答太短 → 同一主题温和追问（最多 2 次，不占 8 个主题的名额）；否则按提纲问下一个主题；
 * 问题总数（含追问）到 10 个或 8 个主题都问过 → 结束。规则版本（rule=true）不追问。
 */
export function nextStep(turns, { rule = false } = {}) {
  const total = turns.length;
  const mains = turns.filter((t) => t.kind === "main");
  const clar = total - mains.length;
  if (total >= MAX_TOTAL) return { finish: true, reason: "limit" };
  const last = turns[total - 1];
  if (!rule && last && last.kind === "main" && clar < MAX_CLARIFY && isThin(last.topic, last.answer))
    return { topic: last.topic, kind: "clarify", n: mains.length, total: total + 1 };
  const asked = new Set(mains.map((t) => t.topic));
  const next = TOPICS.find((t) => !asked.has(t.id));
  if (!next) return { finish: true, reason: "done" };
  return { topic: next.id, kind: "main", n: mains.length + 1, total: total + 1 };
}

/** 规则识别出的画像（模型不可用时显示它；点选的内容也总是并进画像） */
export function ruleProfile(answers) {
  const f = facts(answers);
  const A = (id) => answers[id] || { picks: {}, text: "" };
  const firstPick = A("first").picks?.first?.[0];
  return cleanProfile({
    company: (A("base").name || "").trim(),
    industry: f.industry !== "其他" || A("base").picks?.industry?.length ? f.industry : "",
    business: "",
    flows: A("flow").picks?.flow || [],
    pains: (A("pain").picks?.pain || []).map((what) => ({ what, quote: "" })),
    dataSources: f.data,
    systems: f.sys,
    noSystems: (A("sys").picks?.sys || []).some((x) => /都没有/.test(x)),
    constraints: f.guard,
    budget: f.budgetLabel,
    timeline: f.timeLabel,
    priority: firstPick || str(A("first").text, 30),
    headcount: null,
  });
}

/* ---------- 敏感信息打码：发给模型之前 ---------- */
export function maskPII(s = "") {
  return String(s)
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "〔邮箱已打码〕")
    .replace(/(?<![\dA-Za-z])\d{17}[\dXx](?![\dA-Za-z])/g, "〔证件号已打码〕")
    .replace(/(?<!\d)\d{16,19}(?!\d)/g, "〔卡号已打码〕")
    .replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, "〔手机号已打码〕")
    .replace(/(?<!\d)0\d{2,3}-?\d{7,8}(?!\d)/g, "〔电话已打码〕");
}

/* ---------- 红线：模型产出里的收益承诺，服务端确定性改写 ---------- */
// 在 engine.js 的规则之外再加两条更严的：任何「数字 + %」、任何「数字 + 倍」都视为效果承诺
const EXTRA = [/\d+(?:\.\d+)?\s*(?:%|％|个百分点)/, /\d+(?:\.\d+)?\s*倍/];
const MODEL_RED = [...RED_LINE, ...EXTRA];
// 模型不得报价：方案文字里的金额改成指向公式表
const MONEY = /(?:¥|￥)\s*\d[\d,.]*\s*(?:万|千)?(?:元)?|\d[\d,.]*\s*(?:万|千)?元|\d+(?:\.\d+)?\s*万(?![一个物])/;
export const RED_MARK = "〔不承诺效果，以试点记录为准〕";
export const MONEY_MARK = "（费用见工期与价格表）";
export function modelRedHits(text = "") {
  const hits = [];
  for (const re of MODEL_RED) {
    const m = String(text).match(new RegExp(re.source, "g"));
    if (m) hits.push(...m);
  }
  return hits;
}
/** 改写一段模型文字；返回 { text, red, money }（改写次数） */
export function scrub(text = "", { money = false } = {}) {
  let out = String(text || ""),
    red = 0,
    cash = 0;
  for (const re of MODEL_RED)
    out = out.replace(new RegExp(re.source, "g"), () => {
      red++;
      return RED_MARK;
    });
  if (money)
    out = out.replace(new RegExp(MONEY.source, "g"), () => {
      cash++;
      return MONEY_MARK;
    });
  return { text: out.replace(/(〔不承诺效果，以试点记录为准〕)+/g, RED_MARK), red, money: cash };
}
/** 验收指标只能是过程指标：命中红线的条目整条换成可记录的过程指标 */
export function processMetrics(stage = "这个环节") {
  return [
    "「" + stage + "」每条记录的平均处理时长：试点前人工记一周作基线，试点期间每周记录",
    "人工复核修改条数：智能体草稿被人工改动的条数和原因，按周汇总",
    "漏检与错检条数：每周随机抽查，逐条记录问题类型",
  ];
}

/* ---------- 企业画像 ---------- */
export const PROFILE_KEYS = ["company", "industry", "headcount", "business", "roles", "flows", "pains", "dataSources", "systems", "noSystems", "constraints", "budget", "timeline", "priority"];
export const emptyProfile = () => ({
  company: "",
  industry: "",
  headcount: null,
  business: "",
  roles: [],
  flows: [],
  pains: [],
  dataSources: [],
  systems: [],
  noSystems: false,
  constraints: [],
  budget: "",
  timeline: "",
  priority: "",
});
const str = (x, n) => (typeof x === "string" ? x : x == null ? "" : String(x)).replace(/\s+/g, " ").trim().slice(0, n);
const strs = (a, n, k) =>
  (Array.isArray(a) ? a : [])
    .map((x) => str(x, k))
    .filter(Boolean)
    .slice(0, n);
const ids = (a, list) => {
  const ok = new Set(list.map((d) => d.id));
  return [...new Set((Array.isArray(a) ? a : []).map(String).filter((x) => ok.has(x) && x !== "none"))];
};
const uniqBy = (a, key) => {
  const seen = new Set();
  return a.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
/** 校验画像（来自模型或来自浏览器），丢掉不认识的字段和取值 */
export function cleanProfile(p = {}) {
  p = p && typeof p === "object" ? p : {};
  const hc = Number(p.headcount);
  return {
    company: str(p.company, 30),
    industry: INDUSTRIES.includes(p.industry) ? p.industry : "",
    headcount: Number.isFinite(hc) && hc > 0 && hc < 1e6 ? Math.round(hc) : null,
    business: str(p.business, 50),
    roles: strs(p.roles, 8, 12),
    flows: strs(p.flows, 10, 16),
    pains: uniqBy(
      (Array.isArray(p.pains) ? p.pains : [])
        .map((x) => (typeof x === "string" ? { what: str(x, 24), quote: "" } : { what: str(x?.what, 24), quote: str(x?.quote, 40) }))
        .filter((x) => x.what),
      (x) => x.what,
    ).slice(0, 6),
    dataSources: ids(p.dataSources, DATA),
    systems: ids(p.systems, SYSTEMS),
    noSystems: p.noSystems === true,
    constraints: ids(p.constraints, GUARDS),
    budget: str(p.budget, 30),
    timeline: str(p.timeline, 30),
    priority: str(p.priority, 40),
  };
}
/** 本轮抽取的增量合并进画像：数组取并集，文字有新值才覆盖 */
export function mergeProfile(prev, patch) {
  const a = cleanProfile(prev),
    b = cleanProfile(patch);
  const out = { ...a };
  for (const k of ["company", "industry", "business", "budget", "timeline", "priority"]) if (b[k]) out[k] = b[k];
  if (b.headcount) out.headcount = b.headcount;
  for (const k of ["roles", "flows", "dataSources", "systems", "constraints"]) out[k] = [...new Set([...a[k], ...b[k]])];
  out.pains = uniqBy([...a.pains, ...b.pains], (x) => x.what).slice(0, 6);
  out.noSystems = out.systems.length ? false : a.noSystems || b.noSystems;
  return out;
}
/** 原话核对：模型给的「原话」必须逐字出现在受访者的回答里 */
const norm = (s) => String(s || "").replace(/[\s「」『』“”"'‘’]/g, "");
export function quoteIn(quote, corpus) {
  const q = norm(quote).replace(/^[，,。；;：:]+|[，,。；;：:…]+$/g, "");
  if (q.length < 3) return "";
  const c = norm(corpus);
  const parts = q.split(/…+|\.{3,}/).filter(Boolean);
  if (parts.length && parts.every((p) => p.length >= 3 && c.includes(p))) return str(quote, 60).replace(/^[「“"]|[」”"]$/g, "");
  return "";
}
/** 画像里的原话片段也要核对 */
export function verifyProfile(p, corpus) {
  return { ...p, pains: p.pains.map((x) => ({ ...x, quote: x.quote ? quoteIn(x.quote, corpus) : "" })) };
}

/** 访谈文字的总和（核对原话用） */
export const corpusOf = (answers) =>
  Object.values(answers)
    .map((a) => [a.name, a.text, ...Object.values(a.picks || {}).flat()].filter(Boolean).join("。"))
    .join("\n");

/** 规则识别 + 模型画像 → 计价用的企业事实（取并集；价格公式只认这里的取值） */
export function factsWith(answers, profile, clean) {
  const f = facts(answers, clean);
  const p = cleanProfile(profile);
  const named = (answers.base?.name || "").trim();
  const size = f.size || (p.headcount ? parseSize(p.headcount + " 人") : "");
  const budget = f.budget || parseBudget(p.budget);
  const months = f.months || parseMonths(p.timeline);
  return {
    ...f,
    name: named || !p.company ? f.name : clean ? clean(p.company) : p.company,
    industry: answers.base?.picks?.industry?.[0] || (f.industry !== "其他" ? f.industry : p.industry || f.industry),
    size,
    tier: size ? SIZES.indexOf(size) : f.tier,
    data: [...new Set([...f.data, ...p.dataSources])],
    sys: [...new Set([...f.sys, ...p.systems])],
    guard: [...new Set([...f.guard, ...p.constraints])],
    budget,
    budgetLabel: f.budgetLabel || (budget ? (p.budget && p.budget.length <= 12 ? p.budget : fmtWan(budget)) : ""),
    months,
    timeLabel: f.timeLabel || (months ? (p.timeline && p.timeline.length <= 12 ? p.timeline : "约 " + fmtNum(months) + " 个月") : ""),
  };
}

/* ---------- 模型产出 → 校验 ---------- */
export const ASPECTS = ["业务与流程", "关键痛点", "数据基础", "系统现状", "人工把关与合规", "预算与节奏", "最想先解决"];
export const LEVELS = ["较好", "一般", "薄弱"];
export const DIMS = ["数据基础", "流程标准化", "系统对接", "人员与合规"];

/** 现状诊断：{ summary, items:[{aspect, finding, quote}], readiness:[{dim, level, note}] } */
export function cleanDiag(d, corpus, tally) {
  d = d && typeof d === "object" ? d : {};
  const s = (x, n, field) => {
    const r = scrub(str(x, n));
    if (r.red) tally.push(field);
    return r.text;
  };
  const items = (Array.isArray(d.items) ? d.items : [])
    .map((x) => ({
      aspect: ASPECTS.includes(x?.aspect) ? x.aspect : str(x?.aspect, 10),
      finding: s(x?.finding, 90, "现状诊断"),
      quote: quoteIn(x?.quote, corpus),
    }))
    .filter((x) => x.aspect && x.finding)
    .slice(0, 8);
  const readiness = DIMS.map((dim) => {
    const r = (Array.isArray(d.readiness) ? d.readiness : []).find((x) => x?.dim === dim) || {};
    return { dim, level: LEVELS.includes(r.level) ? r.level : "一般", note: s(r.note, 36, "准备度") || "访谈中信息不足，试点前再确认" };
  });
  if (items.length < 4) throw new Error("现状诊断条目太少");
  return { summary: s(d.summary, 90, "总体判断"), items, readiness };
}

/** 选型：3 个智能体（模板不重复），数据来源和系统只能是企业已有的 */
export function cleanPlan(plan, { answers, f, corpus, clean }, tally) {
  const list = Array.isArray(plan?.agents) ? plan.agents : [];
  const ranked = rank(answers, clean);
  const out = [];
  for (const a of list) {
    const t = TEMPLATES.find((x) => x.id === a?.tpl);
    if (!t || out.some((o) => o.t.id === t.id)) continue;
    const s = (x, n, field) => {
      const r = scrub(str(x, n), { money: true });
      if (r.red) tally.push(field);
      return r.text;
    };
    // 推荐理由由方案细化那一步写（带原话）；这里先放规则打分的理由，细化失败时用它
    const rw = (ranked.find((r) => r.t.id === t.id)?.why || []).slice(0, 2).map((text) => ({ text, quote: "" }));
    const why = rw.length ? rw : [{ text: "与访谈中提到的「" + t.pain + "」直接相关", quote: "" }];
    const level = Object.keys(CX).includes(a.complexity) ? a.complexity : "标准";
    out.push({
      t,
      source: "ai",
      name: s(a.name, 14, "智能体名称").replace(/[「」"“”]/g, "") || t.name,
      stage: s(a.stage, 22, "解决环节") || t.pain,
      why,
      uses: ids(a.dataUsed, DATA).filter((d) => f.data.includes(d)),
      sys: ids(a.systemsUsed, SYSTEMS)
        .filter((x) => f.sys.includes(x))
        .slice(0, 3),
      cx: { level, why: s(a.complexityWhy, 40, "复杂度理由") },
    });
    if (out.length === 3) break;
  }
  if (!out.length) throw new Error("模型没有给出可用的智能体建议");
  // 不足 3 个：用规则打分的结果补齐，并如实标注
  if (out.length < 3)
    for (const c of ranked) {
      if (out.length === 3) break;
      if (out.some((o) => o.t.id === c.t.id)) continue;
      out.push({ t: c.t, source: "rule", name: c.t.name, stage: c.t.pain, why: c.why.slice(0, 2).map((text) => ({ text, quote: "" })), uses: null, sys: null, cx: null });
    }
  return out;
}

// 判断模型写的复核点是否已经覆盖了某条企业要求（按 engine.extraReview 的句首对应）
const COVER = [
  ["电话、地址", /电话|地址|个人信息|隐私|脱敏/],
  ["不生成用药", /用药|诊疗|药师|医生/],
  ["保留每次", /记录|留痕|监管|存档/],
  ["选用可本地", /本地|不出公司|私有化|内网/],
  ["涉及金额", /金额|付款|改价|赊账/],
  ["需要签字", /签字|签批|审批/],
];
const WEEK = /^第\s*(\d+)(?:\s*[–\-~至到]\s*(\d+))?\s*周$/;
/** 方案细节：做什么、输入/输出、谁在用、接哪些系统、第一周试点、按周推进、验收指标（过程指标）、复核点、风险 */
export function cleanDetail(d, pick, k, tally, no, corpus = "") {
  d = d && typeof d === "object" ? d : {};
  const t = pick.t;
  const tag = (field) => field + "（" + "①②③"[no - 1] + "）";
  const s = (x, n, field) => {
    const r = scrub(str(x, n), { money: true });
    if (r.red) tally.push(tag(field));
    return r.text;
  };
  const W = Math.min(6, Math.max(2, k.weeks[1]));
  const week1 = strs(d.week1, 4, 46)
    .map((x) => s(x, 46, "第一周试点"))
    .filter(Boolean);
  let rollout = (Array.isArray(d.rollout) ? d.rollout : [])
    .map((x) => {
      const m = WEEK.exec(str(x?.w, 12));
      if (!m) return null;
      const a = +m[1],
        b = m[2] ? +m[2] : a;
      if (a < 2 || b > W || b < a) return null;
      return [a === b ? "第 " + a + " 周" : "第 " + a + "–" + b + " 周", s(x?.do, 60, "按周推进")];
    })
    .filter((x) => x && x[1])
    .slice(0, 5);
  const fallbackPlan = weekPlan(t.steps, W);
  if (!rollout.length) rollout = fallbackPlan.slice(1);
  let metrics = [];
  for (const m of strs(d.metrics, 4, 70)) {
    if (modelRedHits(m).length || MONEY.test(m)) {
      tally.push(tag("验收指标"));
      continue; // 整条换成过程指标
    }
    metrics.push(m);
  }
  const defaults = processMetrics(pick.stage);
  let i = 0;
  while (metrics.length < 3) metrics.push(defaults[i++]);
  metrics = metrics.slice(0, 4);
  // 企业提出的把关与合规要求：模型已经写到的不重复，没写到的补在后面
  const review0 = s(d.review, 120, "人工复核点") || t.review;
  const missing = reviewFor(t, k.f.guard).filter((x) => !COVER.some(([head, re]) => x.startsWith(head) && re.test(review0)));
  const review = review0 + (missing.length ? (/[。；;.!！]$/.test(review0) ? "" : "。") + "另外（企业要求）：" + missing.join("；") + "。" : "");
  const why = (Array.isArray(d.why) ? d.why : [])
    .map((w) => (typeof w === "string" ? { text: w } : w || {}))
    .map((w) => ({ text: s(w.text, 60, "推荐理由"), quote: quoteIn(w.quote, corpus) }))
    .filter((w) => w.text)
    .slice(0, 2);
  return {
    why: why.length ? why : null,
    task: s(d.task, 100, "做什么") || t.task,
    input: s(d.input, 70, "输入") || t.input,
    output: s(d.output, 70, "输出") || t.output,
    users: s(d.users, 30, "谁在用") || "业务负责人与一线操作人员",
    systemsText: s(d.systems, 70, "对接系统") || (k.sys.length ? labels(SYSTEMS, k.sys) : "不对接系统，先用导出的表格"),
    week1: week1.length >= 2 ? week1 : [fallbackPlan[0][1]],
    plan: [["第 1 周", (week1.length >= 2 ? week1 : [fallbackPlan[0][1]]).join("；")], ...rollout],
    metrics,
    accept: metrics.join("；"),
    review,
    risk: s(d.risk, 120, "风险与前提") || t.risk,
  };
}
/** 模型细化失败时，这一项用模板内容补全（如实标注） */
export function templateDetail(pick, k) {
  const t = pick.t;
  const W = Math.min(6, Math.max(2, k.weeks[1]));
  const plan = weekPlan(t.steps, W);
  const rx = reviewFor(t, k.f.guard);
  return {
    task: t.task,
    input: t.input,
    output: t.output,
    users: "业务负责人与一线操作人员",
    systemsText: k.sys.length ? labels(SYSTEMS, k.sys) : "不对接系统，先用导出的表格",
    week1: [plan[0][1]],
    plan,
    metrics: processMetrics(pick.stage),
    accept: t.accept,
    review: t.review + (rx.length ? "另外：" + rx.join("；") + "。" : ""),
    risk: t.risk,
  };
}

/** 一个选定的智能体 → 套公式算人天、价格、工期（模型不参与计算） */
export function priced(pick, f) {
  const k = costOf(pick.t, f, pick.cx ? { uses: pick.uses, sys: pick.sys, cx: pick.cx } : {});
  return { ...k, f };
}

/* ---------- 组装报告（与规则版本同一形状，另带模型字段） ---------- */
export function assemble({ answers, f, picks, costs, details, diag, diagRule, meta = {}, rewritten = 0, modelFixes = [], sources = {} }) {
  const sugs = picks.map((p, i) => {
    const k = costs[i];
    const d = details[i];
    const t = p.t;
    const { f: _f, ...cost } = k;
    const why = d.why && d.why.length ? d.why : p.why;
    return {
      no: i + 1,
      id: t.id,
      tpl: t.name,
      name: p.name,
      stage: p.stage,
      source: p.source === "rule" ? "rule" : sources.details?.[i] || "ai",
      why: why.map((w) => w.text + (w.quote ? "——原话「" + w.quote + "」" : "")),
      whyQuotes: why,
      cx: p.cx,
      users: d.users,
      systemsText: d.systemsText,
      week1: d.week1,
      metrics: d.metrics,
      task: d.task,
      input: d.input,
      output: d.output,
      data: t.data + (k.srcs.length ? "（来源：" + labels(DATA, k.srcs) + "）" : ""),
      review: d.review,
      plan: d.plan,
      accept: d.accept,
      risk: d.risk,
      ...cost,
    };
  });
  const status = diag
    ? diag.items.map((x) => [x.aspect, x.finding + (x.quote ? " 原话：「" + x.quote + "」" : "")])
    : diagRule;
  const r = {
    company: { name: f.name, industry: f.industry, size: f.size || "人数未说明" },
    meta: {
      source: meta.source || "live",
      engine: "ai",
      model: meta.model || "", // 取接口返回的模型名
      genMs: meta.genMs || null,
      sample: meta.sample,
      startedAt: meta.startedAt || null,
      finishedAt: meta.finishedAt || null,
      questions: meta.questions || MAIN_COUNT,
      date: meta.date || "",
    },
    status,
    diag: diag || null,
    sugs,
    ...totals(f, sugs),
    basis: BASIS,
    assumptions: ASSUMPTIONS,
    disclaimer: DISCLAIMER,
    rewritten,
    ai: { status: diag ? "ai" : "rule", plan: "ai", details: sugs.map((s) => s.source), errors: sources.errors || [] },
  };
  const hits = redlineScan(reportText(r));
  r.redline = { ok: hits.length === 0, hits, rules: RED_RULES, modelFixes };
  return r;
}

/** 给模型看的模板库（只列 id、名称、对应环节和做什么） */
export const catalog = () => TEMPLATES.map((t) => `${t.id}｜${t.name}｜${t.pain}｜${t.task.slice(0, 44)}`).join("\n");
export { isAnswered };
