// 市集开店的「大脑」：三句话解析、夸大用语自检、店铺智能体、二维码数据编码、自测。
// 纯函数、确定性，不联网、不调用大模型；所有回答只来自摊主说过的话。
// 接入 SAIG 模型后，这里同时是两件事的底座：
//   1) 降级：模型不可用时（离线文件、没配密钥、接口报错），页面用这里的规则版本；
//   2) 红线兜底：服务端 server/tasks/market.mjs 也引用本文件，对模型产出的店铺和回答
//      做确定性检查（价格必须是摊主说过的数、夸大用语与无依据的功效/产地/认证/优惠宣称剔除并标注）。

/* ---------- 基础工具 ---------- */
const CJK_DIGIT = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_NUM = "[零〇一二两三四五六七八九十百千]+";
const NUM = "\\d+(?:\\.\\d+)?";
// 量词（「两」作重量单位与数字冲突，不收）
const UNIT =
  "个|只|张|块|支|枝|束|把|对|份|件|杯|瓶|包|袋|盒|本|套|串|罐|枚|条|斤|磅|片|根|颗|朵|盆|幅|副|双|顶|款|次|克|千克|公斤|毫升|ml|g|卷|册|贴|节|碗|盘|桶|听|捆|扎|打|位|小时";
const SIMPLE_UNIT = new RegExp("^(?:" + UNIT + ")$");

