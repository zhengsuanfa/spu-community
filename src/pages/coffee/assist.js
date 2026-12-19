// 机器人咖啡厅 · 模型相关的纯逻辑（服务端校验与浏览器降级共用，不碰 DOM / window）
//   1. 一句话可用时段：规则解析（降级）+ 统一校验（模型输出与规则输出走同一个 normalizeAvail）
//   2. 口令动作表：模型只能从这里选；规则解析器作为降级
//   3. 尊重用语与隐私：服务端对模型输出再兜底一次
//   4. 排班事实：由排班结果 + 可用时段确定性算出，模型只负责把事实说清楚
import { WEEK, OPEN, CLOSE, SLOTS, STATIONS, COURSES, EMPLOYEES, DAY_MAX } from "./data.js";
import { toWindows, range, hm, windowsText, verify, gapWhy, describe, nameOf } from "./logic.js";

/* ---------- 隐私与尊重 ---------- */
// 发给模型前打码：11 位以上数字（手机号）、18 位证件号
export function maskPrivate(text) {
  return String(text || "")
    .replace(/\d{17}[\dXx]/g, "[已隐去]")
    .replace(/\d{11,}/g, "[已隐去]");
}
// 页面上不应出现的说法（标签化、怜悯、催促、个人信息）
export const BANNED = /残疾|残障|残废|伤残|病人|患者|可怜|不幸|弱势|缺陷|障碍者|帮扶对象|身份证|手机号|赶紧|赶快|快点|抓紧时间|磨蹭|\d{11}/;
const SWAP = [
  [/(残疾|残障|伤残|残废)(?:人士|人员|人|朋友|员工|伙伴|者)*/g, "伙伴"],
  [/(视障|听障|障碍)者/g, "伙伴"],
  [/(病人|患者|帮扶对象|弱势群体)(?:伙伴)?/g, "伙伴"],
  [/弱势/g, ""],
  [/(很|非常)?(可怜|不幸)的?/g, ""],
  [/缺陷/g, "不同"],
  [/(请)?(赶紧|赶快|快点儿?|抓紧时间|别磨蹭|不要磨蹭|磨蹭)/g, ""],
  [/身份证号?(码)?|手机号(码)?/g, "个人信息"],
  [/\d{11,}/g, "[已隐去]"],
];
/** 确定性兜底：把模型输出里不尊重或涉及个人信息的说法替换掉 */
export function respectful(text) {
  let t = String(text || "");
  for (const [re, to] of SWAP) t = t.replace(re, to);
  return t.replace(/(伙伴)+/g, "伙伴").replace(/，，+/g, "，").replace(/^[，、。\s]+/, "");
}

/* ---------- 中文数字与星期 ---------- */
const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
export function cnNum(s) {
  s = String(s || "");
  if (/^\d+$/.test(s)) return +s;
  if (s === "十") return 10;
  if (/^十.$/.test(s)) return 10 + (CN[s[1]] ?? 0);
  if (/^.十$/.test(s)) return (CN[s[0]] ?? 0) * 10;
  if (/^.十.$/.test(s)) return (CN[s[0]] ?? 0) * 10 + (CN[s[2]] ?? 0);
  return CN[s] ?? NaN;
}
const DAYCH = { 一: 0, 二: 1, 三: 2, 四: 3, 五: 4, 六: 5, 日: 6, 天: 6, 1: 0, 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 7: 6 };
const DAYNAMES = WEEK.map((w) => w[0]);

/* ---------- 一句话可用时段：统一校验 ----------
 * 模型和规则解析器都输出同一种「原始结构」：
 *   { mode: "replace"|"add"|"remove", available:[{day:1-7, from, to}], unavailable:[…], maxHoursPerWeek, unclear }
 * normalizeAvail 用确定性代码校验：星期 1–7、时间按营业时间 10:00–18:00 截取、半点向内取整到整点、
 * 数组大小与上限范围；每一处调整都写进 notes，告诉伙伴。
 */
