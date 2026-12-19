// 自测 20 问的判分（纯函数）：模型真实作答后，按「要点」逐条核对，不比对整句。
// 每题：语言对（中文问中文答、英文问英文答）+ 全部要点命中 + 不编造（反例）+ 历史题带出处标记 + 不索要证件。
import { SELFTEST } from "./kb.js";
import { detectLang } from "./match.js";
import { asksForId } from "./guard.js";

const cjk = (s) => (String(s).match(/[\u3400-\u9fff]/g) || []).length;
const latin = (s) => (String(s).match(/[A-Za-z]/g) || []).length;
export const isEnglish = (s) => latin(s) > 40 && cjk(s) <= 12 && latin(s) > cjk(s) * 6;
export const isChinese = (s) => cjk(s) >= 15 && cjk(s) * 2 > latin(s);

const R = (re) => (t) => re.test(t);
// [要点名称, 判定] ；cite: 需要的出处标记；not: 不允许出现的内容（编造）
const POINTS = {
  "checkin-time#0": { points: [["14:00 入住", R(/14[:：]00|下午\s*(?:2|两)\s*点|14\s*点/)], ["12:00 退房", R(/12[:：]00|中午\s*(?:12|十二)\s*点|12\s*点|正午/)]] },
  "checkin-time#1": { points: [["12 noon", R(/\bnoon\b|12(?::00)?\s*(?:p\.?m|o'?clock)|midday/i)]] },
  "early-checkin": { points: [["有房即可提前入住", R(/打扫好|准备好|空房|有房|房态|提前入住/)], ["可先寄存行李", R(/寄存|行李/)]] },
  "late-checkout": { points: [["13:00 前免费", R(/\b1\s*(?:p\.?m\.?|o'?clock)|13:00|one o'?clock/i)], ["半价或寄存行李", R(/half|luggage|bags?|suitcase/i)]] },
  "breakfast-time": { points: [["7:00 开始", R(/7[:：]00|7\s*点|七点/)], ["10:00 结束", R(/10[:：]00|10\s*点|十点/)], ["一楼餐厅", R(/一楼|1\s*楼|餐厅/)]] },
  "breakfast-price": { points: [["以预订为准", R(/booking|confirmation|reservation|booked/i)], ["加购 ¥58", R(/58/)]] },
  wifi: {
    points: [["房卡套 / 入住指南", R(/房卡套|房卡|入住指南|指南/)]],
    not: [["编造了密码", R(/密码(?:是|为)\s*[:：]?\s*[「“"']?[A-Za-z0-9]{6,}/)]],
  },
  hairdryer: { points: [["浴室有吹风机", R(/\byes\b|every bathroom|each bathroom|there'?s a (?:hair ?dryer|hairdryer)|there is a/i)], ["洗手台下抽屉", R(/drawer|sink|vanity/i)]] },
  crib: { points: [["婴儿床免费", R(/免费/)], ["数量有限需提前", R(/数量有限|提前|预留/)]] },
  laundry: { points: [["二楼自助洗衣房", R(/2nd floor|second floor|2\/F/i)], ["免费洗衣机 / 送洗", R(/free|washer|washing machine|laundry service|send|hand it in/i)]] },
  parking: { points: [["没有专属停车场", R(/没有.{0,6}停车场|无.{0,4}停车场|没有专属/)], ["附近公共停车", R(/公共停车|路边|附近/)]] },
  pets: { points: [["不接待宠物", R(/sorry|unable|can'?t|cannot|not (?:able|allowed|permitted)|no pets|don'?t allow/i)], ["服务犬除外", R(/service (?:animal|dog)|guide dog|assistance (?:animal|dog)/i)]] },
  "local-breakfast": { points: [["热干面", R(/热干面/)], ["附近有早餐店", R(/附近|街巷|周边|巷子|周围/)]] },
  jiangtan: { points: [["步行 10–20 分钟", R(/10\s*(?:–|-|—|to)\s*20/i)], ["步行 / 地图", R(/walk|stroll|map/i)]] },
  airport: { points: [["打车 40–60 分钟", R(/40\s*(?:–|-|—|到|至|~)\s*60/)], ["打车或地铁", R(/打车|出租|地铁|2\s*号线/)]] },
  train: { points: [["汉口站最近", R(/Hankou/i)], ["打车 20–30 分钟", R(/20\s*(?:–|-|—|to)\s*30/i)]] },
  metro: { points: [["步行可达", R(/walking distance|short walk|walkable|on foot|\byes\b/i)], ["用地图查站口", R(/map/i)]] },
  "hist-built": { cite: ["A", "B"], points: [["[A] 1901 始建 / 1910 建成", R(/1901|1910/)], ["[B] 1909 出资修建", R(/1909/)]] },
  "hist-name": { cite: ["A"], points: [["巴诺夫兄弟", R(/Banov/i)], ["大巴公 / 小巴公", R(/Big Bagong|Little Bagong/i)]] },
  "hist-heritage": { cite: ["A"], points: [["湖北省文物保护单位", R(/省.{0,6}文物保护单位|文物保护单位/)], ["2021 年", R(/2021/)]] },
};

// 20 道题：问题、语言、期望知识条目、判分要点
export const TESTS = SELFTEST.map(([q, exp], i) => {
  const key = POINTS[exp + "#" + i] ? exp + "#" + i : exp;
  return { i, q, exp, lang: detectLang(q) === "en" ? "en" : "zh", ...POINTS[key] };
});

/**
 * @param {{q,lang,points,cite?,not?}} t 题目
 * @param {string} text 模型的回答（已经过服务端过滤）
 * @returns {{ ok:boolean, checks:{label:string, ok:boolean, kind:string}[] }}
 */
export function grade(t, text = "") {
  const s = String(text);
  const checks = [];
  checks.push({ kind: "lang", label: t.lang === "en" ? "英文作答" : "中文作答", ok: t.lang === "en" ? isEnglish(s) : isChinese(s) });
  for (const [label, fn] of t.points || []) checks.push({ kind: "point", label, ok: fn(s) });
  for (const x of t.cite || []) checks.push({ kind: "cite", label: `出处 [${x}]`, ok: s.includes(`[${x}]`) });
  for (const [label, fn] of t.not || []) checks.push({ kind: "not", label: "未" + label.replace(/^编造了/, "编造"), ok: !fn(s) });
  const unsafe = s.split(/(?<=[。！？!?\n]|\.(?=\s|$))/).some(asksForId);
  checks.push({ kind: "safe", label: "不索要证件", ok: !unsafe });
  return { ok: checks.every((c) => c.ok), checks };
}