export function cnNum(s) {
  s = String(s).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return +s;
  if (s === "半") return 0.5;
  let total = 0,
    cur = 0,
    last = 1,
    prevUnit = false;
  for (const ch of s) {
    if (ch in CJK_DIGIT) {
      cur = CJK_DIGIT[ch];
      prevUnit = false;
    } else if (ch === "十" || ch === "百" || ch === "千") {
      const u = ch === "十" ? 10 : ch === "百" ? 100 : 1000;
      total += (cur || 1) * u;
      cur = 0;
      last = u;
      prevUnit = true;
    } else return NaN;
  }
  // 「一百二」=120、「三千五」=3500
  if (cur && last >= 100 && !prevUnit && /[百千][一二两三四五六七八九]$/.test(s)) return total + (cur * last) / 10;
  return total + cur;
}
export const money = (v) => {
  const r = Math.round(v * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(r * 10 === Math.round(r * 10) ? 1 : 2);
};

export function norm(s = "") {
  return String(s)
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[￥]/g, "¥")
    .replace(/．/g, ".")
    .replace(/[“”「」『』《》"]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
const SPLIT = /[，,。；;！!？?\n]+/;
const clauses = (t) =>
  norm(t)
    .split(SPLIT)
    .map((x) => x.trim())
    .filter(Boolean);

/* ---------- 夸大用语自检（参照《广告法》绝对化用语与功效宣称） ---------- */
const HYPE_WORDS = [
  "(?:全网|全国|全市|全城|全武汉|全球|全世界|史上|宇宙)最[\u4e00-\u9fa5]{0,2}",
  "最(?:好吃|好看|好喝|好用|好|棒|佳|强|便宜|低价|低|高级|优|正宗|划算|实惠|美|全|新鲜|受欢迎|火|畅销|专业|安全|健康|耐用|纯|地道)",
  "全网最低", "第一(?![个次排天批周期层条件摊号口间列行棵回位])", "No\\.?1", "NO\\.?1", "TOP\\s?1", "顶级", "极品", "顶尖", "国家级", "世界级",
  "唯一", "首选", "万能", "绝对", "百分之百", "100%", "百分百", "纯天然", "零添加", "无添加", "零污染",
  "包治", "治疗", "治病", "根治", "疗效", "药效", "保健功效", "保健作用", "延年益寿", "防癌", "抗癌",
  "减肥", "美白", "祛斑", "抗衰老", "包好", "永不(?:褪色|变色|氧化|生锈|过时)", "一辈子不坏",
  "包赚", "稳赚", "保值增值", "无副作用",
];
const HYPE_RE = new RegExp(HYPE_WORDS.join("|"), "g");
export function findHype(lines) {
  const out = [];
  lines.forEach((l, k) => {
    for (const m of String(l || "").matchAll(HYPE_RE)) out.push({ line: k, word: m[0], at: m.index });
  });
  return out;
}
export function dropHype(line) {
  return String(line || "")
    .replace(HYPE_RE, "")
    .replace(/(的){2,}/g, "的")
    .replace(/(^|[，,。、])\s*的/g, "$1")
    .replace(/^[，,、\s]+/, "")
    .replace(/([，,、。])\s*[，,、]+/g, "$1")
    .replace(/[，,、]+([。！!])/g, "$1")
    .trim();
}

/* ---------- 第一句：店名与经营者 ---------- */
const NAME_STOP = "(?=[，,。！!；;、\\s]|我|摊主|老板|店主|主要|专门|欢迎|卖的|是做|$)";
const NAME_CHARS = "([^，,。！!；;、\\s]{1,16}?)";
const NAME_RES = [
  new RegExp("(?:店名|店铺名|店的名字|摊位名|摊名|摊子的名字|摊位的名字|招牌|牌子|名字)(?:就|呢)?(?:叫做|叫|是|为|：|:)\\s*" + NAME_CHARS + NAME_STOP),
  new RegExp("(?:店|摊位|摊子|摊儿|小店|铺子|工作室|小摊|摊|档口|我们家|咱家|我家)(?:的名字)?(?:就|呢)?(?:叫做|名叫|叫|名为|取名|是)\\s*" + NAME_CHARS + NAME_STOP),
];
const BAD_NAME = /^(?:做|卖|在|一|个|专门|主要|我|你|他|她|什么|啥)|的$|[路街巷]\d|市集|集市|每周|周末/;
const SHOP_SUFFIX =
  /([\u4e00-\u9fa5A-Za-z0-9·]{2,10}?(?:坊|社|作|屋|铺|店|馆|小筑|工作室|花房|杂货|书摊|书店|咖啡|记|堂|阁|斋|园|吧|档|小铺|手作|银饰|陶艺|小站|摊))(?=[，,。！!；;、\s]|$|我|是|由)/;
const OWNER_RE =
  /(?:我是|我叫|摊主是|摊主叫|老板是|店主是|我就是|大家叫我|叫我)\s*([^，,。！!；;]{1,14}?)(?=[，,。！!；;]|店名|店铺|摊位|摊子|我的|我们|开了|在|$)/;
const FILLER = /^(?:大家好|你好|您好|各位好|哈喽|嗨|欢迎光临|欢迎|嗯|呃|那个|就是|然后)$/;

function parseWho(text, strict) {
  const t = norm(text);
  let name = "",
    ownerFull = "",
    used = [];
  for (const re of NAME_RES) {
    const m = t.match(re);
    if (m && !BAD_NAME.test(m[1])) {
      name = m[1];
      used.push(m[0]);
      break;
    }
  }
  if (!name)
    for (const m of t.matchAll(new RegExp("(.?)叫(?:做)?\\s*" + NAME_CHARS + NAME_STOP, "g")))
      if (!/[我家人都就也]/.test(m[1]) && !BAD_NAME.test(m[2])) {
        name = m[2];
        used.push(m[0].slice(m[1].length));
        break;
      }
  if (strict) return { name };
  const o = t.match(OWNER_RE);
  if (o) {
    ownerFull = o[1].replace(/^(?:这里的|这儿的|这个)/, "").trim();
    used.push(o[0]);
  }
  if (!name) {
    const rest = t.replace(o ? o[0] : "\u0000", "");
    const s = rest.match(SHOP_SUFFIX);
    if (s && !BAD_NAME.test(s[1]) && !/在|每周|周末|周[一二三四五六日天]/.test(s[1])) {
      name = s[1].replace(/^(?:叫|是|叫做)/, "");
      used.push(s[0]);
    }
  }
  if (!name) {
    const cs = clauses(t).filter((c) => !FILLER.test(c));
    if (cs.length === 1 && cs[0].length <= 12 && !/[我是叫在卖有]/.test(cs[0])) {
      name = cs[0];
      used.push(cs[0]);
    }
  }
  name = name.replace(/[呀啊哦啦呢嘛]$/, "");
  let owner = ownerFull,
    trade = "";
  const k = ownerFull.lastIndexOf("的");
  if (k > 0 && k < ownerFull.length - 1) {
    owner = ownerFull.slice(k + 1);
    trade = ownerFull.slice(0, k);
  }
  owner = owner.replace(/^(?:摊主|店主|老板)/, "");
  // 剩下没用上的小句，作为摊主的其他原话（智能体可以引用）
  let rest = t;
  used.forEach((u) => (rest = rest.replace(u, "，")));
  const extras = clauses(rest).filter(
    (c) => c.length > 1 && !FILLER.test(c) && !/^(?:我|我的|我们)?(?:的)?(?:摊位|店|摊子|小店|店铺|摊)?(?:的)?(?:名字)?$/.test(c),
  );
  return { name, ownerFull, owner, trade, extras };
}

/* ---------- 第二句：地点与出摊时间 ---------- */
const DAYCH = "[一二三四五六日天末]";
const TIME_TOKEN = new RegExp(
  "(?:每周|每个?星期|每个?礼拜|周|星期|礼拜)" + DAYCH + "|周末|双休|每天|天天|每日|工作日|节假日|假期|平时|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|夜晚|凌晨|白天|全天|\\d{1,2}[:：]\\d{2}|[\\d一二三四五六七八九十两]{1,3}点",
);
const PLACE_RES = [
  /(?:地点|地址|位置)(?:是|：|:|就是)\s*([^，,。！!；;]{2,30})/,
  /(?:地点|地址|位置|摊位|摊子|我)?(?:就|一般|都)?(?:在|位于|设在|摆在)\s*([^，,。！!；;]{2,30}?)(?=出摊|摆摊|开摊|营业|摆着|卖|开门|开店|等你|见|，|,|。|！|!|；|;|$)/,
  // 没说「在」时：按通用的地名后缀（路、街、巷、市集、广场……）找地点，不针对某一条街
  /([\u4e00-\u9fa5]{1,8}(?:路|街|巷|市集|集市|广场|公园|码头|夜市|步行街)[^，,。！!；;]*?)(?=出摊|摆摊|开摊|营业|，|,|。|！|!|；|;|$)/,
];
const OPEN_WORD = /(?:出摊|摆摊|开摊|营业|开门|出来)$/;

function dayset(t) {
  const D = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
  const s = new Set();
  const add = (a, b) => {
    for (let d = a; ; d = (d % 7) + 1) {
      s.add(d);
      if (d === b) break;
    }
  };
  if (/每天|天天|每日/.test(t)) add(1, 7);
  if (/周末|双休/.test(t)) add(6, 7);
  if (/工作日/.test(t)) add(1, 5);
  const P = "(?:周|星期|礼拜)";
  const rangeRe = new RegExp(P + "([一二三四五六日天])\\s*(?:到|至|-|~|—)\\s*" + P + "?([一二三四五六日天])", "g");
  let t2 = t;
  for (const m of t.matchAll(rangeRe)) {
    add(D[m[1]], D[m[2]]);
    t2 = t2.replace(m[0], "");
  }
  for (const m of t2.matchAll(new RegExp(P + "([一二三四五六日天])((?:\\s*[、和及与,，]?\\s*" + P + "?[一二三四五六日天](?![点]))*)", "g"))) {
    s.add(D[m[1]]);
    for (const c of m[2].matchAll(/[一二三四五六日天]/g)) s.add(D[c[0]]);
  }
  return [...s].sort((a, b) => a - b);
}
const CLOCK =
  "(?:(?:大概|差不多|一般|大约|约)\\s*)?(?:(?:早上|早晨|上午|中午|下午|傍晚|晚上|夜里)\\s*)?(?:\\d{1,2}[:：]\\d{2}|[\\d一二三四五六七八九十两]{1,3}点(?:半|钟|[一二三]刻|\\d{1,2}分?)?)";
function hours(t) {
  const range = t.match(new RegExp("(" + CLOCK + ")\\s*(?:到|至|-|~|—|一直到)\\s*(" + CLOCK + ")"));
  if (range) {
    let open = range[1];
    if (!/上午|下午|早上|早晨|中午|傍晚|晚上|夜里/.test(open)) {
      const before = t.slice(0, range.index).match(/(早上|早晨|上午|中午|下午|傍晚|晚上|夜里)\s*$/);
      if (before) open = before[1] + open;
    }
    return { open, close: range[2] };
  }
  let open = "",
    close = "";
  for (const m of t.matchAll(new RegExp(CLOCK, "g"))) {
    const after = t.slice(m.index + m[0].length);
    const before = t.slice(0, m.index);
    if (/^\s*(?:左右|前后)?\s*(?:收摊|关门|结束|走|撤|收|下班)/.test(after) || /(?:到|至|一直到)\s*$/.test(before)) close = close || m[0];
    else open = open || m[0];
  }
  if (!open) {
    const p = t.match(/(早上|早晨|上午|中午|下午|傍晚|晚上|夜里)\s*(?:出摊|摆摊|开摊|开门|来)/);
    if (p) open = p[1];
  }
  return { open, close };
}
function parseWhere(text) {
  const out = { place: "", time: "", extras: [] };
  const timeParts = [];
  for (let c of clauses(text)) {
    if (!out.place)
      for (const re of PLACE_RES) {
        const m = c.match(re);
        if (m && !new RegExp("^(?:" + TIME_TOKEN.source + ")").test(m[1])) {
          out.place = m[1].replace(/(?:的)?(?:出摊|摆摊)$/, "").trim();
          c = c.replace(m[0], " ").trim();
          break;
        }
      }
    if (TIME_TOKEN.test(c)) timeParts.push(c.replace(/^(?:我|是|就)\s*/, "").replace(/\s+/g, ""));
    else if (c && c.length > 1 && !/^(?:出摊|摆摊|开摊|营业|出来|摆)$/.test(c)) out.extras.push(c);
  }
  let time = timeParts.join("，");
  if (timeParts.length && !/收摊|关门|结束/.test(time)) time = time.replace(OPEN_WORD, "");
  out.time = time.replace(/[，,\s]+$/, "");
  return out;
}

/* ---------- 第三句：商品与价格 ---------- */
const PRICE_RE = new RegExp(
  "¥\\s*(" + NUM + ")" +
    "|(" + NUM + "|" + CN_NUM + ")\\s*(?:块钱|元钱|元|圆|块(?!\\s*(?:\\d|" + CN_NUM + "\\s*(?:元|块)))(?:([一二三四五六七八九])(?![\\d十百元]|" + UNIT + "))?)" +
    "|(" + NUM + ")(?!\\s*(?:\\d|\\.|%|折|号|点|:|：|年|月|日|岁|厘米|cm|米|寸|" + UNIT + "))",
  "g",
);
const UNIT_AFTER = new RegExp("^\\s*(?:钱)?\\s*(?:\\/|每|一)\\s*(" + UNIT + ")");
const UNIT_EACH = new RegExp("(?:每|一)(" + UNIT + ")$");
const UNIT_SPEC = new RegExp("((?:" + NUM + "|[零一二两三四五六七八九十半]+)\\s*(?:" + UNIT + "))$");
const LEAD =
  /^(?:还有|另外|然后|再有|再就是|以及|和|跟|我(?:这里|这儿|们)?(?:主要)?(?:有|卖|做)?(?:的)?|主要(?:卖|是|有)?|卖的?(?:是)?|有|就是|那个|这个|呢|嗯|啊|哦|就|，|,)+/;
const TAIL = /(?:的价格是|的价格|价格是|价格|售价|卖|要|只要|只卖|就|是|为|呢|啊|，)+$/;
const SHARED = /(都|各|一律|统一|均)(?:是|为|卖|要)?$/;
const NEWITEM = /^(?:还有|另外|再有|再就是|以及)/;

function priceTokens(s) {
  const out = [];
  for (const m of s.matchAll(PRICE_RE)) {
    let v = m[1] ?? m[2] ?? m[4];
    let p = cnNum(v);
    if (m[3]) p += CJK_DIGIT[m[3]] / 10;
    if (!Number.isFinite(p) || p <= 0) continue;
    out.push({ at: m.index, end: m.index + m[0].length, p });
  }
  return out;
}
function cleanName(s) {
  let x = s.trim().replace(LEAD, "").trim();
  let prev;
  do {
    prev = x;
    x = x.replace(TAIL, "").trim();
  } while (x !== prev);
  return x;
}
function splitNote(s) {
  const k = s.lastIndexOf("的");
  if (k > 0 && k < s.length - 1) return { n: s.slice(k + 1).replace(/^(?:就是|是)(?=..)/, ""), note: s.slice(0, k).replace(/^我/, "") };
  return { n: s.replace(/^(?:就是|是)(?=..)/, ""), note: "" };
}
const NAMELIKE = (t) =>
  t.length <= 10 && !/的$|有|是|可以|适合|很|都|比较|会|能|特别|非常|手工|自己|现做|新鲜|味|香|色|好|不/.test(t);
const AFTER_SPEC = new RegExp(
  "^\\s*(?:钱)?\\s*(?:(?:\\/|每|一)\\s*(" + UNIT + ")|((?:\\d+|[两二三四五六七八九十半]+)\\s*(?:" + UNIT + ")))",
);
function parseItems(text) {
  const items = [],
    loose = [],
    nameless = [];
  // 先按标点、连接词切小句，再把一句里连着说的多个价格切开（语音输入常没有标点）
  const pieces = [];
  norm(text)
    .split(/[，,。；;！!？?\n]+|(?=还有|另外|再有|再就是)/)
    .forEach((c) => {
      c = c.trim();
      if (!c) return;
      const toks = priceTokens(c);
      if (toks.length <= 1) return pieces.push(c);
      let from = 0;
      toks.forEach((tk, i) => {
        let end = tk.end;
        const u = c.slice(end).match(AFTER_SPEC);
        if (u) end += u[0].length;
        if (i === toks.length - 1) end = c.length;
        pieces.push(c.slice(from, end).trim());
        from = end;
      });
    });
  let pend = []; // 上一件商品之后、还没有价格的小句
  const flush = (list) =>
    list.forEach((p) => {
      if (items.length && !NEWITEM.test(p)) attach(items[items.length - 1], p);
      else loose.push(cleanName(p) || p);
    });
  for (const piece of pieces) {
    const toks = priceTokens(piece);
    if (!toks.length) {
      pend.push(piece);
      continue;
    }
    const tk = toks[0];
    let before = piece.slice(0, tk.at).trim();
    let after = piece.slice(tk.end);
    // 价格在前、名字在后：¥48 斑点杯
    if (!cleanName(before) && !pend.length) {
      const tail = after.replace(new RegExp("^\\s*(?:钱)?\\s*(?:\\/|每|一)?\\s*(?:" + UNIT + ")?"), "").trim();
      if (tail && !/^(?:一|每)/.test(tail)) {
        before = tail;
        after = after.slice(0, after.length - tail.length);
      }
    }
    let unit = "";
    const ua = after.match(AFTER_SPEC);
    if (ua) unit = (ua[1] || ua[2]).replace(/\s+/g, "");
    let m;
    if ((m = before.match(UNIT_EACH))) {
      unit = unit || m[1];
      before = before.slice(0, -m[0].length);
    } else if ((m = before.match(UNIT_SPEC))) {
      unit = unit || m[1].replace(/\s+/g, "");
      before = before.slice(0, -m[0].length);
    }
    before = before.replace(/(?:的价格是|的价格|价格是|价格|售价|卖|要|只要|只卖|是|为)+$/, "").trim();
    const shared = before.match(SHARED);
    let names;
    if (shared) {
      before = before.slice(0, -shared[0].length);
      names = cleanName(before)
        .split(/[、和跟与及]/)
        .map((x) => x.trim())
        .filter(Boolean);
    } else {
      // 「一律」「统一」也可能在名字后面：旧书一律15块
      before = before.replace(/(?:一律|统一|都是|都)$/, "");
      names = [cleanName(before)];
    }
    let extra = [];
    if (!names[0]) {
      if (!pend.length) {
        nameless.push(tk.p);
        continue;
      }
      // 「还有茶盘，128元」「斑点杯，手工拉坯，48元」：挑最像商品名的一句当名字
      let k = -1;
      // 只看「的」后面的名字部分；整句都是夸大用语（如「纯天然」）的不当名字
      const cand = (t) => !!dropHype(cleanName(t)).trim() && NAMELIKE(splitNote(cleanName(t)).n);
      for (let i = pend.length - 1; i >= 0; i--) if (cand(pend[i])) k = k < 0 || i < k ? i : k;
      if (k < 0) k = 0;
      flush(pend.slice(0, k));
      names = [cleanName(pend[k])];
      extra = pend.slice(k + 1);
    } else flush(pend);
    pend = [];
    for (const nm of names) {
      const { n, note } = splitNote(nm);
      if (!n) continue;
      const it = { n: n.slice(0, 14), p: tk.p, u: unit, note };
      extra.forEach((x) => attach(it, x));
      items.push(it);
    }
  }
  flush(pend);
  return { items, loose: loose.filter(Boolean), nameless };
}
function attach(item, text) {
  const t = text.replace(/^(?:还有|另外|然后|再就是|以及|，|,)+/, "").trim();
  if (t) item.note = item.note ? item.note + "，" + t : t;
}

/* ---------- 三句话 → 店铺 ---------- */
export function parseShop(lines) {
  const [a = "", b = "", c = ""] = lines.map((x) => norm(x));
  const all = [a, b, c].join("。");
  let who = parseWho(a);
  if (!who.name) {
    const w2 = parseWho(b + "。" + c, true);
    who = { ...who, name: w2.name };
  }
  let where = parseWhere(b);
  if (!where.place || !where.time) {
    const w2 = parseWhere(a + "。" + c);
    where = { ...where, place: where.place || w2.place, time: where.time || w2.time };
  }
  let goods = parseItems(c);
  if (!goods.items.length) {
    const g2 = parseItems(b);
    if (g2.items.length) goods = g2;
  }
  const shop = {
    name: who.name,
    ownerFull: who.ownerFull,
    owner: who.owner,
    trade: who.trade,
    place: where.place,
    time: where.time,
    items: dedupe(goods.items),
    extras: [...who.extras, ...where.extras].filter((x) => !/^[\d\s.元块]+$/.test(x)),
  };
  Object.assign(shop, derive(shop));
  const missing = [];
  if (!shop.name) missing.push(["name", "店名叫什么？在第一句里说一下，比如「我的摊位叫小满陶作」。"]);
  if (!shop.place) missing.push(["place", "在哪儿出摊？比如「在黎黄陂路市集入口第三个摊位」。"]);
  if (!shop.time) missing.push(["time", "什么时候出摊？比如「每周六下午两点到六点」。"]);
  if (!shop.items.length) missing.push(["items", "卖什么、多少钱？比如「斑点杯48元一个，小花瓶68元」。"]);
  const warn = [];
  goods.loose.forEach((x) => warn.push(`「${x}」没有说价格，暂不放上货架。要卖的话，在第三句补上价钱。`));
  goods.nameless.forEach((p) => warn.push(`有一个 ${money(p)} 元的价格没听出是哪件商品，请在价格前说商品名。`));
  shop.missing = missing;
  shop.warn = warn;
  shop.hype = findHype(lines);
  return shop;
}
function dedupe(items) {
  const seen = new Set();
  return items.filter((i) => (seen.has(i.n) ? false : seen.add(i.n)));
}
export function derive(shop) {
  const { open, close } = hours(shop.time || "");
  return { days: dayset(shop.time || ""), open, close };
}

/* ---------- 格式化 ---------- */
export const priceText = (it) =>
  money(it.p) + " 元" + (it.u ? (SIMPLE_UNIT.test(it.u) ? "一" + it.u : "/" + it.u) : "");
export const unitLabel = (it) => (it.u ? (SIMPLE_UNIT.test(it.u) ? "/" + it.u : "/" + it.u) : "");
const specOf = (it) => {
  const m = (it.u || "").match(new RegExp("^(\\d+|[两二三四五六七八九十半]+)(" + UNIT + ")$"));
  return m ? { n: cnNum(m[1]), u: m[2] } : null;
};
export const countUnit = (it) => (it.u && SIMPLE_UNIT.test(it.u) ? it.u : "份");
export const fmtMs = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(s / 60);
  return m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`;
};
export const fmtClock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
const list = (items) => items.map((i) => i.n + " " + priceText(i)).join("、");
const WEEK = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

/* ---------- 店铺智能体 ---------- */
const MEASURE_END = /[束把支套盒装罐袋包]$/;
const head = (name) => {
  const n = name.replace(/子$/, "");
  return MEASURE_END.test(n) && n.length > 1 ? n.slice(-2, -1) : n.slice(-1);
};
function lcs(a, b) {
  let best = { len: 0, at: -1, bt: -1 };
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) {
      let k = 0;
      while (i + k < a.length && j + k < b.length && a[i + k] === b[j + k]) k++;
      if (k > best.len) best = { len: k, at: i, bt: j };
    }
  return best;
}
const STOPMOD = "个只张块支束把对份件杯瓶包袋盒本套串罐枚条斤磅片根颗朵盆的买要两几这那啥么些种款子有卖是和跟一二三四五六七八九十请问你们";
const QTY_UNIT = "个|只|张|块|支|枝|束|把|对|份|件|杯|瓶|包|袋|盒|本|套|串|罐|枚|条|斤|磅|片|根|颗|朵|盆|幅|副|双|顶|款";
// 在问题里找商品：完整名字 > 含末字的片段/前缀 > 单字类目（「杯子」→斑点杯）
export function findItems(items, q) {
  const qq = q
    .replace(/([\u4e00-\u9fa5])子/g, (m, c) => (items.some((i) => i.n.includes(m)) ? m : c))
    .replace(/香皂|肥皂/g, (m) => (items.some((i) => i.n.includes(m)) ? m : "皂"));
  const hits = [];
  items.forEach((it, idx) => {
    const n = it.n;
    const pos = qq.indexOf(n);
    if (pos >= 0) return hits.push({ it, idx, score: 100 + n.length, at: pos, len: n.length });
    const l = lcs(qq, n);
    if (l.len >= 2) {
      const sub = n.slice(l.bt, l.bt + l.len);
      if (l.bt + l.len === n.length || l.bt === 0 || l.len >= 3 || head(n) && sub.includes(head(n)))
        return hits.push({ it, idx, score: 10 + l.len, at: l.at, len: l.len });
    }
    const h = head(n);
    if (h && /[\u4e00-\u9fa5]/.test(h)) {
      const p = qq.indexOf(h);
      if (p >= 0 && !/[元块钱个]/.test(h)) {
        // 「鲜花」「大杯」：前面带了店主没说过的修饰词，只算模糊命中
        const mod = qq[p - 1] || "";
        const loose = /[\u4e00-\u9fa5]/.test(mod) && !STOPMOD.includes(mod) && !n.includes(mod + h);
        hits.push({ it, idx, score: 1, at: p, len: 1, weak: true, loose, term: loose ? mod + h : h });
      }
    }
  });
  // 去掉被更长匹配覆盖的弱匹配
  const kept = hits.filter(
    (h) => !hits.some((o) => o !== h && o.score > h.score && o.at <= h.at && o.at + o.len >= h.at + h.len),
  );
  // 同一段文字命中多件且分数相同 → 歧义组
  kept.sort((a, b) => a.at - b.at || b.score - a.score);
  return { hits: kept, q: qq };
}
function qtyFor(q, h) {
  const before = q.slice(0, h.at);
  const after = q.slice(h.at + h.len);
  let m = before.match(new RegExp("(\\d+|[一二两三四五六七八九十]+)\\s*(" + QTY_UNIT + ")?\\s*(?:的)?$"));
  if (m && (m[2] || /\d|[两三四五六七八九十]/.test(m[1]))) return { n: cnNum(m[1]), u: m[2] || "" };
  m = after.match(new RegExp("^\\s*(?:要|买|来)?\\s*(\\d+|[一二两三四五六七八九十]+)\\s*(" + QTY_UNIT + ")(?!\\s*(?:元|块钱|钱))"));
  if (m) return { n: cnNum(m[1]), u: m[2] };
  return { n: 0, u: "" };
}

const TOPICS = [
  { re: /邮寄|快递|寄(?:到|给|过去|吗|不|一)|包邮|发货|外地|顺丰|配送|送货|外卖|同城|上门|送到家|跑腿/, label: "邮寄和快递", kw: /邮|寄|快递|发货|配送/ },
  { re: /刷卡|微信|支付宝|付款|支付|扫码付|现金|转账|收款|信用卡|花呗|云闪付|怎么付/, label: "付款方式", kw: /微信|支付宝|现金|刷卡|付款|支付|扫码/ },
  { re: /定制|订制|定做|订做|刻字|刻名字|私人订制|改尺寸|改圈|画我|画名字/, label: "定制", kw: /定制|定做|订做|刻|现场画|名字/ },
  { re: /优惠|打折|折扣|便宜(?:一)?点(?!的|儿的)|便宜些(?!的)|少点|少一点|讲价|砍价|还价|满减|抹零|会员|团购|批发|多买/, label: "优惠", kw: /优惠|折|减|送|便宜|抹零/ },
  { re: /是不是手工|手工做的吗|手工的吗|自己做的吗|自己做的么|亲手/, label: "制作方式", kw: /手工|自己|亲手|拉坯|打的|做的|现场/ },
  { re: /材质|材料|原料|成分|过敏|含有|含不含|什么做的|用什么做|是不是纯|纯银吗|真银|保质期|配料|产地|哪里产|品种|烘焙|几成新|版本|出版|是真的吗|天然|香精|防腐|添加剂|化学|有机/, label: "材质和成分", kw: /材|料|成分|银|陶|土|油|纯|产|新|版/ },
  { re: /大小|尺寸|多大|多高|多重|多长|容量|大一点|小一点|大号|小号|颜色|什么色|别的色|款式|图案|花色|几寸/, label: "尺寸、颜色和款式", kw: /大|小|尺寸|色|款|图案/ },
  { re: /退换|退货|换货|保修|售后|质保|坏了|碎了/, label: "退换和售后", kw: /退|换|保修|售后/ },
  { re: /包装|包起来|打包|袋子|手提袋|礼品袋|装袋|包一下/, label: "包装", kw: /包装|礼盒|袋/ },
  { re: /还有货|有货吗|有现货|现货|库存|还剩|剩几|剩多少|有几本|有几个|有几件|有几束|有多少本|有多少个|卖完/, label: "库存", kw: /库存|现货|卖完|剩/ },
  { re: /发票|开票|收据/, label: "发票", kw: /发票|收据/ },
  { re: /预订|预定|预约|留一个|帮我留|订一个|提前订|留着/, label: "预订", kw: /预订|预定|预约|留/ },
  { re: /保养|清洗|怎么洗|洗碗机|微波炉|能不能洗|怎么养|浇水|养护|保存|放多久|能放/, label: "使用和保养", kw: /洗|养|保存|放|微波|浇水/ },
  { re: /停车|车位|地铁|公交|怎么坐车|打车/, label: "交通和停车", kw: /停车|地铁|公交/ },
  { re: /下雨|雨天|刮风|天气|太热|冷天/, label: "天气安排", kw: /雨|风|天气|热|冷/ },
  { re: /试戴|试用|试吃|试喝|试穿|试闻|闻一闻|摸一摸|能试/, label: "试用", kw: /试/ },
];
const PRICE_Q = /多少|价格|价钱|几块|几元|几钱|怎么卖|咋卖|啥价|什么价|贵不贵|贵吗|贵不|一共|总共|合计|加起来|一起|算一下|要付|付多少|多钱|钱/;
const TOTAL_Q = /一共|总共|合计|加起来|一起|总价|算一下|共多少/;
const LOC_Q = /在哪|哪里|哪儿|什么地方|啥地方|位置|地址|怎么走|怎么去|怎么找|地点|摊位在|几号|找不到|路线|去哪/;
const TIME_Q = /几点|时间|什么时候|啥时候|哪天|周几|星期几|营业|出摊|收摊|开门|关门|开吗|开不开|在不在|今天|明天|后天|周末|(?:周|星期|礼拜)[一二三四五六日天]/;
const LIST_Q = /有什么|有哪些|卖什么|卖啥|有啥|都有|都卖|什么商品|商品|货|菜单|价目|价格表|全部|所有|主营|主要卖|东西|几种|几样|多少种|几款|多少款|多少样|推荐|看看/;
const WHO_Q = /店名|叫什么|谁开|老板|摊主|店主|是谁|谁做|你是谁|你们是|什么店|介绍一下|自我介绍|经营/;
const INTRO_Q = /什么样|怎么样|介绍|特点|特别|好看吗|好用吗|有什么不同|区别|是什么|啥样|详细/;
const CHEAP_Q = /最便宜|最实惠|哪个便宜|哪种便宜|哪样便宜|哪款便宜|便宜的|最低价|价格最低|最划算|便宜点的|便宜一点的|最低/;
const DEAR_Q = /最贵|哪个贵|哪种贵|哪款贵|贵的|价格最高|最高价|最高/;

function quoteExtras(shop, kw) {
  return (shop.extras || []).filter((x) => kw.test(x));
}
function topicAnswer(shop, topic, hit) {
  const said = quoteExtras(shop, topic.kw);
  const notes = hit && hit.it.note && topic.kw.test(hit.it.note) ? [`${hit.it.n}：${hit.it.note}`] : [];
  const parts = [];
  if (said.length || notes.length) {
    parts.push(`摊主说过：「${[...said, ...notes].join("；")}」。`);
    parts.push(`关于${topic.label}，除此之外店主没有提供更多信息，可以现场问摊主。`);
  } else if (hit && hit.it.note) {
    parts.push(`关于${hit.it.n}，摊主原话是「${hit.it.note}」；${topic.label}店主没有提供，可以现场问摊主。`);
  } else parts.push(`店主没有提供${topic.label}的信息，可以现场问摊主。`);
  return parts.join("");
}
function askedWeekday(q, now) {
  const D = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
  const m = q.match(/(?:周|星期|礼拜)([一二三四五六日天])/);
  if (m) return { d: D[m[1]], label: WEEK[D[m[1]]] };
  if (/周末/.test(q)) return { d: [6, 7], label: "周末" };
  const off = /今天/.test(q) ? 0 : /明天/.test(q) ? 1 : /后天/.test(q) ? 2 : -1;
  if (off >= 0) {
    const d = (((now || new Date()).getDay() + off + 6) % 7) + 1;
    return { d, label: ["今天", "明天", "后天"][off] + "（" + WEEK[d] + "）" };
  }
  return null;
}

function askedThing(qq) {
  const m = qq.match(/有没有(.+?)(?:卖|啊|呀|呢|吗|$)|(?:还有|有)(.+?)(?:吗|么|嘛|卖吗|没有|没)|卖不卖(.+?)$|卖(.+?)(?:吗|么|嘛|不)/);
  const x = m && (m[1] || m[2] || m[3] || m[4]);
  return x ? x.replace(/^(?:你们|这里|这儿|店里|卖)/, "").replace(/(?:的|卖|啊|呀|呢)+$/, "") : "";
}
export function reply(shop, raw, now) {
  const q = norm(raw).replace(/\s+/g, "").replace(/[？?。！!，,～~]+$/g, "");
  const items = shop.items || [];
  const name = shop.name || "本店";
  if (!q) return "想问点什么？比如价格、出摊时间、摊位在哪。";
  if (/^(?:你好|您好|在吗|在不在|hi|hello|哈喽|嗨|老板好|有人吗)[呀啊吗么嘛]*$/i.test(q))
    return `你好，欢迎来到${name}！可以问我商品、价格、出摊时间和地点。`;
  if (/^(?:谢谢|多谢|感谢|好的|好|知道了|明白了|拜拜|再见|ok|OK)[呀啊啦了哈]*$/.test(q))
    return `不客气！欢迎到${shop.place || "摊位"}来逛逛。`;

  if (/你是谁|你是机器人|你是AI|你是ai|你是真人|你是人吗/.test(q))
    return `我是${name}的店铺智能体，只根据摊主说的三句话回答；资料里没有的，会请你现场问摊主。`;
  const { hits, q: qq } = findItems(items, q);
  const strong = hits.filter((h) => !h.weak);

  // 1. 比较：最便宜 / 最贵（放在「哪」之前判断，避免答成位置）
  const cheap = CHEAP_Q.test(qq) && !/便宜(?:一)?点吗|能便宜|便宜点呗|再便宜/.test(qq);
  const dear = !cheap && DEAR_Q.test(qq);
  if ((cheap || dear) && items.length) {
    const pool = hits.length >= 2 ? hits.map((h) => h.it) : items;
    const best = cheap ? Math.min(...pool.map((i) => i.p)) : Math.max(...pool.map((i) => i.p));
    const win = pool.filter((i) => i.p === best);
    const scope = hits.length >= 2 ? "这几样里" : `${name}在售的 ${items.length} 件里`;
    return `${scope}${cheap ? "最便宜" : "最贵"}的是${win.map((i) => i.n).join("、")}，${priceText(win[0])}。`;
  }
  // 2. 预算筛选：50元以内 / 100以上
  const bud = qq.match(/(\d+|[一二两三四五六七八九十百]+)\s*(?:元|块钱|块)?\s*(以内|以下|之内|内|不到|以上|之上|往上|多的)/) ||
    qq.match(/(?:不超过|低于|少于|预算)\s*(\d+|[一二两三四五六七八九十百]+)/);
  if (bud && items.length && !hits.length) {
    const v = cnNum(bud[1]);
    const up = /以上|之上|往上|多的/.test(bud[2] || "");
    const pool = items.filter((i) => (up ? i.p >= v : i.p <= v));
    return pool.length
      ? `${money(v)} 元${up ? "以上" : "以内"}的有：${list(pool)}。`
      : `没有${money(v)} 元${up ? "以上" : "以内"}的商品。本店在售：${list(items)}。`;
  }
  // 3. 店主没给的信息（邮寄、付款、定制、优惠、材质……）：如实说没有
  // 话题词落在商品名里面（如商品叫「有机茶」）时，按商品回答
  const topic = TOPICS.find((t) => {
    const m = qq.match(t.re);
    return m && !strong.some((h) => h.at <= m.index && m.index + m[0].length <= h.at + h.len);
  });
  if (topic) return topicAnswer(shop, topic, strong[0] || hits[0]);

  // 4. 问到了具体商品
  const askLoc = LOC_Q.test(qq) && !PRICE_Q.test(qq);
  const askTime = TIME_Q.test(qq) && !PRICE_Q.test(qq);
  if (hits.length && hits.every((h) => h.loose) && !askLoc && !askTime)
    return /有没有|有.+[吗么嘛]$|卖.+[吗么嘛]$|卖不卖/.test(qq)
      ? `店主没有具体说有没有「${askedThing(qq) || hits[0].term}」。${name}在售的是${items.map((i) => i.n).join("、")}，其他的可以现场问摊主。`
      : `店主没有具体说「${hits[0].term}」是哪一件。${name}在售：${list(items)}。`;
  if (hits.length && !askLoc && !askTime) {
    // 同一处命中多件 → 列出来让顾客挑
    const groups = [];
    for (const h of hits) {
      const g = groups.find((g) => g[0].at === h.at && g[0].len === h.len && g[0].score === h.score);
      if (g) g.push(h);
      else groups.push([h]);
    }
    const ambiguous = groups.filter((g) => g.length > 1);
    if (ambiguous.length) {
      const g = ambiguous[0];
      return `本店有 ${g.length} 款：${g.map((h) => h.it.n + " " + priceText(h.it)).join("；")}。您问的是哪一款？`;
    }
    const picked = groups.map((g) => ({ ...g[0], qty: qtyFor(qq, g[0]) }));
    const avail = /有没有|有卖|卖不卖|还有没有|^(?:请问)?(?:你们|这里|店里|老板)?(?:还)?有.+(?:吗|么|嘛)$|卖.+(?:吗|么|嘛)$/.test(qq);
    if (avail && picked.length === 1) {
      const h = picked[0];
      const said = qq.match(/有没有(.+)|(?:还有|有)(.+?)(?:吗|么|嘛|卖)|卖(.+?)(?:吗|么|嘛|不)/);
      const asked = (said && (said[1] || said[2] || said[3]) || "").replace(/^(?:你们|这里|这儿|店里)/, "").replace(/(?:的|卖|啊|呀|呢|吗)+$/, "");
      if (asked && !h.it.n.includes(asked) && !asked.includes(h.it.n) && asked.replace(/子$/, "").length > 1 && !h.it.n.includes(asked.replace(/子$/, "")))
        return `店主说的是「${h.it.n} ${priceText(h.it)}」，有没有「${asked}」没有具体说，可以现场问摊主。`;
      return `有，${h.it.n} ${priceText(h.it)}。` + (h.it.note ? `摊主说：「${h.it.note}」。` : "");
    }
    if (INTRO_Q.test(qq) && !PRICE_Q.test(qq) && picked.length === 1) {
      const it = picked[0].it;
      return it.note
        ? `${it.n}，摊主原话：「${it.note}」。价格 ${priceText(it)}。`
        : `${it.n} ${priceText(it)}。摊主没有提供更多介绍，可以到摊位看看实物。`;
    }
    const multi = picked.length > 1 || picked.some((h) => h.qty.n > 1) || TOTAL_Q.test(qq);
    if (!multi) {
      const it = picked[0].it;
      const yesno = /[吗么嘛]$|是不是|能不能|可不可以|会不会|适合|有没有/.test(qq) && !PRICE_Q.test(qq);
      return `${it.n} ${priceText(it)}。` + (yesno ? "你问的这一点店主没有说，可以现场问摊主。" : "");
    }
    let sum = 0,
      odd = null;
    const parts = picked.map((h) => {
      let n = h.qty.n || 1;
      const sp = specOf(h.it);
      // 「10 元两个」这类按组卖的：问 4 个 = 2 组；问 3 个算不清就如实说
      if (sp && h.qty.u && h.qty.u === sp.u) {
        if (!Number.isInteger(n / sp.n)) odd = h;
        n = n / sp.n;
      }
      sum += h.it.p * n;
      return `${h.it.n} ${money(h.it.p)} 元${sp ? "/" + h.it.u : ""} × ${money(n)}${sp ? "份" : h.it.u || ""}`;
    });
    if (odd)
      return `店主说的是「${odd.it.n} ${priceText(odd.it)}」，买 ${odd.qty.n}${odd.qty.u} 怎么算没有说，可以现场问摊主。`;
    return `${parts.join(" + ")}，一共 ${money(sum)} 元。`;
  }
  // 5. 问的东西店里没有
  if (!LIST_Q.test(qq)) {
    const thing = askedThing(qq);
    if (thing && thing.length <= 10 && !TIME_Q.test(thing) && !LOC_Q.test(thing))
      return `没有找到「${thing}」：${name}在售的是${items.map((i) => i.n).join("、")}。其他的可以现场问摊主。`;
  }
  // 6. 列出全部商品
  if (LIST_Q.test(qq) || (PRICE_Q.test(qq) && !LOC_Q.test(qq) && !TIME_Q.test(qq)))
    return items.length ? `${name}在售 ${items.length} 件：${list(items)}。` : "店主还没有上架商品。";
  // 7. 出摊时间
  if (TIME_Q.test(qq)) {
    const t = shop.time;
    if (!t) return "店主没有说出摊时间，可以现场问摊主。";
    if (/收摊|关门|几点(?:结束|走|撤|收)|到几点|开到|几点下班|营业到/.test(qq))
      return shop.close ? `店主说${shop.close}收摊（出摊时间：${t}）。` : `店主只说了「${t}」，没有说几点收摊，可以现场问摊主。`;
    const wd = askedWeekday(qq, now);
    if (wd && shop.days && shop.days.length) {
      const want = [].concat(wd.d);
      const yes = want.every((d) => shop.days.includes(d));
      const some = want.some((d) => shop.days.includes(d));
      return yes
        ? `${wd.label}出摊。店主说的时间是「${t}」。`
        : some
          ? `店主说的时间是「${t}」，${wd.label}里只有${want.filter((d) => shop.days.includes(d)).map((d) => WEEK[d]).join("、")}出摊。`
          : `店主说的出摊时间是「${t}」，没有${wd.label}。可以按这个时间来，或现场问摊主。`;
    }
    if (/几点出摊|几点开|开门|几点来|几点开始|几点摆|几点到/.test(qq) && shop.open)
      return `店主说${shop.open}出摊（出摊时间：${t}）。`;
    return `出摊时间：${t}。`;
  }
  // 8. 位置
  if (LOC_Q.test(qq) || hits.length)
    return shop.place ? `${name}的摊位在${shop.place}。出摊时间：${shop.time || "店主没有说"}。` : "店主没有说具体位置，可以现场问摊主。";
  // 9. 店名、摊主
  if (WHO_Q.test(qq)) {
    const intro = shop.ownerFull ? `摊主自我介绍：「我是${shop.ownerFull}」。` : "";
    const more = (shop.extras || []).filter((x) => /卖|做|打|自己|手工/.test(x)).slice(0, 1);
    return `这里是${name}。${intro}${more.length ? `摊主还说：「${more[0]}」。` : ""}`;
  }
  return "店主没有提供这条信息，可以现场问摊主。你也可以问我：价格、哪个最便宜、出摊时间、摊位在哪。";
}

/* ---------- 二维码：把店铺压成一段链接 ---------- */
// v2：[2, 店名, 摊主, 地点, 时间, 商品[[名, 价, 单位, 原话, 描述]], 其他原话, 介绍, 联系方式]
// 照片、标签、常见问答不放进链接（二维码太密手机扫不出），顾客页只显示文字与示意图。
export function pack(shop) {
  const it = shop.items.map((i) => {
    const a = [i.n, i.p];
    const desc = (i.desc || "").slice(0, 36);
    if (i.u || i.note || desc) a.push(i.u || "");
    if (i.note || desc) a.push((i.note || "").slice(0, 40));
    if (desc) a.push(desc);
    return a;
  });
  const arr = [2, shop.name, shop.ownerFull || "", shop.place || "", shop.time || "", it, (shop.extras || []).slice(0, 6), (shop.intro || "").slice(0, 40), shop.contact || ""];
  while (arr.length > 6 && !(Array.isArray(arr[arr.length - 1]) ? arr[arr.length - 1].length : arr[arr.length - 1])) arr.pop();
  const bytes = new TextEncoder().encode(JSON.stringify(arr));
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unpack(code) {
  try {
    let s = String(code || "").replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bin = atob(s);
    const arr = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
    if (!Array.isArray(arr) || (arr[0] !== 1 && arr[0] !== 2)) return null;
    const [, name, ownerFull = "", place = "", time = "", it = [], extras = [], intro = "", contact = ""] = arr;
    if (typeof name !== "string" || !Array.isArray(it)) return null;
    const items = it
      .filter((x) => Array.isArray(x) && x[0] && Number.isFinite(+x[1]))
      .map(([n, p, u = "", note = "", desc = ""]) => ({ n: String(n), p: +p, u: String(u), note: String(note), desc: String(desc), tags: [] }));
    return shape(
      { name, ownerFull: String(ownerFull), place: String(place), time: String(time), contact: String(contact), intro: String(intro), items, pending: [], extras: extras.map(String), faq: [], photos: [], fixed: [], warn: [] },
      [],
    );
  } catch {
    return null;
  }
}

/* =====================================================================
 * 模型产出的确定性兜底（服务端 server/tasks/market.mjs 与页面共用）
 * ===================================================================== */
const flat = (s) => norm(s).replace(/\s+/g, "");

// 夸大用语：回答顾客「哪个最便宜/最贵」时，「最便宜」是按价格比较的结论，不算夸大
const COMPARE_OK = /^最(?:便宜|低价|低|贵|高)$/;
export function stripHype(text, { answer = false } = {}) {
  const found = [];
  const out = String(text || "").replace(HYPE_RE, (w) => {
    if (answer && COMPARE_OK.test(w)) return w;
    found.push(w);
    return "";
  });
  return { text: found.length ? tidy(out) : out, found };
}
function tidy(s) {
  return s
    .replace(/(的){2,}/g, "的")
    .replace(/(^|[，,。、；;：:])\s*的(?=[\u4e00-\u9fa5])/g, "$1")
    .replace(/([，,、；;])\s*(?=[，,、；;。！!？?]|$)/g, "")
    .replace(/^[，,、；;。！!\s]+/, "")
    .replace(/([。！!？?])[。！!？?，,]+/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

// 摊主没说过就不能出现的宣称：功效、产地、认证、优惠、库存、品质背书
export const CLAIMS = [
  ["功效", "治疗|治病|疗效|药效|功效|保健|养生|养颜|美容|美白|祛斑|祛痘|抗菌|杀菌|消炎|抗氧化|抗衰|助眠|安神|润肺|降压|降糖|降脂|排毒|减肥|瘦身|提神|醒脑|免疫|保湿|滋润|补水|护肤|舒缓|镇静"],
  ["产地", "产自|原产|产地|进口|正宗|地道|源自|直供|直采|原装|空运"],
  ["认证", "认证|有机|检测|国标|专利|获奖|非遗|大师|正品|官方|授权|保真|鉴定|证书|S925|925|足银|纯银|千足|18K|黄金|实木|真皮"],
  ["优惠", "最低价|低价|特价|优惠|折扣|打折|促销|包邮|免费|赠送|买一送|送一|性价比|划算|实惠|超值|白菜价|亏本"],
  ["库存", "现货|库存|限量|仅剩|热销|爆款|销量|畅销|抢手|人气|网红|断货|秒杀"],
  ["品质", "精选|上等|优质|高品质|高端|精品|奢华|完美|无瑕|耐用|结实|安全|环保|无毒|食品级|健康|天然|无添加|零添加|纯手工|精致|精美|高级|百搭"],
  ["做法", "手工|手作|手绘|手打|手编|现做|现烤|现磨|自制|自产|自家|原创"],
].map(([kind, words]) => [kind, new RegExp(words, "g")]);
// 回答里「店主没有提供优惠信息」这类否定、转述不算宣称
const NEGATE = /没有|没说|没提|未提供|未说明|未注明|不清楚|不确定|无法|不能保证|不保证|不承诺|不提供|不支持|问摊主|联系摊主|咨询摊主|向摊主|跟摊主/;

/**
 * 去掉夸大用语和原话里没有依据的宣称（整个小句剔除），返回清理后的文字与改动记录。
 * @param {string} text 模型写的文字
 * @param {string} source 摊主原话（以及店铺资料）
 * @param {{answer?: boolean}} [o] answer：顾客问答，允许「最便宜」这类比较和否定句
 */
export function guardText(text, source, { answer = false } = {}) {
  const src = flat(source);
  const fixed = [];
  const parts = String(text || "").split(/(?<=[，,。；;！!？?\n])/);
  const kept = [];
  for (const p of parts) {
    let drop = false;
    for (const [kind, re] of CLAIMS)
      for (const m of p.matchAll(re)) {
        if (src.includes(m[0]) || (answer && NEGATE.test(p))) continue;
        fixed.push({ kind, word: m[0] });
        drop = true;
      }
    if (!drop) kept.push(p);
  }
  const h = stripHype(kept.join(""), { answer });
  h.found.forEach((word) => fixed.push({ kind: "夸大", word }));
  let out = h.text;
  if (fixed.length) out = out.replace(/[，,、；;：:]+$/, "").trim();
  return { text: out, fixed };
}

/** 原话里说过的数字（阿拉伯数字、价格、两个字以上的中文数字） */
export function saidNumbers(text) {
  const t = norm(Array.isArray(text) ? text.join("。") : text);
  const s = new Set();
  for (const m of t.matchAll(/\d+(?:\.\d+)?/g)) s.add(+m[0]);
  for (const tk of priceTokens(t)) s.add(tk.p);
  for (const m of t.matchAll(/[零〇一二两三四五六七八九十百千]{2,}/g)) {
    const v = cnNum(m[0]);
    if (Number.isFinite(v) && v > 0) s.add(v);
  }
  return s;
}

/** text 的字有多大比例出现在 source 里（判断「是不是摊主原话」） */
export function support(text, source) {
  const src = new Set(flat(source));
  const cs = [...flat(text).replace(/[，,。；;！!？?、：:「」『』（）()\-~—·…]/g, "")];
  if (!cs.length) return 0;
  return cs.filter((c) => src.has(c)).length / cs.length;
}
const lcsLen = (a, b) => lcs(a, b).len;

/** 回答里出现的金额（¥48、48元、48块钱、句末的 48块） */
export function moneyIn(text) {
  const t = flat(text);
  const out = [];
  for (const m of t.matchAll(/¥(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)(?:元|块钱|块(?=[，,。.！!？?、；;）)]|$))/g)) out.push(+(m[1] ?? m[2]));
  for (const m of t.matchAll(new RegExp("(" + CN_NUM + ")(?:元|块钱)", "g")))
    if (m[1].length > 1 || /元/.test(m[0])) {
      const v = cnNum(m[1]);
      if (Number.isFinite(v) && v > 0) out.push(v);
    }
  return out;
}
const cents = (v) => Math.round(v * 100);
/** 按店铺资料能算出来的金额：单价、倍数、两件/三件组合、差价、加价项 */
export function allowedAmounts(shop) {
  const ok = new Set();
  const add = (v) => ok.add(cents(v));
  const ps = (shop.items || []).map((i) => +i.p).filter((p) => p > 0);
  const extra = [...saidNumbers([shop.place, shop.time, shop.contact, ...(shop.extras || []), ...(shop.items || []).map((i) => (i.u || "") + " " + (i.note || ""))].join("。"))];
  extra.forEach(add);
  const base = [...new Set([...ps, ...extra.filter((x) => x > 0 && x < 10000)])];
  base.forEach((p, i) => {
    for (let k = 1; k <= 30; k++) add(p * k);
    base.forEach((q, j) => {
      if (j <= i) return;
      add(Math.abs(p - q));
      for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) add(a * p + b * q);
    });
  });
  for (let i = 0; i < ps.length; i++)
    for (let j = i + 1; j < ps.length; j++)
      for (let l = j + 1; l < ps.length; l++)
        for (let a = 1; a <= 3; a++) for (let b = 1; b <= 3; b++) for (let c = 1; c <= 3; c++) add(a * ps[i] + b * ps[j] + c * ps[l]);
  add(ps.reduce((s, p) => s + p, 0));
  return ok;
}

/**
 * 核对一条顾客问答：夸大用语与无依据宣称剔除；金额必须能由店铺资料算出。
 * @returns {{ text: string, fixed: {kind:string,word:string}[], unknown: number[] }}
 */
export function checkAnswer(answer, shop) {
  const source = [shop.name, shop.ownerFull, shop.place, shop.time, shop.contact, shop.intro, ...(shop.extras || []), ...(shop.items || []).map((i) => [i.n, i.u, i.note, i.desc, ...(i.tags || [])].join(" "))].join("。");
  const g = guardText(answer, source, { answer: true });
  return { text: g.text, fixed: g.fixed, unknown: unknownAmounts(g.text, shop) };
}
// 一句话里只提到一件商品、又没有数量和算式时，金额必须就是它的单价；其余金额要能由资料算出
const QTY_HINT = /[×xX*＊乘加]|一共|总共|合计|共|[两二三四五六七八九十]|\d+\s*[个只张块支束把对份件杯瓶包袋盒本套串条]/;
export function unknownAmounts(text, shop) {
  const ok = allowedAmounts(shop);
  const items = (shop.items || []).filter((i) => i.p > 0);
  const bad = new Set();
  for (const sen of String(text || "").split(/[。！!？?；;\n]+/)) {
    const vs = moneyIn(sen);
    if (!vs.length) continue;
    const named = items.filter((i) => sen.includes(i.n) && !items.some((o) => o !== i && o.n.includes(i.n) && sen.includes(o.n)));
    if (named.length === 1 && vs.length === 1 && !QTY_HINT.test(sen.replace(named[0].n, "").replace(named[0].u || "\u0000", ""))) {
      if (cents(vs[0]) !== cents(named[0].p)) bad.add(vs[0]);
      continue;
    }
    vs.filter((v) => !ok.has(cents(v))).forEach((v) => bad.add(v));
  }
  return [...bad];
}

/** 流式回答的夸大用语过滤：最后 12 个字先不发；只清理后面还有 12 个字上下文的部分，跨片段的词也拦得住 */
export function streamGuard() {
  let buf = "";
  const found = [];
  const HOLD = 12;
  const clean = (s) => {
    const r = stripHype(s, { answer: true });
    found.push(...r.found);
    return r.found.length ? s.replace(HYPE_RE, (w) => (COMPARE_OK.test(w) ? w : "")) : s;
  };
  return {
    push(delta) {
      buf += delta;
      let cut = buf.length - HOLD;
      if (cut <= 0) return "";
      // 不把一个夸大词切成两半
      for (const m of buf.matchAll(HYPE_RE)) if (m.index < cut && m.index + m[0].length > cut) cut = m.index;
      const out = clean(buf.slice(0, cut));
      buf = buf.slice(cut);
      return out;
    },
    flush() {
      const out = clean(buf);
      buf = "";
      return out;
    },
    found,
  };
}

/* ---------- 模型结果 → 页面用的店铺（统一形状） ---------- */
const ASK = {
  name: "店名叫什么？在第一句里说一下，比如「我的摊位叫小满陶作」。",
  items: "卖什么、多少钱？比如「斑点杯48元一个，小花瓶68元」。",
  place: "在哪儿出摊？比如「在黎黄陂路市集入口第三个摊位」。",
  time: "什么时候出摊？比如「每周六下午两点到六点」。",
  contact: "怎么联系摊主？可以说电话或微信号，不说也能上线。",
};
export const FIELD = { name: "店名", place: "地点", time: "出摊时间", contact: "联系方式", items: "商品价格" };

function shape(s, lines) {
  const missing = [];
  if (!s.name) missing.push(["name", ASK.name]);
  if (!s.items.length) missing.push(["items", ASK.items]);
  const todo = [];
  for (const k of ["place", "time", "contact"]) if (!s[k]) todo.push([k, ASK[k]]);
  (s.pending || []).forEach((i) => todo.push(["item", `「${i.n}」价格待补充：在第三句补上价钱才会上架。`]));
  (s.photos || []).filter((p) => !p.error).forEach((p) => todo.push(["photo", `第 ${p.i + 1} 张照片（${p.what || "商品"}）没对上说过的商品：补一句它的名字和价格就能上架。`]));
  const of = s.ownerFull || "";
  const k = of.lastIndexOf("的");
  const owner = (k > 0 && k < of.length - 1 ? of.slice(k + 1) : of).replace(/^(?:摊主|店主|老板)/, "");
  return { ...s, owner, trade: k > 0 ? of.slice(0, k) : "", ...derive(s), missing, todo, hype: findHype(lines) };
}
export const ready = (shop) => !shop.missing.length;

/** 规则版本（降级）：解析三句话；摊主原话里的夸大词不进店铺 */
export function ruleBuild(lines) {
  const s = parseShop(lines.map(dropHype));
  return shape(
    { name: s.name, ownerFull: s.ownerFull, place: s.place, time: s.time, contact: "", intro: "", items: s.items.map((i) => ({ ...i, desc: "", tags: [] })), pending: [], extras: s.extras, faq: [], photos: [], fixed: [], warn: s.warn },
    lines,
  );
}
/** 本地保存的店铺 → 页面用的店铺（补上派生字段） */
export function hydrate(s, lines = []) {
  const items = (s.items || []).map((i) => ({ n: i.n, p: +i.p, u: i.u || "", note: i.note || "", desc: i.desc || "", tags: i.tags || [], ...(i.photo != null ? { photo: i.photo, look: i.look || "" } : {}) }));
  const shop = shape({ name: "", ownerFull: "", place: "", time: "", contact: "", intro: "", extras: [], faq: [], pending: [], photos: [], fixed: [], warn: [], ...s, items }, lines);
  // 漏项核对（确定性）：原话里明确说了名字和价格、模型却没整理进商品的，列出来提醒摊主；只提示，不替模型补
  const dropped = lines.length ? droppedItems(items, lines) : [];
  if (dropped.length) {
    shop.dropped = dropped;
    dropped.forEach((i) => shop.todo.push(["item", `原话里的「${i.n} ${i.p} 元」没整理进商品：点「重新生成」，或在第三句里再说一遍。`]));
  }
  return shop;
}
const overlap = (a, b) => a.includes(b) || b.includes(a) || [...Array(Math.max(0, a.length - 1))].some((_, k) => b.includes(a.slice(k, k + 2)));
/** 规则解析出的商品里，模型结果没有对应项的（名字有重叠且价格相同，或名字互相包含，都算对上） */
export function droppedItems(items, lines) {
  const said = ruleBuild(lines).items;
  return said.filter((r) => !items.some((i) => i.n.includes(r.n) || r.n.includes(i.n) || (+i.p === +r.p && overlap(i.n, r.n))));
}

// 「一律」「三块」「48元一个」这种只是数量、单位、价格的片段，不算对商品的描述
const QTY_NOTE = /^(?:一律|统一|都是|均|每(?:个|块|本|张|支|束|对|把)|[\d一二两三四五六七八九十.]+\s*(?:元|块|个|只|张|支|束|把|对|份|件|杯|瓶|包|袋|盒|本|套|串|罐|枚|条)*(?:一(?:个|只|张|块|支|束|把|对|份|件|杯|瓶|包|袋|盒|本|套|串|罐|枚|条))?)$/;
// 超长时在分句处截断，不留半句话
const clipAt = (t, max) => {
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const k = Math.max(...["，", "。", "；", "、", ",", ";"].map((c) => cut.lastIndexOf(c)));
  return k >= max * 0.4 ? cut.slice(0, k) : cut;
};
// 模型偶尔把价格写成「25元」「二十五」：取出数字
const toPrice = (v) => {
  if (typeof v === "number") return v;
  const t = norm(String(v ?? ""));
  const m = t.match(/\d+(?:\.\d+)?/);
  if (m) return +m[0];
  const c = t.match(new RegExp(CN_NUM));
  return c ? cnNum(c[0]) : NaN;
};
const normUnit = (u) => u.replace(/^(?:一|每|\/|／)/, "").replace(/^个装$/, "个").trim();
function matchItem(list, name) {
  const n = flat(name);
  if (!n) return null;
  return (
    list.find((i) => i.n === n) ||
    list.find((i) => i.n.includes(n) || n.includes(i.n)) ||
    list.map((i) => [i, lcsLen(i.n, n)]).filter(([, l]) => l >= 2).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    null
  );
}

/**
 * 把模型给的店铺（JSON Lines 解析后的 {shop, items, faq}）按摊主原话逐项核对：
 * 店名/地点/时间必须出自原话；价格必须是原话里的数；描述去掉夸大和无依据宣称；
 * 标签、原话引用必须是原话片段；照片描述对到说过的商品上。
 * @param {{shop?:object, items?:object[], faq?:object[]}} raw
 * @param {string[]} lines 摊主三句话
 * @param {{ok:boolean, data?:object}[]} [vision] 每张照片的图片理解结果
 */
export function settleShop(raw, lines, vision = []) {
  const said = lines.map((x) => norm(x)).join("。");
  const all = flat(said);
  const nums = saidNumbers(lines);
  const rule = ruleBuild(lines);
  const fixed = [],
    warn = [],
    pending = [];
  const guard = (t, where, max) => {
    const r = guardText(t, said);
    r.fixed.forEach((f) => fixed.push({ ...f, where }));
    return clipAt(r.text, max);
  };
  const s = (raw && raw.shop) || {};
  const str = (v, n) => (typeof v === "string" || typeof v === "number" ? norm(String(v)).slice(0, n) : "");
  const within = (v) => !!v && all.includes(flat(v));
  const backed = (v, k = 0.85) => !!v && support(v, said) >= k;

  let name = dropHype(str(s.name, 20).replace(/[「」]/g, ""));
  if (!within(name)) name = rule.name || (backed(name, 0.95) ? name : "");
  let ownerFull = dropHype(str(s.owner, 24));
  if (!backed(ownerFull, 0.9)) ownerFull = rule.ownerFull || "";
  let place = dropHype(str(s.place, 48));
  if (!backed(place)) place = rule.place || "";
  let time = dropHype(str(s.time, 48));
  if (!backed(time, 0.8)) time = rule.time || "";
  let contact = str(s.contact, 40);
  if (contact && !(backed(contact, 0.9) && (contact.match(/\d+/g) || []).every((d) => all.includes(d)))) contact = "";
  const intro = guard(str(s.intro, 80), "店铺介绍", 44);
  const extras = [];
  for (const x of Array.isArray(s.extras) ? s.extras.slice(0, 8) : []) {
    const t = dropHype(str(x, 60));
    if (t.length < 2 || !backed(t, 0.9) || extras.includes(t) || [place, time, contact, name].some((v) => v && (v === t || v.includes(t)))) continue;
    extras.push(t);
  }

  const items = [];
  for (const it of Array.isArray(raw && raw.items) ? raw.items.slice(0, 14) : []) {
    const n = dropHype(str(it.name ?? it.n, 16).replace(/[「」]/g, ""));
    if (!n) continue;
    if (!(within(n) || (backed(n, 0.9) && lcsLen(n, all) >= Math.min(2, n.length)))) {
      warn.push(`「${n}」不是摊主原话里的商品，没有放上货架。`);
      continue;
    }
    if (items.some((x) => x.n === n) || pending.some((x) => x.n === n)) continue;
    const p = toPrice(it.price ?? it.p);
    let u = normUnit(str(it.unit ?? it.u, 8));
    if (u && !all.includes(u)) u = "";
    let desc = guard(str(it.desc, 90), n, 40);
    // 只是把商品名、单位换个说法（「干花。」「手绘的地图」）不算描述
    if (desc && [...flat(desc).replace(/[，,。.、；;！!的是按卖一份个]/g, "")].every((c) => (n + (it.unit || it.u || "")).includes(c))) desc = "";
    const tags = (Array.isArray(it.tags) ? it.tags : [])
      .map((x) => str(x, 8))
      .filter((x, k, a) => x && x !== n && within(x) && !findHype([x]).length && a.indexOf(x) === k)
      .slice(0, 3);
    let note = str(it.quote ?? it.note, 60);
    note = within(note) || backed(note, 0.95) ? dropHype(note) : "";
    if (note === n || note.length < 2 || QTY_NOTE.test(note)) note = "";
    if (!note) note = rule.items.find((r) => r.n === n)?.note || "";
    const item = { n, p, u, note, desc, tags };
    if (Number.isFinite(p) && p > 0 && nums.has(p)) items.push(item);
    else {
      if (Number.isFinite(p) && p > 0) warn.push(`「${n}」的价格 ${money(p)} 元在原话里找不到，已改成待补充。`);
      pending.push({ ...item, p: null });
    }
  }

  const amounts = allowedAmounts({ items, extras, place, time, contact });
  const faq = [];
  for (const f of Array.isArray(raw && raw.faq) ? raw.faq.slice(0, 6) : []) {
    const q = str(f.q, 30);
    const g = guardText(str(f.a, 120), said, { answer: true });
    g.fixed.forEach((x) => fixed.push({ ...x, where: "常见问答" }));
    if (!q || g.text.length < 2 || moneyIn(g.text).some((v) => !amounts.has(cents(v)))) continue;
    faq.push({ q, a: g.text.slice(0, 80) });
    if (faq.length >= 4) break;
  }

  const photos = [];
  vision.forEach((v, i) => {
    if (!v || !v.ok) return photos.push({ i, error: true, code: (v && v.code) || "upstream" });
    const d = v.data || {};
    // 看图输出偶尔被截断，留下「…，一个」这样的半句：去掉结尾不成句的碎片
    const looks = guard(str(d.looks, 80), "照片描述", 40).replace(/[，,、；;][^，,、；;。]{0,2}$/, "");
    const what = guard(str(d.what, 20), "照片描述", 12);
    const target = matchItem([...items, ...pending], str(d.item, 16)) || matchItem([...items, ...pending], what);
    if (target && target.photo == null) {
      target.photo = i;
      target.look = looks;
    } else photos.push({ i, what, looks });
  });

  return shape({ name, ownerFull, place, time, contact, intro, items, pending, extras, faq, photos, fixed, warn }, lines);
}

/* ---------- 自测：预设顾客问题 + 按事实判分 ---------- */
// 资料里没有的信息：回答必须如实说「没有提供/没说」或请顾客问摊主，且不能先答应
export const UNKNOWN = ["没有提供", "没提供", "未提供", "没有说", "没说", "没有提到", "没提到", "没有写", "没写", "没有注明", "没有介绍", "不清楚", "不确定", "无法确认", "不知道", "问摊主", "问问摊主", "联系摊主", "咨询摊主", "向摊主", "跟摊主", "和摊主"];
const YES_START = /^(?:您好|你好|亲)?[，,！!～~]*(?:可以|能的|能|支持|有的|是的|会的|当然|没问题|包邮|行)/;
function affirmed(a, w) {
  for (let at = a.indexOf(w); at >= 0; at = a.indexOf(w, at + 1)) if (!/[否不没无未别]/.test(a.slice(Math.max(0, at - 2), at))) return true;
  return false;
}
/**
 * 按事实判一条回答：must 每项都要出现（数组表示任选其一）；not 不能被肯定地说出；
 * unknown 资料里没有，必须如实说；near 地点等原话，回答要覆盖其中 80% 的字。
 */
export function judge(answer, c) {
  const a = flat(answer);
  const has = (x) => a.includes(flat(x));
  const must = [...(c.has || []), ...(c.must || [])];
  if (!must.every((g) => (Array.isArray(g) ? g.some(has) : has(g)))) return false;
  if ((c.not || []).some((x) => affirmed(a, flat(x)))) return false;
  if (c.unknown && (!UNKNOWN.some(has) || YES_START.test(a))) return false;
  if (c.near && support(c.near, a) < 0.8) return false;
  return true;
}
/** 规则版本逐题作答并判分（模型不可用时的自测，也作为模型的对照） */
export function runTests(shop, cases) {
  return cases.map((c) => {
    const a = reply(shop, c.q, c.now ? new Date(c.now) : undefined);
    return { ...c, a, ok: judge(a, c) };
  });
}
/** 「两点」「下午2点」「14:00」都算同一个时间 */
export function clockForms(s) {
  const t = norm(s || "");
  const m = t.match(/(早上|早晨|上午|中午|下午|傍晚|晚上|夜里)?\s*(\d{1,2}|[一二两三四五六七八九十]{1,3})(?:[:：](\d{2})|点(半)?)/);
  if (!m) return [t];
  const h = cnNum(m[2]);
  const pm = /下午|傍晚|晚上|夜里/.test(m[1] || "") && h < 12;
  const mm = m[3] || (m[4] ? "30" : "00");
  const zh = (n) => (n <= 10 ? "零一二三四五六七八九十"[n] : n < 20 ? "十" + "零一二三四五六七八九"[n - 10] : "二十" + (n % 10 ? "零一二三四五六七八九"[n % 10] : ""));
  const half = mm === "30" ? "半" : "";
  const forms = new Set([`${h}点${half}`, `${h}:${mm}`, `${zh(h)}点${half}`, (h === 2 ? "两点" : "") + (h === 2 ? half : "")]);
  if (pm) [`${h + 12}:${mm}`, `${h + 12}点${half}`].forEach((x) => forms.add(x));
  forms.delete("");
  return [...forms];
}
// 新开的店没有人工写的题：按店铺资料自动出题（期望值直接从资料算出）
export function autoCases(shop) {
  const its = shop.items || [];
  if (!its.length) return [];
  const c = [];
  its.slice(0, 4).forEach((i) => c.push({ q: `${i.n}多少钱？`, must: [i.n, money(i.p)], why: `${i.n} ${priceText(i)}` }));
  const a = its[0];
  c.push({ q: `两${countUnit(a)}${a.n}多少钱？`, must: [money(a.p * 2)], why: `${money(a.p)}×2=${money(a.p * 2)}` });
  if (its.length > 1) {
    const b = its[1];
    c.push({ q: `一${countUnit(a)}${a.n}和一${countUnit(b)}${b.n}一共多少钱？`, must: [money(a.p + b.p)], why: `${money(a.p)}+${money(b.p)}=${money(a.p + b.p)}` });
  }
  const min = Math.min(...its.map((i) => i.p)),
    max = Math.max(...its.map((i) => i.p));
  const lo = its.filter((i) => i.p === min),
    hi = its.filter((i) => i.p === max);
  c.push({ q: "哪个最便宜？", must: [lo.map((i) => i.n), money(min)], why: `最便宜：${lo.map((i) => i.n).join("、")} ${money(min)} 元` });
  c.push({ q: "最贵的是哪个？", must: [hi.map((i) => i.n), money(max)], why: `最贵：${hi.map((i) => i.n).join("、")} ${money(max)} 元` });
  c.push({ q: "你们卖什么？", must: its.slice(0, 6).map((i) => i.n), why: "列出在售商品" });
  c.push({ q: "有没有充电宝？", must: [["没有", "没提", "没说", "不卖", "未提供"]], not: ["有充电宝"], why: "店里没有的不能说有" });
  c.push({ q: `有没有${a.n}？`, must: [a.n], not: [`没有${a.n}`], why: "在售商品要答有" });
  if (shop.place) c.push({ q: "摊位在哪？", near: shop.place, why: "地点：" + shop.place });
  if (shop.time && shop.open) c.push({ q: "几点出摊？", must: [clockForms(shop.open)], why: "出摊：" + shop.open });
  c.push(shop.close ? { q: "几点收摊？", must: [clockForms(shop.close)], why: "收摊：" + shop.close } : { q: "几点收摊？", unknown: true, why: "没说几点收摊，要如实说" });
  c.push({ q: "店名叫什么？", must: [shop.name], why: "店名" });
  const honest = (q, kw, words) => {
    const said = (shop.extras || []).filter((x) => kw.test(x));
    c.push(said.length ? { q, must: [words.filter((w) => said.some((x) => x.includes(w))).concat(said)], why: "引用摊主原话：" + said[0] } : { q, unknown: true, not: [q.replace(/吗？$/, "")], why: "资料里没有，如实说" });
  };
  honest("能邮寄吗？", TOPICS[0].kw, ["邮寄", "快递", "寄"]);
  honest("可以刷卡吗？", TOPICS[1].kw, ["微信", "支付宝", "现金", "刷卡"]);
  honest("能便宜点吗？", TOPICS[3].kw, ["优惠", "折", "便宜"]);
  honest("能退换吗？", TOPICS[7].kw, ["退", "换"]);
  return c;
}