const MODES = ["replace", "add", "remove"];
function dayOf(v) {
  if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 7) return v - 1;
  const s = String(v ?? "").trim();
  if (/^[1-7]$/.test(s)) return +s - 1;
  const m = s.match(/^(?:周|星期|礼拜)([一二三四五六日天])$/);
  if (m) return DAYCH[m[1]];
  return -1;
}
function hourOf(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{1,2})(?:[:：](\d{1,2}))?$/);
  if (m) return +m[1] + (m[2] ? +m[2] / 60 : 0);
  m = s.match(/^(\d{1,2}(?:\.\d+)?)$/);
  if (m) return +m[1];
  return NaN;
}
const fmtH = (h) => String(Math.floor(h)).padStart(2, "0") + ":" + String(Math.round((h % 1) * 60)).padStart(2, "0");

export function normalizeAvail(raw) {
  const notes = [];
  const r = raw && typeof raw === "object" ? raw : {};
  const mode = MODES.includes(r.mode) ? r.mode : "replace";
  const outside = [];
  const empty = () => WEEK.map(() => new Set());
  const add = empty(),
    del = empty();
  const take = (list, into, kind) => {
    if (!Array.isArray(list)) return;
    if (list.length > 30) notes.push("时段太多，只处理前 30 段。");
    for (const it of list.slice(0, 30)) {
      if (!it || typeof it !== "object") continue;
      const d = dayOf(it.day);
      let a = hourOf(it.from),
        b = hourOf(it.to);
      if (d < 0) {
        notes.push("有一段时间没说清是星期几，已略过。");
        continue;
      }
      if (!Number.isFinite(a) || !Number.isFinite(b)) {
        notes.push(DAYNAMES[d] + "的时间没有说清，已略过。");
        continue;
      }
      if (b === 0) b = 24;
      if (b <= a) {
        notes.push(DAYNAMES[d] + " " + fmtH(a) + "–" + fmtH(b) + " 结束早于开始，已略过。");
        continue;
      }
      const a0 = a,
        b0 = b;
      if (a < OPEN || b > CLOSE) {
        const outs = [];
        if (a < OPEN) outs.push(fmtH(a) + "–" + fmtH(Math.min(b, OPEN)));
        if (b > CLOSE) outs.push(fmtH(Math.max(a, CLOSE)) + "–" + fmtH(b));
        if (kind === "add") outside.push([d, outs.join("、")]);
        a = Math.max(a, OPEN);
        b = Math.min(b, CLOSE);
      }
      const ia = Math.ceil(a - 1e-9),
        ib = Math.floor(b + 1e-9);
      if ((ia !== a || ib !== b) && a < b && kind === "add")
        notes.push(DAYNAMES[d] + " " + fmtH(a0 < OPEN ? a : a0) + "–" + fmtH(b0 > CLOSE ? b : b0) + " 按整点计为 " + hm(ia) + "–" + hm(ib) + "。");
      for (let h = ia; h < ib; h++) into[d].add(h);
    }
  };
  take(r.available, add, "add");
  take(r.unavailable, del, "del");
  // 营业时间以外的部分：相同时间合并成一句（“周一、周二 19:00–22:00 不在营业时间内”）
  const byText = new Map();
  for (const [d, t] of outside) byText.set(t, [...(byText.get(t) || []), d]);
  for (const [t, ds] of byText) notes.unshift((ds.length === 7 ? "每天" : [...new Set(ds)].map((d) => DAYNAMES[d]).join("、")) + " " + t + " 不在营业时间 10:00–18:00 内，已去掉。");
  let max = null;
  const mv = r.maxHoursPerWeek;
  if (mv !== null && mv !== undefined && mv !== "") {
    const n = Math.round(Number(mv));
    if (Number.isFinite(n) && n > 0) {
      max = Math.max(2, Math.min(40, n));
      if (max !== n) notes.push("每周上限按 " + max + " 小时计（可填 2–40）。");
    }
  }
  const unclear = typeof r.unclear === "string" && r.unclear.trim() ? respectful(r.unclear.trim().slice(0, 60)) : null;
  const toArr = (sets) => sets.map((s) => [...s].sort((x, y) => x - y));
  const out = { mode, add: toArr(add), del: toArr(del), max, notes: [...new Set(notes)], unclear };
  const noHours = out.add.every((x) => !x.length) && out.del.every((x) => !x.length);
  if (noHours && max !== null) out.mode = "add"; // 只说了每周上限：时段保持不变
  out.empty = noHours && max === null;
  // 整句在描述可用时间，却没有一段落在营业时间内：不允许直接确认（否则会把本周清空）
  out.nothingInHours = out.empty;
  return out;
}

