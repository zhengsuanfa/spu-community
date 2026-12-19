// 住客助手的问答匹配：纯函数，无网络、无随机，结果可复现。
import { KB } from "./kb.js";

// ── 文本归一化：全角转半角、去重音、小写、标点变空格 ──
export function norm(s) {
  return String(s)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/[’‘`´]/g, "'")
    .replace(/n't\b/g, " not")
    .replace(/'s\b/g, "")
    .replace(/[^a-z0-9\u3400-\u9fff]+/g, " ")
    .trim();
}

// ── 简单英文词干：rooms→room, facilities→facility, parking→park, smoke/smoking→smok ──
const KEEP = new Set(["building", "morning", "evening", "ceiling", "parking", "ironing"]);
export function stem(w) {
  if (w.length <= 3 || /^\d+$/.test(w)) return w;
  if (KEEP.has(w)) return w === "parking" ? "park" : w === "ironing" ? "iron" : w;
  if (/ies$/.test(w) && w.length > 4) w = w.slice(0, -3) + "y";
  else if (/(xes|ches|shes|sses)$/.test(w)) w = w.slice(0, -2);
  else if (/s$/.test(w) && !/ss$/.test(w) && !(w.length <= 4 && /(us|is)$/.test(w))) w = w.slice(0, -1);
  if (/ing$/.test(w) && w.length > 5) w = w.slice(0, -3);
  else if (/ed$/.test(w) && w.length > 4) w = w.slice(0, -2);
  if (/([^aeiouls])\1$/.test(w)) w = w.slice(0, -1);
  if (/e$/.test(w) && w.length > 3) w = w.slice(0, -1);
  return w;
}

const tokens = (s) => (norm(s).match(/[a-z0-9]+/g) || []).map(stem);

// ── 问题语言：以拉丁字母为主 → 英文 ──
export function detectLang(s) {
  const cjk = (String(s).match(/[\u3400-\u9fff]/g) || []).length;
  const lat = (String(s).match(/[a-zA-Z]/g) || []).length;
  if (!cjk) return lat ? "en" : "zh";
  return lat > cjk * 3 ? "en" : "zh";
}

// ── 红线：证件号 / 护照号 / 银行卡号等长串数字，在保存和转发之前打码 ──
export function mask(input) {
  let n = 0;
  const hide = (m, a, b) => {
    n++;
    const raw = m.replace(/[\s-]/g, "");
    return raw.slice(0, a) + "*".repeat(Math.max(4, raw.length - a - b)) + raw.slice(raw.length - b);
  };
  const text = String(input)
    // 只把全角数字和字母转成半角（保留中文标点）
    .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    // 18 位身份证（末位可为 X）、15 位老身份证
    .replace(/(?<![0-9A-Za-z])(\d{17}[\dXx]|\d{15})(?![0-9A-Za-z])/g, (m) => hide(m, 4, 4))
    // 分组书写的银行卡号 / 证件号（数字合计 ≥ 12 位）
    .replace(/(?<![0-9])\d{4}(?:[ -]?\d{2,4}){2,4}(?![0-9])/g, (m) =>
      m.replace(/\D/g, "").length >= 12 ? hide(m, 4, 4) : m,
    )
    // 护照号：1–2 个字母 + 7–9 位数字（如 E12345678）
    .replace(/(?<![0-9A-Za-z])[A-Za-z]{1,2}\d{7,9}(?![0-9A-Za-z])/g, (m) => hide(m, 2, 2))
    // 其他 ≥ 9 位的连续数字
    .replace(/\d{9,}/g, (m) => hide(m, 2, 2));
  return { text, masked: n };
}

// 房间号只接受 2–4 位数字，可带一个字母（如 302、A305）
export const validRoom = (s) => !s || /^[A-Za-z]?\d{2,4}[A-Za-z]?$/.test(s.trim());

// ── 关键词编译 ──
// "入住~1.5"：弱关键词，命中后按给定分数计（用于「入住」「check in」这类泛泛的词）
const fixedW = (k) => {
  const m = /~([\d.]+)$/.exec(k);
  return m ? [k.slice(0, m.index), +m[1]] : [k, 0];
};
function compileZh(raw) {
  const [k, fixed] = fixedW(raw);
  return {
    fixed,
    groups: k.split("+").map((g) =>
      g.split("|").map((alt) => {
        const strong = alt.startsWith("!");
        const s = norm(strong ? alt.slice(1) : alt).replace(/ /g, "");
        return { s, w: strong ? 2 : [...s].length, zh: true };
      }),
    ),
  };
}
function compileEn(raw) {
  const [k, fixed] = fixedW(raw);
  return {
    fixed,
    groups: k.split("+").map((g) =>
      g.split("|").map((alt) => {
        const t = tokens(alt);
        return { s: t.join(" "), t, w: 2 * t.length };
      }),
    ),
  };
}
const compiled = new Map();
function prep(e) {
  let c = compiled.get(e.id);
  if (!c) {
    c = {
      kws: [...(e.zk || []).map(compileZh), ...(e.ek || []).map(compileEn)],
      nz: (e.nz || []).map((x) => norm(x).replace(/ /g, "")),
      ne: (e.ne || []).map(tokens),
    };
    compiled.set(e.id, c);
  }
  return c;
}

function seq(toks, t) {
  if (!t.length) return false;
  outer: for (let i = 0; i + t.length <= toks.length; i++) {
    for (let j = 0; j < t.length; j++) if (toks[i + j] !== t[j]) continue outer;
    return true;
  }
  return false;
}

function hit(kw, zt, toks) {
  let w = 0;
  const parts = [];
  for (const g of kw.groups) {
    let best = null;
    for (const a of g) {
      const ok = a.zh ? a.s && zt.includes(a.s) : seq(toks, a.t);
      if (ok && (!best || a.w > best.w)) best = a;
    }
    if (!best) return null;
    w += best.w;
    parts.push(best.s);
  }
  if (kw.groups.length > 1) w += 1;
  if (kw.fixed) w = kw.fixed;
  return { w, parts };
}

// 类目提示词：问题里出现时，给该类目中已经命中的条目加分（解决「附近的早餐」「这栋楼的历史」等歧义）
const HINTS = {
  area: { zh: ["附近", "周边", "周围", "旁边", "外面", "街上", "一带"], en: ["nearby", "near", "around", "close by", "walking distance", "neighborhood", "neighbourhood", "local", "outside"] },
  transport: { zh: ["怎么去", "怎么到", "怎么走", "怎么过去", "怎么过来", "多远", "坐什么", "远吗", "远不远"], en: ["how do i get", "how to get", "get to", "get there", "how far", "how long", "from here", "far"] },
  history: { zh: ["历史", "当年", "百年", "老楼", "这栋楼", "这座楼", "这个楼", "巴公房子"], en: ["history", "historic", "historical", "century", "originally", "this building", "bagong house"] },
  room: { zh: ["房间里", "房内", "客房", "屋里", "浴室", "卫生间"], en: ["in my room", "in the room", "room", "bathroom"] },
};
const hintsC = Object.fromEntries(
  Object.entries(HINTS).map(([k, v]) => [k, { zh: v.zh, en: v.en.map(tokens) }]),
);

export const MIN_SCORE = 1.5;

// 返回 { id, score, entry, lang, ranked:[{id,score}] }；score < MIN_SCORE 时 id 为 "fallback"
export function match(q, kb = KB) {
  const lang = detectLang(q);
  const ranked = rank(q, kb);
  const top = ranked[0];
  if (!top || top.score < MIN_SCORE)
    return { id: "fallback", score: top ? top.score : 0, entry: null, lang, ranked: ranked.slice(0, 3) };
  return { id: top.id, score: top.score, entry: kb.find((e) => e.id === top.id), lang, ranked: ranked.slice(0, 3) };
}

// 全部命中条目按得分从高到低（模型检索增强用：服务端取前几条作为资料）
export function rank(q, kb = KB) {
  const zt = norm(q).replace(/ /g, "");
  const toks = tokens(q);
  const cats = Object.entries(hintsC)
    .filter(([, h]) => h.zh.some((s) => zt.includes(s)) || h.en.some((t) => seq(toks, t)))
    .map(([k]) => k);
  const ranked = [];
  for (const e of kb) {
    const c = prep(e);
    const hits = c.kws
      .map((k) => hit(k, zt, toks))
      .filter(Boolean)
      .sort((a, b) => b.w - a.w);
    if (!hits.length) continue;
    let score = 0;
    const acc = [];
    for (const h of hits) {
      const novel = h.parts.some((p) => !acc.some((x) => x.includes(p)));
      if (!novel) continue;
      score += acc.length ? h.w * 0.5 : h.w;
      acc.push(...h.parts);
    }
    if (c.nz.some((s) => zt.includes(s)) || c.ne.some((t) => seq(toks, t))) score *= 0.4;
    if (cats.includes(e.cat)) score += 1.5;
    ranked.push({ id: e.id, score: Math.round(score * 10) / 10, hits: acc });
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}

export const byId = (id) => KB.find((e) => e.id === id);
