// 「信里只有你自己的话」的确定性校验。纯函数，不碰 DOM：
//   服务端 server/tasks/capsule.mjs 用它给模型输出兜底（不达标的行退回原话），
//   页面用它画「原话对照」，检查脚本 scripts/check-33.mjs 用它复核真实模型的结果。
import { QUESTIONS, provenance } from "./letter.js";

export const MAX_Q = 5; // 陪聊最多 5 问（开场 1 问固定 + 最多 4 次模型追问）
export const WRAP_SECS = 140; // 已聊满 2 段、用时超过这个秒数时，服务端不再追问，直接收尾
export const MIN_COVER = 0.8; // 每行至少 80% 的字来自原话片段（连续 ≥2 字）
export const MAX_GLUE = 5; // 每行最多新增 5 个衔接字
// 允许模型新增的「衔接字」：只有人称、助词、连词、介词这类虚词，没有任何实义词
export const GLUE = new Set([..."我你他她它们的地得了着过也还和与及跟同但而且就都又再才是在把被让给对向从到那这些个时候里上下边所以因为如果虽然然后有并或者呢吧啊呀嘛吗么一"]);
// 否定词：原话里有、整理后被悄悄删掉，意思就反了
export const NEG = new Set([..."不没别无未非莫勿"]);

const PUNCT = /[\s，,。.！!？?；;：:、"'“”‘’「」『』（）()《》〈〉【】…—\-~～·]/;
const isPunct = (c) => PUNCT.test(c);
const cps = (s) => [...String(s ?? "")];
export const len = (s) => cps(s).length;

/** 去掉标点空白后的字，记住每个字在原文里的位置（按码点） */
function bare(s) {
  const out = [];
  cps(s).forEach((c, i) => {
    if (!isPunct(c)) out.push({ c, i });
  });
  return out;
}

/**
 * 把一行信和若干条回答做对齐：贪心找最长的原话片段（连续 ≥2 字，忽略标点）。
 * @param {string} line
 * @param {(string|null)[]} answers 下标 = 回答编号 - 1；跳过的题为 null
 * @returns {{ cover:number, total:number, runs:{s:number,start:number,end:number,from:number,to:number}[], added:string, glueOk:boolean, negOk:boolean, from:number[], ok:boolean, reason:string }}
 */
export function align(line, answers) {
  const L = bare(line);
  const A = answers.map((a) => bare(a || ""));
  const S = A.map((x) => x.map((o) => o.c).join(""));
  const runs = [];
  const added = [];
  let p = 0,
    prev = null;
  while (p < L.length) {
    let best = null;
    for (let s = 0; s < S.length; s++) {
      const src = S[s];
      if (!src) continue;
      for (let j = src.indexOf(L[p].c); j >= 0; j = src.indexOf(L[p].c, j + 1)) {
        let n = 0;
        while (p + n < L.length && j + n < src.length && L[p + n].c === src[j + n]) n++;
        if (n < 2) continue;
        // 同样长时，优先接着上一段的同一条回答往下读
        const score = n + (prev && prev.s === s ? (prev.end === j ? 0.5 : j >= prev.end ? 0.25 : 0) : 0);
        if (!best || score > best.score) best = { s, start: j, end: j + n, from: p, to: p + n, score };
      }
    }
    if (best) {
      runs.push(best);
      prev = best;
      p = best.to;
    } else {
      added.push(L[p].c);
      p++;
    }
  }
  const covered = runs.reduce((n, r) => n + r.to - r.from, 0);
  const total = L.length;
  const cover = total ? covered / total : 0;
  const glueOk = added.every((c) => GLUE.has(c));
  // 否定词检查：某段原话前面紧挨着「不/没/别…」，整理后的这一行却没带上它
  let negOk = true;
  for (const r of runs) {
    const before = r.start > 0 ? S[r.s][r.start - 1] : "";
    const mine = r.from > 0 ? L[r.from - 1].c : "";
    if (before && NEG.has(before) && mine !== before) negOk = false;
  }
  const from = [...new Set(runs.map((r) => r.s + 1))].sort((a, b) => a - b);
  // 逐字标记（按码点）：true = 来自原话片段或标点，false = 新增的字
  const mask = cps(line).map((c) => isPunct(c));
  for (const r of runs) for (let k = r.from; k < r.to; k++) mask[L[k].i] = true;
  let reason = "";
  if (!total) reason = "空行";
  else if (!negOk) reason = "删掉了原话里的否定词";
  else if (!glueOk) reason = "加了原话里没有的词";
  else if (added.length > MAX_GLUE) reason = "新增的衔接字太多";
  else if (cover < MIN_COVER) reason = "原话占比不足";
  return {
    cover,
    total,
    runs: runs.map(({ score, ...r }) => r),
    added: added.join(""),
    glueOk,
    negOk,
    from,
    mask,
    ok: !reason,
    reason,
  };
}

/** 一条回答里被这一行用到的字（按码点位置），页面「原话对照」用它高亮 */
export function usedMask(line, answer) {
  const src = bare(answer || "");
  const mask = new Array(len(answer)).fill(false);
  for (const r of align(line, [answer]).runs) for (let k = r.start; k < r.end; k++) mask[src[k].i] = true;
  return mask;
}

/** 回答里所有字（不算标点）有多少出现在整封信的原话片段里 */
function usage(answer, lines) {
  const n = bare(answer).length;
  if (!n) return 1;
  let hit = 0;
  const S = bare(answer);
  const mark = new Array(n).fill(false);
  for (const l of lines) for (const r of align(l, [answer]).runs) for (let k = r.start; k < r.end; k++) mark[k] = true;
  hit = mark.filter(Boolean).length;
  return S.length ? hit / S.length : 1;
}

const SALUTE_RE = /^\s*(?:十年后的(?:我|你|自己)|亲爱的[^\s，,：:]{0,8})[：:，,]\s*/;
const SIGN_RE = /^\s*[—–-]{1,3}/;
/** 清理模型给的一行：去引号、称呼、落款、多余空白 */
export function cleanLine(t) {
  let s = String(t ?? "")
    .replace(/[\r\t]+/g, " ")
    .replace(/^\s*[“"「『]+|[”"」』]+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (SIGN_RE.test(s)) return "";
  s = s.replace(SALUTE_RE, "").trim();
  return cps(s).slice(0, 90).join("");
}

const isSub = (a, b) => {
  let j = 0;
  for (let i = 0; i < b.length && j < a.length; i++) if (a[j] === b[i]) j++;
  return j === a.length;
};
function kindOf(text, answers, a) {
  const t = text.trim();
  if (answers.some((x) => x && x.trim() === t)) return "orig";
  if (!a.added && a.from.length === 1 && isSub(cps(t).filter((c) => !isPunct(c)), cps(answers[a.from[0] - 1]).filter((c) => !isPunct(c))))
    return "trim";
  return "ai";
}

/**
 * 校验模型整理出的信：每行都要过 align()；不达标的行退回用原话（或删掉），没被用到的回答原样补回。
 * @param {{text:string, from?:number[]}[]} raw 模型给的行
 * @param {(string|null)[]} answers 下标 = 回答编号 - 1
 */
export function audit(raw, answers) {
  const valid = (n) => Number.isInteger(n) && n >= 1 && n <= answers.length && !!answers[n - 1]?.trim();
  const lines = [];
  const used = new Set();
  let reverted = 0,
    dropped = 0,
    restored = 0;
  const rows = [];
  for (const r of (Array.isArray(raw) ? raw : []).slice(0, 12))
    for (const part of String(r?.text ?? r ?? "").split(/\n+/)) rows.push({ text: part, from: r?.from });
  for (const r of rows) {
    const text = cleanLine(r.text);
    if (!text || lines.some((l) => l.text === text)) continue;
    const a = align(text, answers);
    if (a.ok) {
      lines.push({ text, from: a.from, kind: kindOf(text, answers, a), added: a.added, cover: Math.round(a.cover * 100) / 100 });
      a.from.forEach((n) => used.add(n));
      continue;
    }
    // 不达标：退回这一行声称（或实际）用到的回答原文；已经用过的就不再重复
    const claim = (Array.isArray(r.from) ? r.from.map(Number).filter(valid) : []).concat(a.from.filter(valid));
    const back = [...new Set(claim)].filter((n) => !used.has(n));
    if (!back.length) dropped++;
    for (const n of back) {
      lines.push({ text: answers[n - 1].trim(), from: [n], kind: "orig", added: "", cover: 1, reverted: a.reason || "未通过校验" });
      used.add(n);
      reverted++;
    }
  }
  // 漏掉的回答原样补回（只有口头语、不到 4 个字的除外），放在编号相邻的位置
  answers.forEach((ans, i) => {
    const n = i + 1;
    if (!ans || used.has(n) || bare(ans).length < 4) return;
    if (usage(ans, lines.map((l) => l.text)) >= 0.6) return;
    let at = 0;
    lines.forEach((l, k) => {
      if (Math.min(...l.from) < n) at = k + 1;
    });
    lines.splice(at, 0, { text: ans.trim(), from: [n], kind: "orig", added: "", cover: 1, restored: true });
    used.add(n);
    restored++;
  });
  const chars = lines.reduce((n, l) => n + bare(l.text).length, 0);
  const glue = lines.reduce((n, l) => n + len(l.added), 0);
  return { lines, stats: { lines: lines.length, chars, glue, own: chars - glue, reverted, dropped, restored } };
}

/** 把连续同类的字合并成片段：[[文字, 类别]] */
function segments(text, kindAt) {
  const out = [];
  cps(text).forEach((c, i) => {
    const k = kindAt(i);
    if (out.length && out[out.length - 1][1] === k) out[out.length - 1][0] += c;
    else out.push([c, k]);
  });
  return out;
}

/**
 * 给页面用：逐行标出处。与模型整理稿一致的行沿用服务端校验结果（新增的衔接字标 glue）；
 * 用户亲手改过 / 新写的行按 letter.js 的规则标出（改动的字标 mine）。
 * @returns {{ text, kind, from:number[], by:"model"|"rule"|"user"|"draft", segs:[string,string][], added?, cover?, reverted?, restored? }[]}
 */
export function trace(body, answers, composed = null, source = "ai") {
  // 规则版本的「整理稿」就是原话直排，按草稿一样标注，不算模型的行
  const map = new Map(source === "ai" ? (composed || []).map((l) => [l.text, l]) : []);
  const plain = new Set(source === "ai" ? [] : (composed || []).map((l) => l.text));
  return String(body || "")
    .split("\n")
    .map((t) => t.trim())
    .filter(Boolean)
    .map((text) => {
      const c = map.get(text);
      if (c) {
        const a = align(text, answers);
        return { ...c, text, by: "model", segs: segments(text, (i) => (a.mask[i] ? "" : "glue")) };
      }
      const p = provenance(text, answers.map((x) => x || "")).lines[0];
      const segs = [];
      for (const [t, mine] of p.segs) segs.push([t, mine ? "mine" : ""]);
      const by = !composed ? "draft" : plain.has(text) ? "rule" : "user";
      return { text, kind: p.kind, from: p.src ? [p.src] : [], by, segs };
    });
}

/** 整封信的统计：原话字数、模型衔接字数、用户亲手写的字数 */
export function tally(lines) {
  let total = 0,
    glue = 0,
    mine = 0,
    reverted = 0,
    model = 0;
  for (const l of lines) {
    for (const [t, k] of l.segs) {
      const n = bare(t).length;
      total += n;
      if (k === "glue") glue += n;
      if (k === "mine") mine += n;
    }
    if (l.by === "model") model++;
    if (l.reverted) reverted++;
  }
  return { total, glue, mine, own: total - glue - mine, reverted, model, lines: lines.length };
}

/** 规则版本：一条回答一行，原样排列 */
export const ruleLines = (answers) =>
  answers.map((a, i) => (a ? { text: a.trim(), from: [i + 1], kind: "orig", added: "", cover: 1 } : null)).filter(Boolean);

/* ---------------- 陪聊追问：服务端清洗 ---------------- */
// 说教、评判、夸奖、安慰类的词：出现就换成固定问题
const PREACH =
  /应该|应当|必须|一定要|要学会|学会|你要|别难过|别担心|别怕|加油|真棒|很棒|好棒|太棒|厉害|了不起|优秀|勇敢|坚强|值得|相信你|其实|说明你|看来你|道理|建议|真好|太好了|很好|不错|没关系的|辛苦/;
export function cleanQuestion(raw, k) {
  const fallback = { text: (QUESTIONS[k] || QUESTIONS[QUESTIONS.length - 1])[0], fixed: true };
  let s = String(raw ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/^\s*(?:豚豚|助手|AI|assistant)\s*[:：]\s*/i, "")
    .replace(/[“”"「」『』*#`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!/[？?]/.test(s) && /[呢吗么吧]$/.test(s)) s += "？";
  const q = s.search(/[？?]/);
  if (q < 0) return fallback;
  s = s.slice(0, q + 1).replace(/\?$/, "？");
  const n = len(s);
  if (n < 6 || n > 44 || PREACH.test(s)) return fallback;
  return { text: s, fixed: false };
}

/* ---------------- 配图描述：去掉个人信息 ---------------- */
const CITY =
  "北京|上海|天津|重庆|广州|深圳|武汉|南京|杭州|成都|西安|长沙|郑州|济南|青岛|大连|沈阳|哈尔滨|长春|石家庄|太原|合肥|南昌|福州|厦门|昆明|贵阳|南宁|海口|三亚|兰州|西宁|银川|乌鲁木齐|拉萨|呼和浩特|苏州|无锡|宁波|温州|东莞|佛山|珠海|香港|澳门|台北|台湾|汉口|武昌|汉阳|江城|光谷|长江|黄河|珠江|东湖|西湖|黄鹤楼|外滩|故宫|天安门|鼓浪屿|洱海|大理|丽江|桂林|黄山|泰山|华山|峨眉|九寨|中国|日本|美国|英国|法国|韩国";
const PLACE = new RegExp(`(?:${CITY})`, "g");
const ORG =
  /[^\s的在和与一个些着了里上下边，。、,.!?！？]{1,6}(?:省|市|县|区|镇|乡|村|路|街|巷|弄|大道|小区|公司|集团|大学|学院|中学|小学|幼儿园|医院|银行|大厦|酒店|公园|广场|车站|机场|码头)/g;
const GENERIC = new Set(
  "城市 都市 小镇 乡镇 乡村 村庄 山村 渔村 马路 小路 山路 公路 铁路 街道 老街 长街 小街 小巷 深巷 社区 小区 公园 广场 车站 码头 渡口 大道".split(" "),
);
const NICK_OK = new Set("小时 小镇 小路 小巷 小街 小船 小猫 小狗 小花 小鸟 小事 小孩 小雨 小桥 小屋 小城 老街 老家 老人 老师 老屋 老树 老房 阿姨".split(" "));
const DATE = /[0-9０-９]+\s*(?:年|月|日|号|岁|点|届|级|班|楼|层|室|栋)?|[一二三四五六七八九十〇零两百千]+(?:年|月|日|号|岁|点钟)|[A-Za-z][A-Za-z.'’-]*/g;
const CONTACT = /\S+@\S+|1[3-9]\d{9}/g;
const KIN = "女儿|儿子|闺女|孙女|孙子|外孙|妹妹|弟弟|姐姐|哥哥|老婆|老公|媳妇|对象|男友|女友|男朋友|女朋友|宝宝|同学|同事|室友|朋友|闺蜜|兄弟";
// 常见叠字副词 / 量词不是小名（慢慢、天天…）
const REDUP_OK = new Set("慢天常刚好渐偷悄静轻默早久多大小年处时人个家一许匆缓暖淡远深".split(""));
// 去掉地名后，顺带去掉紧跟的「大道 / 路 / 街」等后缀，避免留下「道映着」这样的半截词
const TAIL = "(?:大道|大街|大桥|广场|公园|路|街|道|巷|桥|站|区|湖|山)?";
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 从回答里找出可能是人名、地名、单位的词（宁可多找：只会让画面描述少几个字） */
export function piiTokens(answers) {
  const out = new Set();
  for (const a of answers) {
    const t = String(a || "");
    for (const m of t.matchAll(/(?:叫|名叫|叫做|名字是)([\u4e00-\u9fa5]{1,3})/g)) out.add(m[1]);
    for (const m of t.matchAll(ORG)) if (!GENERIC.has(m[0])) out.add(m[0]);
    for (const m of t.matchAll(/[小老阿][\u4e00-\u9fa5]/g)) if (!NICK_OK.has(m[0])) out.add(m[0]);
    // 「女儿朵朵」「同事阿杰」这类：亲友称呼后面紧跟的叠字小名
    for (const m of t.matchAll(new RegExp(`(?:${KIN})([\\u4e00-\\u9fa5])\\1`, "g"))) if (!REDUP_OK.has(m[1])) out.add(m[1] + m[1]);
    for (const m of t.matchAll(PLACE)) out.add(m[0]);
  }
  return [...out].filter((x) => len(x) >= 2).sort((a, b) => len(b) - len(a));
}

/**
 * 画面描述去个人信息：数字/日期/字母/联系方式/地名/单位，以及回答里出现过的疑似人名地名。
 * @returns {{ text:string, removed:number, fallback?:boolean }} fallback=true 表示去完个人信息太短，换成了固定描述
 */
export function scrubScene(raw, answers, { max = 60, min = 8, fallback = "" } = {}) {
  let removed = 0;
  const said = answers.filter(Boolean).join("\n");
  let s = String(raw ?? "")
    .replace(/[\r\n]+/g, "，")
    .replace(/[“”"「」『』*#`]/g, "")
    .trim();
  // 先去掉回答里出现过的疑似人名地名（最长的先去）
  for (const t of piiTokens(answers))
    if (s.includes(t)) {
      s = s.replace(new RegExp(esc(t) + TAIL, "g"), "");
      removed++;
    }
  s = s.replace(CONTACT, () => (removed++, ""));
  // 「xx公园」「xx大学」这类：通用词保留；前缀是用户说过的词（多半是真实地点）或不是通用后缀时去掉
  s = s.replace(ORG, (m) => {
    if (GENERIC.has(m)) return m;
    const g = [...GENERIC].find((w) => m.endsWith(w));
    if (g && !said.includes(m.slice(0, m.length - g.length))) return m;
    removed++;
    return "";
  });
  s = s.replace(new RegExp(PLACE.source + TAIL, "g"), () => (removed++, ""));
  s = s.replace(DATE, () => (removed++, ""));
  s = s
    .replace(/[，,、]{2,}/g, "，")
    .replace(/(^|[，,。])的/g, "$1")
    .replace(/([在于从到往向])的/g, "$1")
    .replace(/(^|[，,。])[上里边旁中]的/g, "$1")
    .replace(/^[，,。、\s]+|[，,、\s]+$/g, "")
    .replace(/\s+/g, " ");
  s = cps(s).slice(0, max).join("");
  if (len(s) < min) return { text: fallback, removed: removed + (s ? 1 : 0), fallback: true };
  return { text: s, removed };
}

// 交给文生图模型的固定风格（服务端拼接，前端只读）
export const ART_STYLE = "柔和的手绘水彩插画，温暖治愈，柔光，干净的构图，适当留白；画面中不要出现任何文字、数字、招牌、标志和人脸特写";
export const ART_FALLBACK = "黄昏的水边，柔和的晚霞洒在水面上，远处有点点灯火";