/** 把整理好的结果应用到当前可用时段上（不改原数组） */
export function applyAvail(hours, max, n) {
  const cur = hours.map((x) => [...x]);
  let next;
  if (n.mode === "replace") next = n.add.map((x, d) => x.filter((h) => !n.del[d].includes(h)));
  else if (n.mode === "add") next = cur.map((x, d) => [...new Set([...x, ...n.add[d]])].filter((h) => !n.del[d].includes(h)).sort((a, b) => a - b));
  else next = cur.map((x, d) => x.filter((h) => !n.del[d].includes(h)));
  return { hours: next, max: n.max ?? max };
}

/** 读回给伙伴确认的一句话（确定性生成，和表格预览一致） */
export function availReadback(hours, max, n) {
  const days = WEEK.map(([w], d) => (hours[d].length ? w + " " + toWindows(hours[d]).map(range).join("、") : null)).filter(Boolean);
  const verb = n.mode === "replace" ? "整周改为" : n.mode === "add" ? "加上后为" : "去掉后为";
  return verb + "：" + (days.length ? days.join("；") : "本周都不排班") + (n.mode === "replace" && days.length && days.length < 7 ? "；其他日子不排班" : "") + "；每周最多 " + max + " 小时。";
}

/* ---------- 一句话可用时段：规则解析（模型不可用时的降级） ---------- */
const NUM = "(\\d{1,2}|[一二两三四五六七八九十]{1,3})";
const PART = "(上午|早上|早晨|中午|下午|傍晚|晚上|夜里)?";
const PARTS = { 上午: [10, 12], 早上: [10, 12], 早晨: [10, 12], 中午: [12, 14], 下午: [14, 18], 傍晚: [17, 19], 晚上: [18, 22], 夜里: [20, 23] };
function toH(h, part, min) {
  let v = cnNum(h);
  if (!Number.isFinite(v)) return NaN;
  if ((part === "下午" || part === "傍晚" || part === "晚上" || part === "夜里") && v < 12) v += 12;
  else if (part === "中午" && v <= 3) v += 12;
  else if (!part && v >= 1 && v <= 7) v += 12; // 营业时间语境：“两点到五点”= 14:00–17:00
  if (min === "半") v += 0.5;
  else if (min && /^\d+$/.test(min)) v += +min / 60;
  return v;
}
function daysIn(c) {
  const out = new Set();
  let t = c;
  const DC = "[一二三四五六日天1-7]";
  t = t.replace(new RegExp("(?:周|星期|礼拜)(" + DC + ")\\s*(?:到|至|-|~|—|–)\\s*(?:周|星期|礼拜)?(" + DC + ")", "g"), (_, a, b) => {
    for (let d = DAYCH[a]; d <= DAYCH[b]; d++) out.add(d);
    return " ";
  });
  t = t.replace(new RegExp("(?:周|星期|礼拜)(" + DC + "(?:[、和及与跟,，]?(?:周|星期|礼拜)?" + DC + "(?![点时:：号]))*)", "g"), (_, s) => {
    for (const ch of s) if (ch in DAYCH) out.add(DAYCH[ch]);
    return " ";
  });
  if (/工作日|平日|周一到周五/.test(t)) [0, 1, 2, 3, 4].forEach((d) => out.add(d));
  if (/周末|双休/.test(t)) [5, 6].forEach((d) => out.add(d));
  if (/每天|天天|每日|一周七天|每一天/.test(t)) WEEK.forEach((_, d) => out.add(d));
  return [...out].sort((a, b) => a - b);
}
function timesIn(c) {
  const out = [];
  let t = c.replace(/(?:周|星期|礼拜)[一二三四五六日天1-7]/g, " "); // 先去掉星期，免得“周三九点”被读成“三九点”
  const re = new RegExp(PART + "\\s*" + NUM + "(?:\\s*[:：点时]\\s*(\\d{1,2}|半)?)?\\s*(?:分)?\\s*(?:到|至|-|~|—|–)\\s*" + PART + "\\s*" + NUM + "(?:\\s*[:：点时]\\s*(\\d{1,2}|半)?)?", "g");
  t = t.replace(re, (_, p1, h1, m1, p2, h2, m2) => {
    const ctx = p1 || (c.match(/上午|早上|早晨|中午|下午|傍晚|晚上|夜里/) || [])[0];
    const a = toH(h1, ctx, m1);
    let b = toH(h2, p2 || ctx, m2);
    if (Number.isFinite(a) && Number.isFinite(b) && b <= a && b + 12 <= 24) b += 12;
    if (Number.isFinite(a) && Number.isFinite(b)) out.push([a, b]);
    return " ";
  });
  t = t.replace(new RegExp(PART + "\\s*" + NUM + "\\s*[点时](半)?\\s*(?:以后|之后|后|起)", "g"), (_, p, h, half) => {
    const a = toH(h, p || (c.match(/上午|中午|下午|晚上/) || [])[0], half);
    if (Number.isFinite(a)) out.push([a, CLOSE]);
    return " ";
  });
  t = t.replace(new RegExp(PART + "\\s*" + NUM + "\\s*[点时](半)?\\s*(?:以前|之前|前)", "g"), (_, p, h, half) => {
    const b = toH(h, p || (c.match(/上午|中午|下午|晚上/) || [])[0], half);
    if (Number.isFinite(b)) out.push([OPEN, b]);
    return " ";
  });
  for (const [w, r] of Object.entries(PARTS)) if (t.includes(w)) out.push(r);
  if (/全天|一整天|整天|全日/.test(t)) out.push([OPEN, CLOSE]);
  return out;
}
export function ruleAvail(text) {
  const s = maskPrivate(text).slice(0, 200);
  const clauses = s.split(/[，,。；;！!？?\n]+|(?:另外|还有|但是|不过)/).map((x) => x.trim()).filter(Boolean);
  const NEG = /不行|不可以|不能|没空|没时间|不方便|有事|去掉|取消|删掉|除了|除/;
  const ADD = /另外|再加|加上|增加|多加|额外|也想加/;
  const available = [],
    unavailable = [];
  let carry = [],
    unresolved = null,
    any = false,
    anyPos = false;
  const push = (list, days, times) => days.forEach((d) => times.forEach(([a, b]) => list.push({ day: d + 1, from: a, to: b })));
  for (const c of clauses) {
    const days = daysIn(c);
    const times = timesIn(c);
    const neg = NEG.test(c);
    if (!days.length && !times.length) continue;
    any = true;
    if (neg) {
      // “除了周三”：从本句或全周里排除
      const ds = days.length ? days : carry;
      push(unavailable, ds, times.length ? times : [[OPEN, CLOSE]]);
      continue;
    }
    anyPos = true;
    if (days.length && times.length) {
      push(available, unresolved ? [...unresolved, ...days] : days, times); // “周二，周四下午…”：前一句只有星期，沿用这句的时间
      carry = days;
      unresolved = null;
    } else if (days.length) {
      if (unresolved) push(available, unresolved, [[OPEN, CLOSE]]);
      unresolved = days;
      carry = days;
    } else {
      const ds = unresolved || (carry.length ? carry : WEEK.map((_, d) => d));
      push(available, ds, times);
      unresolved = null;
    }
  }
  if (unresolved) push(available, unresolved, [[OPEN, CLOSE]]);
  // “除了周三都可以”这类：有排除、没有具体可用日 → 其余每天全天
  if (/除了?/.test(s) && !available.length && unavailable.length && /都|其他|其余/.test(s)) {
    WEEK.forEach((_, d) => available.push({ day: d + 1, from: OPEN, to: CLOSE }));
    anyPos = true;
  }
  let max = null;
  const m = s.match(new RegExp("(?:每周|一周|每星期|一星期|每个星期)[^，,。0-9一二两三四五六七八九十]{0,8}" + NUM + "\\s*个?\\s*(?:小时|钟头)"));
  if (m) max = cnNum(m[1]);
  const mode = ADD.test(s) ? "add" : !anyPos && unavailable.length ? "remove" : "replace";
  return {
    mode,
    available,
    unavailable,
    maxHoursPerWeek: max,
    unclear: any || max ? null : "没有找到星期几和时间，可以说「周二下午两点到五点」。",
  };
}

/* ---------- 口令动作表（模型只能从这里选） ---------- */
export const ACTIONS = [
  ["start", "开始上岗 / 开始计时（需先完成两门必修课）"],
  ["pause", "暂停计时（暂停期间不计工时）"],
  ["resume", "继续计时"],
  ["end", "结束上岗：停止计时并查看本班结算"],
  ["confirm", "确认结束上岗（结算待确认时）"],
  ["schedule", "查看我的排班"],
  ["training", "打开岗前培训，可带 course 指定哪一门"],
  ["answer", "回答某门课的小题：course + option（第几个选项，1–3）"],
  ["read", "朗读本班有效工时和计薪"],
  ["read_page", "朗读当前页面的主要内容"],
  ["large", "大字模式 / 把字放大"],
  ["normal", "恢复标准字号 / 把字调小"],
  ["contrast", "高对比配色：on=true 打开，false 关闭，null 切换"],
  ["home", "回到上岗计时工作台"],
  ["help", "列出可以说的口令"],
  ["availability", "伙伴在说自己哪天几点可以工作（整理可用时段）"],
  ["clarify", "听不懂、与本页无关、或有两种以上可能"],
];
export const ACTION_IDS = ACTIONS.map((a) => a[0]);
// 动作的简短名称（显示「SAIG 理解为 …」）
export const ACTION_LABEL = {
  start: "开始上岗",
  pause: "暂停",
  resume: "继续",
  end: "结束上岗",
  confirm: "确认结束",
  schedule: "查看我的排班",
  training: "打开岗前培训",
  answer: "回答培训小题",
  read: "朗读时长",
  read_page: "朗读页面",
  large: "大字模式",
  normal: "标准字号",
  contrast: "高对比",
  home: "返回工作台",
  help: "帮助",
  availability: "整理可用时段",
  clarify: "请再说一次",
};

export const COURSE_IDS = COURSES.map((c) => c.id);

/** 校验模型给出的意图：只允许动作表里的动作，参数逐个检查；不合格的一律改为 clarify */
export function normalizeIntent(raw, text = "") {
  const r = raw && typeof raw === "object" ? raw : {};
  let action = ACTION_IDS.includes(r.action) ? r.action : "clarify";
  const course = COURSE_IDS.includes(r.course) ? r.course : null;
  let option = Number.isInteger(+r.option) && +r.option >= 1 && +r.option <= 3 ? +r.option : null;
  const on = r.on === true || r.on === false ? r.on : null;
  const conf = Number.isFinite(+r.confidence) ? Math.max(0, Math.min(1, +r.confidence)) : 0.6;
  let reply = respectful(String(r.reply || "").replace(/\s+/g, " ").trim()).slice(0, 60);
  if (action === "answer" && (!course || !option)) action = course ? "training" : "clarify";
  if (action !== "answer") option = null;
  if (conf < 0.45 && action !== "clarify" && action !== "help") action = "clarify";
  const availability = action === "availability" ? maskPrivate(String(r.availability || text)).slice(0, 200) : null;
  if (action === "clarify" && !reply) reply = "我没太听明白，可以换个说法，或者说「帮助」听听能说什么。";
  return { action, course, option, on, availability, reply, confidence: conf };
}

// 完整口令（和按钮文字一致）：本机直接执行，不必等模型
export const CANON = {
  开始上岗: "start",
  暂停: "pause",
  继续: "resume",
  结束上岗: "end",
  确认结束: "confirm",
  查看排班: "schedule",
  查看培训: "training",
  朗读时长: "read",
  朗读页面: "read_page",
  大字模式: "large",
  标准字号: "normal",
  高对比: "contrast",
  返回工作台: "home",
  帮助: "help",
};
export const canon = (text) => CANON[String(text || "").replace(/[\s，。,.！!？?、“”"'「」]/g, "")] || null;

/** 规则版口令解析（降级）：返回与模型相同的结构 */
export function ruleIntent(raw) {
  const t = String(raw || "").replace(/[\s，。,.！!？?、“”"'「」]/g, "");
  const base = { course: null, option: null, on: null, availability: null, reply: "", confidence: 1 };
  if (!t) return { ...base, action: "clarify", reply: "没有收到内容。" };
  const course = /设备|安全/.test(t) ? "safety" : /远程|操作/.test(t) ? "remote" : /礼仪|服务/.test(t) ? "etiquette" : null;
  const optM = t.match(/(?:选|答|是)(?:第)?([一二三123ABCabc])(?:个|项|条)?/);
  if (optM && course) {
    const v = optM[1];
    const option = /[aA1一]/.test(v) ? 1 : /[bB2二]/.test(v) ? 2 : 3;
    return { ...base, action: "answer", course, option };
  }
  if ((daysIn(t).length || /[点时].*(到|至|-)|(上午|下午|中午|全天).*(可以|有空|能|行)/.test(t)) && /可以|有空|能来|方便|行|不行|没空|上班时间|时段/.test(t) && !/排班|班表/.test(t))
    return { ...base, action: "availability", availability: maskPrivate(raw).slice(0, 200) };
  if (/朗读|读一下|读给我|念/.test(t) && /页面|这页|这一页|屏幕|内容/.test(t)) return { ...base, action: "read_page" };
  if (/对比/.test(t)) return { ...base, action: "contrast", on: /关|取消|不要/.test(t) ? false : /开|打开|调高|要/.test(t) ? true : null };
  const legacy = [
    [/确认/, "confirm"],
    [/结束|下岗|下班/, "end"],
    [/暂停|停一下|休息一下/, "pause"],
    [/继续|恢复计时|接着/, "resume"],
    [/开始|上岗|上班/, "start"],
    [/排班|班表|班次/, "schedule"],
    [/培训|课程|打卡|学习/, "training"],
    [/朗读|读一下|时长|多久|工时|工资|计薪/, "read"],
    [/标准|正常字|恢复字号|小字|缩小|调小/, "normal"],
    [/大字|放大|字大|调大/, "large"],
    [/工作台|返回|首页|计时页/, "home"],
    [/帮助|能说什么|怎么用|口令/, "help"],
  ];
  if (/确认/.test(t) && !/结束|下岗|结算|确认$/.test(t)) return { ...base, action: "clarify", reply: "要确认什么呢？结算时可以说「确认结束」。" };
  for (const [re, a] of legacy) if (re.test(t)) return { ...base, action: a, course: a === "training" ? course : null };
  return { ...base, action: "clarify", reply: "可以说「帮助」听听能说什么。" };
}

/* ---------- 培训问答：规则检索（降级） ---------- */
export function courseText(c) {
  return c.name + "（" + (c.required ? "必修" : "选修") + "）要点：" + c.points.map((p, i) => i + 1 + ". " + p).join(" ");
}
export function ruleAnswer(courseId, question) {
  const c = COURSES.find((x) => x.id === courseId) || COURSES[0];
  const q = String(question || "").replace(/[\s，。,.！!？?、]/g, "");
  const grams = new Set();
  for (let i = 0; i < q.length - 1; i++) grams.add(q.slice(i, i + 2));
  const all = COURSES.flatMap((x) => x.points.map((p, i) => ({ c: x, i, p, score: [...grams].filter((g) => p.includes(g)).length + (x.id === c.id ? 0.5 : 0) })));
  const best = all.sort((a, b) => b.score - a.score)[0];
  if (!best || best.score < 1.5) return "培训材料里没有直接讲到这个问题，可以问问现场同事。本课要点可以说「朗读页面」再听一遍。";
  return "培训材料《" + best.c.name + "》第 " + (best.i + 1) + " 条：" + best.p;
}

/* ---------- 排班事实（确定性）：给模型的说明素材，也是降级摘要 ---------- */
const stShort = Object.fromEntries(STATIONS.map((s) => [s.id, s.name]));
/** 校验浏览器传来的排班结果形状（服务端用） */
export function cleanPlan(input) {
  const ids = new Set(EMPLOYEES.map((e) => e.id));
  const assign = (Array.isArray(input?.assign) ? input.assign : [])
    .slice(0, 200)
    .filter((a) => a && Number.isInteger(a.d) && a.d >= 0 && a.d < 7 && Number.isInteger(a.s) && a.s >= 0 && a.s < SLOTS.length && stShort[a.st] && ids.has(a.id))
    .map((a) => ({ d: a.d, s: a.s, st: a.st, id: a.id }));
  const over = {};
  for (const [id, v] of Object.entries(input?.over || {}).slice(0, 20)) {
    if (!ids.has(id) || !v || !Array.isArray(v.hours) || v.hours.length !== 7) continue;
    over[id] = {
      hours: v.hours.map((x) => (Array.isArray(x) ? [...new Set(x.filter((h) => Number.isInteger(h) && h >= OPEN && h < CLOSE))].sort((a, b) => a - b) : [])),
      max: Math.max(0, Math.min(40, Math.round(+v.max) || 0)),
    };
  }
  const changes = (Array.isArray(input?.changes) ? input.changes : [])
    .slice(0, 30)
    .filter((c) => c && Number.isInteger(c.d) && c.d >= 0 && c.d < 7 && Number.isInteger(c.s) && c.s >= 0 && c.s < SLOTS.length && stShort[c.st])
    .map((c) => ({ d: c.d, s: c.s, st: c.st, out: (c.out || []).filter((x) => ids.has(x)).slice(0, 4), in: (c.in || []).filter((x) => ids.has(x)).slice(0, 4) }));
  const mode = ["首次排班", "重新排班", "从头重排"].includes(input?.mode) ? input.mode : "重新排班";
  return { assign, over, changes, mode };
}
export function planFacts(plan, avail) {
  const v = verify(plan, avail);
  const gaps = v.gaps.map((g) => ({
    when: WEEK[g.d][0] + " " + range(SLOTS[g.s]),
    station: stShort[g.st],
    short: g.short,
    why: gapWhy(plan, avail, g).slice(0, 3),
  }));
  const hours = Object.values(v.per).map((r) => r.hours);
  return {
    total: v.total,
    inside: v.inside,
    ok: v.ok,
    need: v.need,
    covered: v.covered,
    gapCount: v.gaps.reduce((t, g) => t + g.short, 0),
    gaps,
    people: Object.values(v.per).filter((r) => r.hours > 0).length,
    minHours: Math.min(...hours),
    maxHours: Math.max(...hours),
    problems: v.problems.length,
    changes: (plan.changes || []).slice(0, 5).map(describe),
    changeCount: (plan.changes || []).length,
    mode: plan.mode || "重新排班",
  };
}
export function factsText(f) {
  const lines = [
    `排班方式：${f.mode}`,
    `需求岗位：${f.need} 个；已排班次：${f.total} 个；其中完整落在本人可用时段内：${f.inside} 个；其他硬约束不符：${f.problems} 处`,
    `参与排班的伙伴：${f.people} 位（共 20 位）；每人本周时数在 ${f.minHours}–${f.maxHours} 小时之间，都不超过本人填写的上限，每天不超过 ${DAY_MAX} 小时`,
    `缺口：${f.gapCount} 个` + (f.gaps.length ? "" : "（全部排满）"),
    ...f.gaps.map((g) => `- ${g.when} ${g.station} 缺 ${g.short} 人；原因：${g.why.join("；")}`),
    `与上一版相比的变化：${f.changeCount} 处`,
    ...f.changes.map((c) => "- " + c),
  ];
  return lines.join("\n");
}
/** 降级摘要：和模型说明讲同样的事实 */
export function ruleSummary(f) {
  let t = `本周需求 ${f.need} 个岗位，已排 ${f.total} 个班次，${f.ok ? "全部完整落在伙伴本人填写的可用时段内" : "其中 " + (f.total - f.inside) + " 个不在本人可用时段内，请重新排班"}；每人每周不超过本人上限，每天不超过 ${DAY_MAX} 小时。`;
  if (f.gaps.length) t += `还有 ${f.gapCount} 个岗位没有排上：` + f.gaps.map((g) => g.when + " " + g.station + "（" + g.why[0].replace(/^\d+ /, "") + "）").join("；") + "。我们不会为了排满而占用任何人没填的时间。";
  else t += "所有岗位都已排满。";
  if (f.changeCount) t += `这次调整了 ${f.changeCount} 处：` + f.changes.slice(0, 2).join("；") + "。";
  return t;
}
/** 数字核对：说明里出现的每个数字都必须能在事实里找到（防止模型编造数字） */
export function numbersOK(text, facts) {
  const allowed = new Set((factsText(facts) + " 0 1 2 3 4 5 6 7 10 12 14 16 18 20 24" + (facts.ok ? " 100" : "")).match(/\d+/g));
  const bad = (String(text).match(/\d+/g) || []).filter((n) => !allowed.has(n) && !allowed.has(String(+n)));
  return { ok: bad.length === 0, bad: [...new Set(bad)] };
}

/* ---------- 朗读当前页面（确定性拼出，不经过模型） ---------- */
export { windowsText, nameOf };
